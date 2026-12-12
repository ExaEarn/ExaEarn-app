<?php

declare(strict_types=1);

namespace App\Services;

use App\Domain\P2P\Services\P2PEscrowService;
use App\Domain\P2P\Services\CounterpartyRestrictionService;
use App\Domain\P2P\Services\P2POrderEventService;
use App\Domain\P2P\Services\P2PReputationService;
use App\Domain\P2P\Services\P2PRiskEngine;
use App\Domain\P2P\Services\P2PSettingsException;
use App\Jobs\ExpireP2PTradeJob;
use App\Jobs\ModerateP2PMessageJob;
use App\Models\AuditLog;
use App\Models\P2PAd;
use App\Models\P2PDispute;
use App\Models\P2PMessage;
use App\Models\P2PPaymentMethod;
use App\Models\P2PRating;
use App\Models\P2PTrade;
use App\Models\SuspiciousUser;
use App\Models\User;
use App\Services\PaymentMethodRegistryService;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Contracts\Pagination\CursorPaginator as CursorPaginatorContract;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;

class P2PService
{
    private const SCALE = 8;

    public function __construct(
        private readonly BlockchainService $blockchain,
        private readonly LedgerService $ledger,
        private readonly BalanceProjectionService $balances,
        private readonly P2PEscrowService $escrows,
        private readonly P2PRiskEngine $risk,
        private readonly P2PReputationService $reputation,
        private readonly P2POrderEventService $events,
        private readonly CounterpartyRestrictionService $counterparties,
        private readonly PaymentMethodRegistryService $paymentMethodRegistry,
    ) {
    }

    public function listAds(array $filters = []): LengthAwarePaginator
    {
        $query = P2PAd::query()
            ->with('user')
            ->where('status', 'active');
        $availableMethods = $this->paymentMethodRegistry->activeMethodTypes(
            'p2p',
            isset($filters['fiat_currency']) ? strtoupper((string) $filters['fiat_currency']) : null,
            isset($filters['region']) && preg_match('/^[A-Za-z]{2,3}$/', (string) $filters['region']) === 1
                ? strtoupper((string) $filters['region'])
                : (isset($filters['fiat_currency'])
                    ? $this->paymentMethodRegistry->countryForCurrency((string) $filters['fiat_currency'])
                    : null)
        );

        if (!empty($filters['payment_method'])) {
            if (!in_array((string) $filters['payment_method'], $availableMethods, true)) {
                $query->whereRaw('1 = 0');
            } else {
                $query->whereJsonContains('payment_methods', (string) $filters['payment_method']);
            }
        } elseif ($availableMethods === []) {
            $query->whereRaw('1 = 0');
        } else {
            $query->where(function (Builder $methodQuery) use ($availableMethods): void {
                foreach ($availableMethods as $method) {
                    $methodQuery->orWhereJsonContains('payment_methods', $method);
                }
            });
        }

        if (!empty($filters['actor_user_id'])) {
            $query = $this->counterparties->excludeRestrictedAds(
                $query,
                (int) $filters['actor_user_id']
            );
        }

        if (!empty($filters['type'])) {
            $query->where('type', strtolower((string) $filters['type']));
        }

        if (!empty($filters['asset'])) {
            $query->where('asset', strtoupper((string) $filters['asset']));
        }

        if (!empty($filters['fiat_currency'])) {
            $query->where('fiat_currency', strtoupper((string) $filters['fiat_currency']));
        }

        if (!empty($filters['region'])) {
            $query->where('region', strtoupper((string) $filters['region']));
        }

        if (!empty($filters['price_min'])) {
            $query->where('price', '>=', $filters['price_min']);
        }

        if (!empty($filters['price_max'])) {
            $query->where('price', '<=', $filters['price_max']);
        }

        return $query->latest()->paginate((int) ($filters['per_page'] ?? 20))
            ->through(fn (P2PAd $ad) => $this->transformAd($ad));
    }

    public function myAds(User $user): Collection
    {
        return P2PAd::query()
            ->where('user_id', $user->id)
            ->with('user')
            ->latest()
            ->get()
            ->map(fn (P2PAd $ad) => $this->transformAd($ad));
    }

    public function createAd(User $user, array $payload): P2PAd
    {
        $this->guardUserRiskProfile($user, 'create_ad');

        if (($payload['requires_kyc'] ?? false) && !$user->kyc_verified_at) {
            throw new RuntimeException('KYC verification is required for this advertisement.');
        }

        $type = strtolower((string) $payload['type']);
        $asset = strtoupper((string) $payload['asset']);
        $fiatCurrency = strtoupper((string) $payload['fiat_currency']);
        $price = (string) $payload['price'];
        $minLimit = (string) $payload['min_limit'];
        $maxLimit = (string) $payload['max_limit'];
        $availableAmount = (string) $payload['available_amount'];
        $paymentMethods = collect($payload['payment_methods'] ?? [])->map(fn ($method) => trim((string) $method))->filter()->unique()->values()->all();

        if ($this->compare($maxLimit, $minLimit) < 0) {
            throw new RuntimeException('Maximum limit must be greater than or equal to minimum limit.');
        }

        $this->assertEligiblePaymentMethods($user->id, $fiatCurrency, $paymentMethods);

        if ($type === 'sell') {
            $this->assertSellAdLiquidityAvailable($user->id, $asset, $availableAmount);
        }

        $ad = P2PAd::query()->create([
            'ad_uuid' => (string) Str::uuid(),
            'user_id' => $user->id,
            'type' => $type,
            'asset' => $asset,
            'fiat_currency' => $fiatCurrency,
            'price' => $price,
            'min_limit' => $minLimit,
            'max_limit' => $maxLimit,
            'available_amount' => $availableAmount,
            'payment_methods' => $paymentMethods,
            'region' => isset($payload['region']) ? strtoupper((string) $payload['region']) : null,
            'payment_time_limit_minutes' => (int) $payload['payment_time_limit_minutes'],
            'terms_of_trade' => $payload['terms_of_trade'] ?? null,
            'requires_kyc' => (bool) ($payload['requires_kyc'] ?? false),
            'status' => 'active',
            'metadata' => [
                'creator_email_verified' => (bool) $user->email_verified_at,
                'creator_kyc_verified' => (bool) $user->kyc_verified_at,
                'liquidity_check' => $type === 'sell' ? 'wallet_available_minus_live_sell_ads' : 'not_required',
            ],
        ]);

        $this->logAudit($user->id, 'p2p_ad_created', [
            'ad_id' => $ad->id,
            'ad_uuid' => $ad->ad_uuid,
            'asset' => $ad->asset,
            'type' => $ad->type,
        ]);

        return $ad->load('user');
    }

    public function updateAdStatus(User $user, int $adId, string $status): array
    {
        /** @var P2PAd $ad */
        $ad = P2PAd::query()->where('user_id', $user->id)->findOrFail($adId);

        if ($status === 'active') {
            $country = isset($ad->region) && preg_match('/^[A-Za-z]{2,3}$/', (string) $ad->region) === 1
                ? (string) $ad->region
                : $this->paymentMethodRegistry->countryForCurrency((string) $ad->fiat_currency);

            foreach ($ad->payment_methods ?? [] as $method) {
                $this->paymentMethodRegistry->assertActive(
                    (string) $method,
                    'p2p',
                    (string) $ad->fiat_currency,
                    $country
                );
            }
        }

        if ($status === 'active' && $ad->type === 'sell') {
            $this->assertSellAdLiquidityAvailable($user->id, $ad->asset, (string) $ad->available_amount, $ad->id);
        }

        $ad->status = $status;
        $ad->save();

        return $this->transformAd($ad->fresh('user'));
    }

    public function openTrade(User $user, int $adId, array $payload): P2PTrade
    {
        return DB::transaction(function () use ($user, $adId, $payload): P2PTrade {
            /** @var P2PAd $ad */
            $ad = P2PAd::query()->with('user')->lockForUpdate()->findOrFail($adId);

            if ($ad->status !== 'active') {
                throw new RuntimeException('Advertisement is not active.');
            }

            if ($ad->user_id === $user->id) {
                throw new RuntimeException('You cannot open a trade against your own advertisement.');
            }

            if ($this->counterparties->isRestricted($user->id, $ad->user_id)) {
                throw new P2PSettingsException(
                    'COUNTERPARTY_RESTRICTED',
                    'A counterparty restriction prevents this new trade.',
                    422
                );
            }

            if ($ad->requires_kyc && !$user->kyc_verified_at) {
                throw new RuntimeException('This advertisement requires KYC verification.');
            }

            $paymentMethod = (string) $payload['payment_method'];
            if (!in_array($paymentMethod, $ad->payment_methods ?? [], true)) {
                throw new RuntimeException('Selected payment method is not supported by this advertisement.');
            }
            $country = isset($ad->region) && preg_match('/^[A-Za-z]{2,3}$/', (string) $ad->region) === 1
                ? (string) $ad->region
                : $this->paymentMethodRegistry->countryForCurrency((string) $ad->fiat_currency);
            $this->paymentMethodRegistry->assertActive($paymentMethod, 'p2p', (string) $ad->fiat_currency, $country);

            $fiatAmount = (string) $payload['fiat_amount'];
            $this->guardUserRiskProfile($user, 'open_trade', $fiatAmount);

            if ($this->compare($fiatAmount, (string) $ad->min_limit) < 0 || $this->compare($fiatAmount, (string) $ad->max_limit) > 0) {
                throw new RuntimeException('Trade amount is outside advertisement limits.');
            }

            $cryptoAmount = $this->div($fiatAmount, (string) $ad->price);
            if ($this->compare($cryptoAmount, (string) $ad->available_amount) > 0) {
                throw new RuntimeException('Advertisement does not have enough available liquidity.');
            }

            $buyerId = $ad->type === 'sell' ? $user->id : $ad->user_id;
            $sellerId = $ad->type === 'sell' ? $ad->user_id : $user->id;
            $sellerPaymentDetails = $this->resolveTradeSellerPaymentMethod($ad, $user, $sellerId, $paymentMethod, $payload);

            $ad->available_amount = $this->sub((string) $ad->available_amount, $cryptoAmount);
            if ($this->compare((string) $ad->available_amount, '0') === 0) {
                $ad->status = 'filled';
            }
            $ad->save();

            $trade = P2PTrade::query()->create([
                'trade_uuid' => (string) Str::uuid(),
                'ad_id' => $ad->id,
                'buyer_id' => $buyerId,
                'seller_id' => $sellerId,
                'escrow_holder_user_id' => $sellerId,
                'asset' => $ad->asset,
                'fiat_currency' => $ad->fiat_currency,
                'crypto_amount' => $cryptoAmount,
                'fiat_amount' => $fiatAmount,
                'price' => (string) $ad->price,
                'payment_method' => $paymentMethod,
                'payment_window_minutes' => $ad->payment_time_limit_minutes,
                'payment_deadline' => now()->addMinutes($ad->payment_time_limit_minutes),
                'status' => 'pending',
                'escrow_transaction_id' => null,
                'seller_release_due_at' => null,
                'dispute_window_ends_at' => now()->addMinutes($ad->payment_time_limit_minutes + (int) config('p2p.dispute_window_minutes', 60)),
                'metadata' => [
                    'opened_by' => $user->id,
                    'ad_type' => $ad->type,
                    'terms_of_trade' => $ad->terms_of_trade,
                    'crypto_buyer_id' => $buyerId,
                    'crypto_seller_id' => $sellerId,
                    'fiat_sender_id' => $buyerId,
                    'fiat_receiver_id' => $sellerId,
                    'seller_payment_details' => $sellerPaymentDetails,
                ],
            ]);

            $reservation = $this->escrows->reserveForTrade($trade, $sellerId, (string) $ad->asset, $cryptoAmount);
            $trade = $trade->fresh(['ad', 'buyer', 'seller']);
            $trade->metadata = array_merge($trade->metadata ?? [], [
                'escrow' => [
                    'type' => 'canonical_reservation',
                    'reservation_id' => $reservation->reservation_id,
                    'status' => $reservation->status,
                ],
            ]);
            $trade->save();

            $this->createSystemMessage($trade, sprintf(
                'Trade opened. %s %s has been locked in escrow. Buyer must pay within %d minutes.',
                $trade->crypto_amount,
                $trade->asset,
                $trade->payment_window_minutes
            ));

            ExpireP2PTradeJob::dispatch($trade->id)->delay($trade->payment_deadline);
            $this->events->record($trade, 'order_created', $user->id, [
                'asset' => $trade->asset,
                'crypto_amount' => (string) $trade->crypto_amount,
                'fiat_amount' => (string) $trade->fiat_amount,
                'reservation_id' => $trade->escrow_reservation_id,
            ]);
            $this->publishTradeEvent($trade->fresh(['ad', 'buyer', 'seller']), 'trade_opened');

            return $trade->fresh(['ad', 'buyer', 'seller']);
        });
    }

    public function myTrades(User $user, ?string $status = null): Collection
    {
        $query = P2PTrade::query()
            ->with(['ad.user', 'buyer', 'seller'])
            ->where(function (Builder $builder) use ($user): void {
                $builder->where('buyer_id', $user->id)->orWhere('seller_id', $user->id);
            })
            ->latest();

        if ($status) {
            $query->where('status', $status);
        }

        return $query->get()->map(fn (P2PTrade $trade) => $this->transformTrade($trade));
    }

    public function myTradesCursor(User $user, int $perPage, ?string $cursor = null, ?string $status = null): CursorPaginatorContract
    {
        $query = P2PTrade::query()
            ->with(['ad.user', 'buyer', 'seller'])
            ->where(function (Builder $builder) use ($user): void {
                $builder->where('buyer_id', $user->id)->orWhere('seller_id', $user->id);
            })
            ->orderByDesc('created_at')
            ->orderByDesc('id');

        if ($status) {
            $query->where('status', $status);
        }

        return $query->cursorPaginate($perPage, ['*'], 'cursor', $cursor);
    }

    public function showTradeForUser(User $user, string $tradeUuid): array
    {
        $trade = $this->getTradeForUser($user, $tradeUuid);
        return $this->transformTrade($trade->load(['ad.user', 'buyer', 'seller']));
    }

    public function markPaymentSent(User $user, string $tradeUuid, array $payload = []): P2PTrade
    {
        $trade = $this->getTradeForUser($user, $tradeUuid);
        if ($trade->buyer_id !== $user->id) {
            throw new RuntimeException('Only the buyer can mark payment as sent.');
        }

        if ($trade->status !== 'pending') {
            throw new RuntimeException('Payment can only be marked on pending trades.');
        }

        $trade->status = 'payment_sent';
        $trade->payment_sent_at = now();
        $trade->buyer_marked_paid_at = now();
        $trade->seller_release_due_at = now()->addMinutes((int) config('p2p.release_due_minutes', 30));
        $trade->metadata = array_merge($trade->metadata ?? [], [
            'payment_reference' => $payload['payment_reference'] ?? null,
            'payment_proof_attachment' => $payload['attachment'] ?? null,
            'payment_status_note' => 'Buyer marked paid. This is not settlement and does not prove payment.',
        ]);
        $trade->save();

        $this->events->record($trade, 'buyer_marked_paid', $user->id, [
            'payment_reference' => $payload['payment_reference'] ?? null,
        ]);
        $this->createSystemMessage($trade, 'Buyer marked payment as sent. Seller should verify and release escrow.');
        $this->publishTradeEvent($trade->fresh(['ad', 'buyer', 'seller']), 'payment_sent');

        return $trade->fresh(['ad', 'buyer', 'seller']);
    }

    public function uploadPaymentProof(User $user, string $tradeUuid, UploadedFile $file): P2PTrade
    {
        $trade = $this->getTradeForUser($user, $tradeUuid);
        if ((int) $trade->buyer_id !== (int) $user->id) {
            throw new RuntimeException('Only the buyer can upload payment proof.');
        }

        if (!in_array($trade->status, ['pending', 'payment_sent', 'disputed'], true)) {
            throw new RuntimeException('Payment proof cannot be uploaded for this order status.');
        }

        $extension = strtolower((string) ($file->guessExtension() ?: $file->getClientOriginalExtension() ?: 'bin'));
        $filename = (string) Str::uuid() . '.' . $extension;
        $path = $file->storeAs('private/p2p/payment-proofs/' . $trade->trade_uuid, $filename, 'local');
        $hash = hash_file('sha256', $file->getRealPath());

        $proof = [
            'path' => $path,
            'file_name' => $file->getClientOriginalName(),
            'mime_type' => $file->getMimeType(),
            'size' => $file->getSize(),
            'sha256' => $hash,
            'uploaded_by' => $user->id,
            'uploaded_at' => now()->toISOString(),
            'download_url' => route('p2p.payment-proof', ['tradeUuid' => $trade->trade_uuid], false),
        ];

        DB::table('p2p_payment_evidence')->insert([
            'trade_id' => $trade->id,
            'evidence_id' => (string) Str::uuid(),
            'uploaded_by' => $user->id,
            'evidence_type' => 'payment_proof',
            'storage_path' => $path,
            'mime_type' => $file->getMimeType(),
            'size_bytes' => $file->getSize(),
            'sha256' => $hash,
            'metadata' => json_encode(['original_name' => $file->getClientOriginalName()], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $trade->metadata = array_merge($trade->metadata ?? [], [
            'payment_proof' => $proof,
            'payment_proof_uploaded_at' => $proof['uploaded_at'],
        ]);
        $trade->save();

        $this->createSystemMessage($trade, 'Buyer uploaded payment proof. Seller must still verify the real payment account before release.');
        $this->events->record($trade, 'payment_evidence_uploaded', $user->id, $this->publicPaymentProof($proof));
        $this->publishTradeEvent($trade->fresh(['ad', 'buyer', 'seller']), 'payment_proof_uploaded', [
            'payment_proof' => $this->publicPaymentProof($proof),
        ]);
        $this->logAudit($user->id, 'p2p_payment_proof_uploaded', ['trade_uuid' => $trade->trade_uuid]);

        return $trade->fresh(['ad', 'buyer', 'seller']);
    }

    public function paymentProofResponse(User $user, string $tradeUuid)
    {
        $trade = $this->getTradeForUser($user, $tradeUuid);
        $proof = $trade->metadata['payment_proof'] ?? null;
        $path = is_array($proof) ? (string) ($proof['path'] ?? '') : '';
        if ($path === '') {
            abort(404);
        }

        $disk = Storage::disk('local');
        if (!$disk->exists($path)) {
            abort(404);
        }

        return response($disk->get($path), 200, [
            'Content-Type' => (string) ($proof['mime_type'] ?? 'application/octet-stream'),
            'Content-Disposition' => 'inline; filename="' . addslashes((string) ($proof['file_name'] ?? 'payment-proof')) . '"',
            'Cache-Control' => 'private, max-age=300',
        ]);
    }
    public function releaseTrade(User $user, string $tradeUuid): P2PTrade
    {
        $trade = $this->getTradeForUser($user, $tradeUuid);
        if ($trade->seller_id !== $user->id && $user->role !== 'admin') {
            throw new RuntimeException('Only the seller or admin can release escrow.');
        }

        return $this->releaseEscrowToBuyer($trade, $user->id);
    }

    public function cancelTrade(User $user, string $tradeUuid): P2PTrade
    {
        $trade = $this->getTradeForUser($user, $tradeUuid);
        if ($trade->status !== 'pending') {
            throw new RuntimeException('Only pending trades can be cancelled.');
        }

        return $this->returnEscrowToSeller($trade, $user->id, 'Trade cancelled before payment confirmation.');
    }

    public function openDispute(User $user, string $tradeUuid, array $payload): P2PDispute
    {
        $trade = $this->getTradeForUser($user, $tradeUuid);
        if (in_array($trade->status, ['released', 'cancelled'], true)) {
            throw new RuntimeException('Completed trades cannot be disputed.');
        }

        $existing = P2PDispute::query()
            ->where('trade_id', $trade->id)
            ->whereIn('status', ['open', 'under_review', 'info_requested'])
            ->first();
        if ($existing) {
            throw new RuntimeException('An active dispute already exists for this trade.');
        }

        $trade->status = 'disputed';
        $trade->disputed_at = now();
        $trade->save();

        $dispute = P2PDispute::query()->create([
            'trade_id' => $trade->id,
            'opened_by' => $user->id,
            'reason' => (string) $payload['reason'],
            'evidence' => $payload['evidence'] ?? [],
            'status' => 'open',
        ]);

        $counterpartyId = $trade->seller_id === $user->id ? $trade->buyer_id : $trade->seller_id;
        $this->recordSuspiciousActivity($counterpartyId, 'medium', [
            'source' => 'p2p_dispute',
            'trade_uuid' => $trade->trade_uuid,
            'opened_by' => $user->id,
        ]);

        $this->createSystemMessage($trade, 'Dispute opened. Escrow remains locked until admin resolution.');
        $this->publishTradeEvent($trade->fresh(['ad', 'buyer', 'seller']), 'trade_disputed', [
            'dispute_id' => $dispute->id,
        ]);

        return $dispute->fresh(['trade', 'openedBy']);
    }

    public function reviewQueue(): Collection
    {
        return P2PDispute::query()
            ->with(['trade.ad.user', 'trade.buyer', 'trade.seller', 'openedBy'])
            ->whereIn('status', ['open', 'under_review', 'info_requested'])
            ->latest()
            ->get();
    }

    public function resolveDispute(User $admin, int $disputeId, array $payload): P2PDispute
    {
        /** @var P2PDispute $dispute */
        $dispute = P2PDispute::query()->with('trade')->findOrFail($disputeId);
        $trade = $dispute->trade;
        $action = (string) $payload['action'];
        $notes = (string) ($payload['resolution'] ?? '');

        if (!in_array($dispute->status, ['open', 'under_review', 'info_requested'], true)) {
            throw new RuntimeException('This dispute has already been resolved.');
        }

        if ($action === 'request_more_info') {
            $dispute->status = 'info_requested';
            $dispute->resolution = $notes !== '' ? $notes : 'Additional proof requested.';
            $dispute->resolved_by = $admin->id;
            $dispute->save();
            $this->createSystemMessage($trade, 'Admin requested additional proof for the dispute.');
            return $dispute->fresh(['trade', 'openedBy', 'resolvedBy']);
        }

        if ($action === 'release_buyer') {
            $trade = $this->releaseEscrowToBuyer($trade, $admin->id);
            $dispute->resolution = $notes !== '' ? $notes : 'Escrow released to buyer.';
        } elseif ($action === 'return_seller') {
            $trade = $this->returnEscrowToSeller($trade, $admin->id, $notes !== '' ? $notes : 'Escrow returned to seller.');
            $dispute->resolution = $notes !== '' ? $notes : 'Escrow returned to seller.';
        } else {
            throw new RuntimeException('Unsupported dispute action.');
        }

        $dispute->status = 'resolved';
        $dispute->resolved_by = $admin->id;
        $dispute->resolved_at = now();
        $dispute->save();

        $this->publishTradeEvent($trade->fresh(['ad', 'buyer', 'seller']), 'dispute_resolved', [
            'dispute_id' => $dispute->id,
            'action' => $action,
        ]);

        return $dispute->fresh(['trade', 'openedBy', 'resolvedBy']);
    }

    public function messages(User $user, string $tradeUuid): Collection
    {
        $trade = $this->getTradeForUser($user, $tradeUuid);

        return $trade->messages()
            ->with('sender')
            ->latest('id')
            ->get()
            ->reverse()
            ->values()
            ->map(fn (P2PMessage $message) => $this->transformMessage($message));
    }

    public function sendMessage(User $user, string $tradeUuid, array $payload): P2PMessage
    {
        $trade = $this->getTradeForUser($user, $tradeUuid);
        if (in_array($trade->status, ['released', 'cancelled'], true)) {
            throw new RuntimeException('Trade chat is closed for completed trades.');
        }

        $message = P2PMessage::query()->create([
            'trade_id' => $trade->id,
            'sender_id' => $user->id,
            'encrypted_message' => isset($payload['message']) ? encrypt((string) $payload['message']) : null,
            'attachment' => $payload['attachment'] ?? null,
            'moderation_status' => 'pending',
            'moderation_flags' => [],
        ]);

        ModerateP2PMessageJob::dispatch($message->id);

        return $message->fresh('sender');
    }

    public function moderateMessage(int $messageId): void
    {
        /** @var P2PMessage $message */
        $message = P2PMessage::query()->with(['trade', 'sender'])->findOrFail($messageId);
        $body = $message->message;

        try {
            $result = $this->blockchain->moderateP2PMessage([
                'trade_uuid' => $message->trade->trade_uuid,
                'message' => $body,
                'attachment' => $message->attachment,
                'sender_id' => $message->sender_id,
            ]);
        } catch (\Throwable) {
            $result = $this->fallbackModeration($body);
        }

        $message->moderation_status = $result['status'] ?? 'clear';
        $message->moderation_flags = $result['flags'] ?? [];
        $message->save();

        if ($message->moderation_status === 'flagged') {
            $this->recordSuspiciousActivity($message->sender_id, 'high', [
                'source' => 'p2p_chat',
                'trade_uuid' => $message->trade->trade_uuid,
                'flags' => $message->moderation_flags,
            ]);
        }

        $this->publishChatEvent($message->trade, 'chat_message', array_merge(
            $this->transformMessage($message->fresh('sender')),
            ['warning' => $result['warning'] ?? null]
        ));
    }

    public function expireTrade(int $tradeId): void
    {
        /** @var P2PTrade|null $trade */
        $trade = P2PTrade::query()->find($tradeId);
        if (!$trade || $trade->status !== 'pending' || $trade->payment_deadline?->isFuture()) {
            return;
        }

        $this->returnEscrowToSeller($trade, $trade->seller_id, 'Trade expired before payment confirmation.');
    }

    public function rateTrade(User $user, string $tradeUuid, array $payload): P2PRating
    {
        $trade = $this->getTradeForUser($user, $tradeUuid);
        if ($trade->status !== 'released') {
            throw new RuntimeException('Only completed trades can be rated.');
        }

        $ratedUserId = $trade->buyer_id === $user->id ? $trade->seller_id : $trade->buyer_id;

        return P2PRating::query()->updateOrCreate(
            [
                'trade_id' => $trade->id,
                'rater_user_id' => $user->id,
            ],
            [
                'rated_user_id' => $ratedUserId,
                'score' => (int) $payload['score'],
                'comment' => $payload['comment'] ?? null,
            ]
        );
    }

    private function releaseEscrowToBuyer(P2PTrade $trade, int $actorUserId): P2PTrade
    {
        return DB::transaction(function () use ($trade, $actorUserId): P2PTrade {
            /** @var P2PTrade $trade */
            $trade = P2PTrade::query()->with(['ad', 'buyer', 'seller'])->lockForUpdate()->findOrFail($trade->id);
            if (!in_array($trade->status, ['payment_sent', 'disputed'], true)) {
                throw new RuntimeException('Trade is not ready for escrow release.');
            }

            $releaseTransaction = $this->escrows->releaseToBuyer($trade, $actorUserId);

            $trade->status = 'released';
            $trade->release_transaction_id = null;
            $trade->release_ledger_transaction_id = $releaseTransaction->id;
            $trade->release_ledger_reference = $releaseTransaction->reference;
            $trade->released_at = now();
            $trade->completed_at = now();
            $trade->save();

            $this->events->record($trade, 'escrow_released', $actorUserId, [
                'ledger_transaction_id' => $releaseTransaction->id,
                'ledger_reference' => $releaseTransaction->reference,
            ]);
            $this->reputation->snapshot((int) $trade->buyer_id);
            $this->reputation->snapshot((int) $trade->seller_id);
            $this->createSystemMessage($trade, 'Escrow released to buyer. Trade completed.');
            $this->publishTradeEvent($trade->fresh(['ad', 'buyer', 'seller']), 'trade_released');
            $this->logAudit($actorUserId, 'p2p_trade_released', ['trade_uuid' => $trade->trade_uuid]);

            return $trade->fresh(['ad', 'buyer', 'seller']);
        });
    }

    private function returnEscrowToSeller(P2PTrade $trade, int $actorUserId, string $reason): P2PTrade
    {
        return DB::transaction(function () use ($trade, $actorUserId, $reason): P2PTrade {
            /** @var P2PTrade $trade */
            $trade = P2PTrade::query()->with(['ad', 'buyer', 'seller'])->lockForUpdate()->findOrFail($trade->id);
            if (in_array($trade->status, ['released', 'cancelled'], true)) {
                return $trade;
            }

            $returnReference = $this->escrows->returnToSeller($trade, $actorUserId, $reason);

            $trade->ad->available_amount = $this->add((string) $trade->ad->available_amount, (string) $trade->crypto_amount);
            if ($trade->ad->status === 'filled') {
                $trade->ad->status = 'active';
            }
            $trade->ad->save();

            $trade->status = 'cancelled';
            $trade->return_transaction_id = null;
            $trade->return_ledger_reference = $returnReference;
            $trade->cancelled_at = now();
            $trade->completed_at = now();
            $trade->save();

            $this->events->record($trade, 'escrow_returned', $actorUserId, [
                'return_reference' => $returnReference,
                'reason' => $reason,
            ]);
            $this->createSystemMessage($trade, $reason);
            $this->publishTradeEvent($trade->fresh(['ad', 'buyer', 'seller']), 'trade_cancelled');
            $this->logAudit($actorUserId, 'p2p_trade_cancelled', [
                'trade_uuid' => $trade->trade_uuid,
                'reason' => $reason,
            ]);

            return $trade->fresh(['ad', 'buyer', 'seller']);
        });
    }

    private function assertEligiblePaymentMethods(int $userId, string $fiatCurrency, array $paymentMethods): void
    {
        if ($paymentMethods === []) {
            throw new RuntimeException('At least one eligible payment method is required.');
        }

        $eligible = P2PPaymentMethod::query()
            ->where('user_id', $userId)
            ->where('fiat_currency', strtoupper($fiatCurrency))
            ->where('is_enabled', true)
            ->pluck('method_type')
            ->map(fn ($method) => trim((string) $method))
            ->unique()
            ->values()
            ->all();

        foreach ($paymentMethods as $paymentMethod) {
            $this->paymentMethodRegistry->assertActive(
                $paymentMethod,
                'p2p',
                $fiatCurrency,
                $this->paymentMethodRegistry->countryForCurrency($fiatCurrency)
            );

            if (!in_array($paymentMethod, $eligible, true)) {
                throw new RuntimeException(sprintf('No eligible payment method is available for %s.', strtoupper($fiatCurrency)));
            }
        }
    }

    private function assertSellAdLiquidityAvailable(int $userId, string $asset, string $requestedAmount, ?int $excludeAdId = null): void
    {
        $account = $this->ledger->getOrCreateAccount($userId, 'funding', $asset);
        $projection = $this->balances->accountProjection($account);

        $reservedByOtherSellAds = (string) P2PAd::query()
            ->where('user_id', $userId)
            ->where('type', 'sell')
            ->whereIn('status', ['active', 'paused'])
            ->when($excludeAdId !== null, fn ($query) => $query->where('id', '!=', $excludeAdId))
            ->sum('available_amount');

        $remainingWalletLiquidity = $this->sub((string) $projection['available'], $reservedByOtherSellAds);

        if ($this->compare($remainingWalletLiquidity, $requestedAmount) < 0) {
            throw new RuntimeException(sprintf(
                'Insufficient available %s balance for this sell ad. Available to publish: %s %s.',
                strtoupper($asset),
                $remainingWalletLiquidity,
                strtoupper($asset)
            ));
        }
    }

    private function resolveTradeSellerPaymentMethod(P2PAd $ad, User $actor, int $sellerId, string $paymentMethod, array $payload): ?array
    {
        $query = P2PPaymentMethod::query()
            ->where('user_id', $sellerId)
            ->where('method_type', $paymentMethod)
            ->where('fiat_currency', $ad->fiat_currency)
            ->where('is_enabled', true)
            ->orderByDesc('is_default')
            ->latest('id');

        if ($ad->type === 'buy') {
            $selectedId = isset($payload['seller_payment_method_id']) ? (int) $payload['seller_payment_method_id'] : 0;
            if ($selectedId > 0) {
                $method = (clone $query)->where('id', $selectedId)->first();
                if (!$method) {
                    throw new RuntimeException('Selected payment method is no longer available for this offer.');
                }
            } else {
                $method = $query->first();
                if (!$method) {
                    throw new RuntimeException('Add a receiving payment method before opening this order.');
                }
            }
        } else {
            $method = $query->first();
            if (!$method) {
                return [
                    'method_type' => $paymentMethod,
                    'fiat_currency' => $ad->fiat_currency,
                    'status' => 'pending_setup',
                ];
            }
        }

        return [
            'id' => $method->id,
            'method_type' => $method->method_type,
            'display_name' => $method->display_name,
            'fiat_currency' => $method->fiat_currency,
            'bank_name' => $method->bank_name,
            'account_name' => $method->account_name,
            'account_number' => $method->account_number,
            'masked_account_number' => $method->account_number ? str_repeat('?', max(strlen((string) $method->account_number) - 4, 0)) . substr((string) $method->account_number, -4) : null,
            'payment_note' => $method->payment_note,
            'is_default' => (bool) $method->is_default,
            'status' => $method->is_enabled ? 'active' : 'disabled',
        ];
    }

    private function getTradeForUser(User $user, string $tradeUuid): P2PTrade
    {
        /** @var P2PTrade|null $trade */
        $trade = P2PTrade::query()
            ->with(['ad.user', 'buyer', 'seller', 'escrowTransaction'])
            ->where('trade_uuid', $tradeUuid)
            ->first();

        if (!$trade || (!in_array($user->id, [$trade->buyer_id, $trade->seller_id], true) && $user->role !== 'admin')) {
            throw new RuntimeException('Trade not found.');
        }

        return $trade;
    }

    private function transformAd(P2PAd $ad): array
    {
        $completedTrades = P2PTrade::query()
            ->where(function (Builder $builder) use ($ad): void {
                $builder->where('buyer_id', $ad->user_id)->orWhere('seller_id', $ad->user_id);
            })
            ->where('status', 'released')
            ->count();

        $tradeCount = P2PTrade::query()
            ->where(function (Builder $builder) use ($ad): void {
                $builder->where('buyer_id', $ad->user_id)->orWhere('seller_id', $ad->user_id);
            })
            ->count();

        $rating = P2PRating::query()->where('rated_user_id', $ad->user_id)->avg('score');

        return [
            'id' => $ad->id,
            'ad_uuid' => $ad->ad_uuid,
            'type' => $ad->type,
            'asset' => $ad->asset,
            'fiat_currency' => $ad->fiat_currency,
            'price' => (string) $ad->price,
            'min_limit' => (string) $ad->min_limit,
            'max_limit' => (string) $ad->max_limit,
            'available_amount' => (string) $ad->available_amount,
            'payment_methods' => $ad->payment_methods ?? [],
            'region' => $ad->region,
            'payment_time_limit_minutes' => $ad->payment_time_limit_minutes,
            'terms_of_trade' => $ad->terms_of_trade,
            'status' => $ad->status,
            'merchant' => [
                'id' => $ad->user?->id,
                'name' => $ad->user?->name,
                'email_verified' => (bool) $ad->user?->email_verified_at,
                'kyc_verified' => (bool) $ad->user?->kyc_verified_at,
                'completed_trades' => $completedTrades,
                'completion_rate' => $tradeCount > 0 ? round(($completedTrades / $tradeCount) * 100, 2) : 0,
                'avg_rating' => $rating ? round((float) $rating, 2) : null,
                'verified_merchant' => (bool) $ad->user?->kyc_verified_at || $completedTrades >= config('p2p.merchant_badge_min_completed_trades', 25),
            ],
        ];
    }

    private function transformTrade(P2PTrade $trade): array
    {
        return [
            'id' => $trade->id,
            'trade_uuid' => $trade->trade_uuid,
            'status' => $trade->status,
            'asset' => $trade->asset,
            'fiat_currency' => $trade->fiat_currency,
            'crypto_amount' => (string) $trade->crypto_amount,
            'fiat_amount' => (string) $trade->fiat_amount,
            'price' => (string) $trade->price,
            'payment_method' => $trade->payment_method,
            'payment_window_minutes' => $trade->payment_window_minutes,
            'payment_deadline' => $trade->payment_deadline?->toISOString(),
            'created_at' => $trade->created_at?->toISOString(),
            'updated_at' => $trade->updated_at?->toISOString(),
            'payment_sent_at' => $trade->payment_sent_at?->toISOString(),
            'released_at' => $trade->released_at?->toISOString(),
            'completed_at' => $trade->completed_at?->toISOString(),
            'buyer' => [
                'id' => $trade->buyer?->id,
                'name' => $trade->buyer?->name,
            ],
            'seller' => [
                'id' => $trade->seller?->id,
                'name' => $trade->seller?->name,
            ],
            'ad' => $trade->ad ? $this->transformAd($trade->ad->loadMissing('user')) : null,
            'metadata' => $trade->metadata ?? [],
            'active_dispute' => $trade->disputes()->whereIn('status', ['open', 'under_review', 'info_requested'])->latest()->first(),
        ];
    }

    private function publicTradeMetadata(P2PTrade $trade): array
    {
        $metadata = $trade->metadata ?? [];
        if (isset($metadata['payment_proof']) && is_array($metadata['payment_proof'])) {
            $metadata['payment_proof'] = $this->publicPaymentProof($metadata['payment_proof']);
        }

        return $metadata;
    }

    private function publicPaymentProof(array $proof): array
    {
        return [
            'file_name' => $proof['file_name'] ?? 'payment-proof',
            'mime_type' => $proof['mime_type'] ?? null,
            'size' => $proof['size'] ?? null,
            'uploaded_by' => $proof['uploaded_by'] ?? null,
            'uploaded_at' => $proof['uploaded_at'] ?? null,
            'download_url' => $proof['download_url'] ?? null,
        ];
    }
    private function transformMessage(P2PMessage $message): array
    {
        return [
            'id' => $message->id,
            'trade_id' => $message->trade_id,
            'sender' => [
                'id' => $message->sender?->id,
                'name' => $message->sender?->name,
            ],
            'message' => $message->message,
            'attachment' => $message->attachment,
            'moderation_status' => $message->moderation_status,
            'moderation_flags' => $message->moderation_flags ?? [],
            'created_at' => $message->created_at?->toISOString(),
        ];
    }

    private function createSystemMessage(P2PTrade $trade, string $message): void
    {
        $systemMessage = P2PMessage::query()->create([
            'trade_id' => $trade->id,
            'sender_id' => $trade->seller_id,
            'encrypted_message' => encrypt($message),
            'attachment' => null,
            'moderation_status' => 'clear',
            'moderation_flags' => ['system'],
        ]);

        $this->publishChatEvent($trade, 'chat_system_message', $this->transformMessage($systemMessage->fresh('sender')));
    }

    private function publishTradeEvent(P2PTrade $trade, string $event, array $payload = []): void
    {
        try {
            $this->blockchain->publishP2PTradeEvent([
                'trade_uuid' => $trade->trade_uuid,
                'event' => $event,
                'payload' => array_merge($this->transformTrade($trade), $payload),
            ]);
        } catch (\Throwable) {
        }
    }

    private function publishChatEvent(P2PTrade $trade, string $event, array $payload): void
    {
        try {
            $this->blockchain->publishP2PTradeEvent([
                'trade_uuid' => $trade->trade_uuid,
                'event' => $event,
                'payload' => $payload,
            ]);
        } catch (\Throwable) {
        }
    }

    private function guardUserRiskProfile(User $user, string $source, ?string $fiatAmount = null): void
    {
        $risk = $this->risk->evaluate($user, $source, $fiatAmount);
        if ($risk['decision'] === 'block_order') {
            throw new RuntimeException('P2P order requires additional verification before continuing.');
        }

        if (
            $fiatAmount !== null
            && !$user->email_verified_at
            && $this->compare($fiatAmount, (string) config('p2p.new_user_trade_limit', 100)) > 0
        ) {
            throw new RuntimeException('New users have lower trade limits until verification is completed.');
        }

        $recentCancelled = P2PTrade::query()
            ->where(function (Builder $builder) use ($user): void {
                $builder->where('buyer_id', $user->id)->orWhere('seller_id', $user->id);
            })
            ->where('status', 'cancelled')
            ->where('updated_at', '>=', now()->subDays(14))
            ->count();

        $recentDisputes = P2PDispute::query()
            ->whereHas('trade', function (Builder $builder) use ($user): void {
                $builder->where('buyer_id', $user->id)->orWhere('seller_id', $user->id);
            })
            ->where('created_at', '>=', now()->subDays(30))
            ->count();

        if ($recentCancelled >= config('p2p.max_recent_cancellations', 5) || $recentDisputes >= config('p2p.max_recent_disputes', 3)) {
            $this->recordSuspiciousActivity($user->id, 'high', [
                'source' => $source,
                'recent_cancelled_trades' => $recentCancelled,
                'recent_disputes' => $recentDisputes,
            ]);
        }
    }

    private function recordSuspiciousActivity(int $userId, string $riskLevel, array $metadata): void
    {
        $record = SuspiciousUser::query()->firstOrNew(['user_id' => $userId]);
        $record->risk_level = strtoupper($riskLevel);
        $record->flag_count = (int) ($record->flag_count ?? 0) + 1;
        $record->status = $record->flag_count >= 3 ? 'monitor' : 'open';
        $record->metadata = array_merge($record->metadata ?? [], [
            'last_p2p_event' => $metadata,
            'updated_at' => now()->toISOString(),
        ]);
        $record->save();
    }

    private function fallbackModeration(?string $body): array
    {
        $flags = [];
        foreach (config('p2p.chat_flag_keywords', []) as $keyword) {
            if ($body !== null && str_contains(strtolower($body), strtolower((string) $keyword))) {
                $flags[] = $keyword;
            }
        }

        return [
            'status' => $flags === [] ? 'clear' : 'flagged',
            'flags' => $flags,
            'warning' => $flags === [] ? null : 'Possible off-platform payment or scam attempt detected.',
        ];
    }

    private function logAudit(int $userId, string $action, array $metadata = []): void
    {
        AuditLog::query()->create([
            'user_id' => $userId,
            'action' => $action,
            'ip_address' => request()?->ip(),
            'device' => request()?->userAgent(),
            'metadata' => $metadata,
        ]);
    }

    private function add(string $left, string $right): string
    {
        return FinancialDecimal::add($left, $right, self::SCALE);
    }

    private function sub(string $left, string $right): string
    {
        return FinancialDecimal::sub($left, $right, self::SCALE);
    }

    private function div(string $left, string $right): string
    {
        if ($this->compare($right, '0') <= 0) {
            throw new RuntimeException('Invalid trade price.');
        }

        return FinancialDecimal::div($left, $right, self::SCALE);
    }

    private function compare(string $left, string $right): int
    {
        return FinancialDecimal::compare($left, $right, self::SCALE);
    }
}

