<?php

declare(strict_types=1);

namespace App\Domain\P2P\BlockTrade;

use App\Domain\P2P\Services\P2PFeeService;
use App\Models\BlockTradeMerchantProfile;
use App\Models\BlockTradeQuote;
use App\Models\BlockTradeReservation;
use App\Models\BlockTradeRfq;
use App\Models\P2PAd;
use App\Models\P2PPaymentMethod;
use App\Models\P2PTrade;
use App\Models\Reservation;
use App\Models\User;
use App\Services\BalanceProjectionService;
use App\Services\CompliancePolicyService;
use App\Services\FinancialDecimal;
use App\Services\LedgerService;
use App\Services\P2PService;
use App\Services\PaymentMethodRegistryService;
use App\Services\ReservationService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class BlockTradeService
{
    public function __construct(
        private readonly BlockTradeFeatureGate $featureGate,
        private readonly P2PService $p2p,
        private readonly P2PFeeService $fees,
        private readonly ReservationService $reservations,
        private readonly LedgerService $ledger,
        private readonly BalanceProjectionService $balances,
        private readonly CompliancePolicyService $compliance,
        private readonly PaymentMethodRegistryService $paymentMethodRegistry,
    ) {}

    public function configuration(): array
    {
        $paymentMethodsAvailable = $this->paymentMethodRegistry
            ->activeMethodTypesForModes(['p2p', 'block_trade']) !== [];

        return [
            'available' => ($this->featureGate->enabled('rfq') || $this->featureGate->enabled('marketplace'))
                && $paymentMethodsAvailable,
            'paused' => ! $this->featureGate->enabled('rfq') && ! $this->featureGate->enabled('marketplace'),
            'payment_methods_available' => $paymentMethodsAvailable,
            'rfq_enabled' => $this->featureGate->enabled('rfq'),
            'marketplace_enabled' => $this->featureGate->enabled('marketplace'),
            'negotiation_enabled' => $this->featureGate->enabled('negotiation'),
            'execution_mode' => 'EXISTING_P2P_ESCROW',
            'payment_confirmation' => 'EXISTING_COUNTERPARTY_CONFIRMATION',
            'rfq_ttl_seconds' => (int) config('block_trade.rfq_ttl_seconds', 600),
            'quote_ttl_seconds' => (int) config('block_trade.quote_ttl_seconds', 60),
            'max_active_rfqs_per_customer' => (int) config('block_trade.max_active_rfqs_per_customer', 3),
            'max_active_quotes_per_provider' => (int) config('block_trade.max_active_quotes_per_provider', 5),
            'external_providers_enabled' => (bool) config('block_trade.external_providers_enabled', false),
            'multi_provider_enabled' => (bool) config('block_trade.multi_provider_enabled', false),
            'collateral_enabled' => (bool) config('block_trade.collateral_enabled', false),
        ];
    }

    public function assets(): array
    {
        $fiatCurrencies = array_values(array_filter(
            (array) config('p2p.supported_fiat', []),
            fn ($currency): bool => $this->activePaymentMethods(null, (string) $currency) !== []
        ));

        return [
            'assets' => array_values((array) config('p2p.supported_assets', [])),
            'fiat_currencies' => $fiatCurrencies,
        ];
    }

    public function limits(): array
    {
        return [
            'minimum_fiat_amounts' => (array) config('block_trade.minimum_fiat_amounts', []),
            'maximum_fiat_amounts' => (array) config('block_trade.maximum_fiat_amounts', []),
            'limits_enabled' => true,
        ];
    }

    public function eligibility(User $user): array
    {
        $profile = BlockTradeMerchantProfile::query()->where('user_id', $user->id)->first();

        return [
            'account_verified' => (bool) $user->email_verified_at,
            'kyc_verified' => (bool) $user->kyc_verified_at,
            'merchant_profile' => $profile ? [
                'classification' => $profile->classification,
                'status' => $profile->status,
                'is_enabled' => $profile->is_enabled,
                'kyb_status' => $profile->kyb_status,
                'risk_status' => $profile->risk_status,
            ] : null,
        ];
    }

    public function paymentMethods(User $user): array
    {
        $approvedMethods = $this->activePaymentMethods($user);
        $methods = P2PPaymentMethod::query()
            ->where('user_id', $user->id)
            ->where('is_enabled', true)
            ->whereIn('method_type', $approvedMethods)
            ->orderByDesc('is_default')
            ->orderBy('id')
            ->get()
            ->map(fn (P2PPaymentMethod $method): array => [
                'id' => $method->id,
                'method_type' => $method->method_type,
                'fiat_currency' => $method->fiat_currency,
                'display_name' => $method->display_name,
                'is_default' => $method->is_default,
            ])
            ->values()
            ->all();

        return ['approved_payment_methods' => $approvedMethods, 'my_receiving_methods' => $methods];
    }

    public function ads(User $user, array $filters = []): array
    {
        $this->assertFeatureEnabled('marketplace');
        $query = P2PAd::query()
            ->with('user')
            ->where('status', 'active')
            ->where('block_trade_enabled', true);

        $currency = ! empty($filters['fiat_currency']) ? strtoupper((string) $filters['fiat_currency']) : null;
        $methodsByCurrency = [];
        $currencies = $currency === null
            ? (array) config('p2p.supported_fiat', [])
            : [$currency];
        foreach ($currencies as $supportedCurrency) {
            $supportedCurrency = strtoupper((string) $supportedCurrency);
            $methods = $this->activePaymentMethods($user, $supportedCurrency);
            if ($methods !== []) {
                $methodsByCurrency[$supportedCurrency] = $methods;
            }
        }

        if ($methodsByCurrency === []) {
            $query->whereRaw('1 = 0');
        } else {
            $query->where(function ($currencyQuery) use ($methodsByCurrency): void {
                foreach ($methodsByCurrency as $supportedCurrency => $methods) {
                    $currencyQuery->orWhere(function ($methodQuery) use ($supportedCurrency, $methods): void {
                        $methodQuery->where('fiat_currency', $supportedCurrency)
                            ->where(function ($supportedMethodQuery) use ($methods): void {
                                foreach ($methods as $method) {
                                    $supportedMethodQuery->orWhereJsonContains('payment_methods', $method);
                                }
                            });
                    });
                }
            });
        }

        if (! empty($filters['asset'])) {
            $query->where('asset', strtoupper((string) $filters['asset']));
        }
        if (! empty($filters['fiat_currency'])) {
            $query->where('fiat_currency', strtoupper((string) $filters['fiat_currency']));
        }
        if (! empty($filters['direction'])) {
            $direction = strtoupper((string) $filters['direction']);
            $query->where('type', $direction === 'BUY' ? 'sell' : 'buy');
        }

        return $query->latest()->paginate((int) ($filters['per_page'] ?? 20))->through(function (P2PAd $ad) use ($methodsByCurrency): array {
            return $this->serializeAd($ad, $methodsByCurrency[strtoupper((string) $ad->fiat_currency)] ?? []);
        })->toArray();
    }

    public function ad(User $user, int $adId): array
    {
        $this->assertFeatureEnabled('marketplace');
        $ad = P2PAd::query()
            ->with('user')
            ->where('status', 'active')
            ->where('block_trade_enabled', true)
            ->find($adId);
        if (! $ad) {
            throw new BlockTradeException('AD_NOT_FOUND', 'Block Trade advertisement was not found.', 404);
        }

        $availableMethods = $this->activePaymentMethods($user, (string) $ad->fiat_currency);
        $adMethods = array_values(array_intersect(
            array_map('strtolower', (array) $ad->payment_methods),
            array_map('strtolower', $availableMethods)
        ));
        if ($adMethods === []) {
            throw new BlockTradeException('AD_NOT_FOUND', 'Block Trade advertisement was not found.', 404);
        }

        return $this->serializeAd($ad, $availableMethods);
    }

    public function createRfq(User $user, array $payload, string $idempotencyKey): array
    {
        $this->assertIdempotencyKey($idempotencyKey);
        $normalized = $this->normalizeRfq($user, $payload);
        $hash = $this->requestHash($normalized);

        $existing = DB::transaction(function () use ($user, $idempotencyKey, $hash, $normalized): array {
            $result = $this->runIdempotent($user, $idempotencyKey, 'RFQ_CREATE', $hash, function () use ($user, $normalized): array {
                $this->assertFeatureEnabled('rfq');
                $lockedUser = User::query()->lockForUpdate()->findOrFail($user->id);
                $this->assertCustomerEligible($lockedUser);

                $active = BlockTradeRfq::query()
                    ->where('customer_user_id', $lockedUser->id)
                    ->where('status', 'SUBMITTED')
                    ->where('expires_at', '>', now())
                    ->count();
                if ($active >= (int) config('block_trade.max_active_rfqs_per_customer', 3)) {
                    throw new BlockTradeException('ACTIVE_RFQ_LIMIT', 'Cancel or allow an existing RFQ to expire before creating another.', 429);
                }

                $compliance = $this->compliance->decide($lockedUser, 'P2P', [
                    'action' => 'BLOCK_TRADE_RFQ',
                    'amount' => (string) $normalized['requested_amount'],
                    'currency' => $normalized['amount_type'] === 'FIAT' ? $normalized['fiat_currency'] : $normalized['asset'],
                    'jurisdiction' => $lockedUser->verified_country ?: $lockedUser->residence_country,
                    'log' => true,
                ]);
                if (($compliance['decision'] ?? null) !== 'ALLOW') {
                    throw new BlockTradeException('COMPLIANCE_REVIEW_REQUIRED', 'This account is not eligible for Block Trade.', 403);
                }

                $this->assertConfiguredLimits($normalized);
                $rfq = BlockTradeRfq::query()->create([
                    'rfq_uuid' => (string) Str::uuid(),
                    'customer_user_id' => $lockedUser->id,
                    'target_ad_id' => $normalized['target_ad_id'],
                    'direction' => $normalized['direction'],
                    'asset' => $normalized['asset'],
                    'fiat_currency' => $normalized['fiat_currency'],
                    'amount_type' => $normalized['amount_type'],
                    'requested_amount' => $normalized['requested_amount'],
                    'seller_payment_method_id' => $normalized['seller_payment_method_id'],
                    'payment_method' => $normalized['payment_method'],
                    'settlement_preference' => $normalized['settlement_preference'],
                    'status' => 'SUBMITTED',
                    'risk_assessment_reference' => (string) Str::uuid(),
                    'expires_at' => now()->addSeconds((int) config('block_trade.rfq_ttl_seconds', 600)),
                    'metadata' => ['compliance' => $compliance],
                ]);

                $providers = $this->selectProviders($rfq);
                foreach ($providers as $rank => $provider) {
                    DB::table('block_trade_rfq_recipients')->insert([
                        'rfq_id' => $rfq->id,
                        'provider_user_id' => $provider['provider_user_id'],
                        'distribution_rank' => $rank + 1,
                        'selection_score' => $provider['selection_score'],
                        'status' => 'INVITED',
                        'invited_at' => now(),
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }
                $this->recordAudit($lockedUser->id, $rfq->id, null, null, 'RFQ_SUBMITTED', [
                    'rfq_uuid' => $rfq->rfq_uuid,
                    'provider_count' => count($providers),
                ]);

                return ['rfq_uuid' => $rfq->rfq_uuid];
            });

            return $result;
        });

        return $this->rfq($user, (string) $existing['rfq_uuid']);
    }

    public function marketplaceQuoteRequest(User $user, int $adId, array $payload, string $idempotencyKey): array
    {
        $request = $this->normalizeRfq([
            'direction' => $payload['direction'] ?? null,
            'asset' => $payload['asset'] ?? null,
            'fiat_currency' => $payload['fiat_currency'] ?? null,
            'amount_type' => $payload['amount_type'] ?? null,
            'amount' => $payload['amount'] ?? null,
            'payment_method' => $payload['payment_method'] ?? null,
            'seller_payment_method_id' => $payload['seller_payment_method_id'] ?? null,
            'target_ad_id' => $adId,
        ], $user);

        $rfq = $this->createRfq($user, $request, $idempotencyKey);
        $provider = P2PAd::query()->with('user')->whereKey($adId)->where('block_trade_enabled', true)->first();
        if (! $provider) {
            throw new BlockTradeException('AD_NOT_FOUND', 'Block Trade advertisement was not found.', 404);
        }

        $rfqModel = BlockTradeRfq::query()->where('rfq_uuid', $rfq['rfq_uuid'])->firstOrFail();
        $quote = $this->submitMerchantQuote($provider->user, $rfqModel->rfq_uuid, [
            'payment_method' => $request['payment_method'],
            'seller_payment_method_id' => $request['seller_payment_method_id'],
        ], $idempotencyKey);

        return ['rfq' => $rfq, 'quote' => $quote];
    }

    public function submitMerchantQuote(User $provider, string $rfqUuid, array $payload, string $idempotencyKey): array
    {
        $this->assertIdempotencyKey($idempotencyKey);
        $hash = $this->requestHash(['rfq_uuid' => $rfqUuid, 'payment_method' => $payload['payment_method'] ?? null]);

        $result = DB::transaction(function () use ($provider, $rfqUuid, $payload, $idempotencyKey, $hash): array {
            return $this->runIdempotent($provider, $idempotencyKey, 'QUOTE_CREATE', $hash, function () use ($provider, $rfqUuid, $payload): array {
                $this->assertFeatureEnabled('rfq');
                $this->assertMerchantEligible($provider);
                $rfq = BlockTradeRfq::query()->where('rfq_uuid', $rfqUuid)->lockForUpdate()->first();
                if (! $rfq) {
                    throw new BlockTradeException('RFQ_NOT_FOUND', 'RFQ was not found.', 404);
                }
                if (! in_array($rfq->status, ['SUBMITTED', 'QUOTES_AVAILABLE'], true) || $rfq->expires_at->isPast()) {
                    throw new BlockTradeException('RFQ_NOT_ACCEPTING_QUOTES', 'RFQ is not accepting quotes.', 409);
                }
                $recipient = DB::table('block_trade_rfq_recipients')
                    ->where('rfq_id', $rfq->id)
                    ->where('provider_user_id', $provider->id)
                    ->lockForUpdate()
                    ->first();
                if (! $recipient) {
                    throw new BlockTradeException('RFQ_NOT_DISTRIBUTED_TO_PROVIDER', 'RFQ was not distributed to this provider.', 403);
                }
                $ad = P2PAd::query()->whereKey($rfq->target_ad_id)->with('user')->lockForUpdate()->first();
                if (! $ad || $ad->user_id !== $provider->id || ! $ad->block_trade_enabled || $ad->status !== 'active') {
                    throw new BlockTradeException('AD_NOT_ELIGIBLE', 'Advertisement is not eligible for Block Trade quote submission.', 409);
                }
                $paymentMethod = $this->canonicalPaymentMethod(
                    (string) ($payload['payment_method'] ?? $rfq->payment_method),
                    $rfq->fiat_currency
                );
                if (! in_array(strtolower($paymentMethod), array_map('strtolower', (array) $ad->payment_methods), true)) {
                    throw new BlockTradeException('PAYMENT_METHOD_UNAVAILABLE', 'Advertisement does not support the selected payment method.', 409);
                }
                $sellerId = strtolower($ad->type) === 'sell' ? $provider->id : $rfq->customer_user_id;
                $paymentMethodQuery = P2PPaymentMethod::query()
                    ->where('user_id', $sellerId)
                    ->where('is_enabled', true)
                    ->where('method_type', $paymentMethod)
                    ->where('fiat_currency', $rfq->fiat_currency);
                $sellerPaymentMethodId = isset($payload['seller_payment_method_id'])
                    ? (int) $payload['seller_payment_method_id']
                    : (int) ($rfq->seller_payment_method_id ?? 0);
                $sellerPaymentMethod = $sellerPaymentMethodId > 0
                    ? (clone $paymentMethodQuery)->whereKey($sellerPaymentMethodId)->first()
                    : $paymentMethodQuery->where('is_default', true)->first();
                if (! $sellerPaymentMethod) {
                    throw new BlockTradeException('PAYMENT_METHOD_UNAVAILABLE', 'Select an active receiving method for this Block Trade order.', 409);
                }
                if (strtolower($ad->type) === 'sell' && strtoupper($rfq->direction) !== 'BUY'
                    || strtolower($ad->type) === 'buy' && strtoupper($rfq->direction) !== 'SELL') {
                    throw new BlockTradeException('DIRECTION_MISMATCH', 'Advertisement direction does not match RFQ direction.', 409);
                }

                $activeQuotes = BlockTradeQuote::query()->where('provider_user_id', $provider->id)->where('status', 'ACTIVE')->where('expires_at', '>', now())->count();
                if ($activeQuotes >= (int) config('block_trade.max_active_quotes_per_provider', 5)) {
                    throw new BlockTradeException('ACTIVE_QUOTE_LIMIT', 'Provider has too many active Block Trade quotes.', 429);
                }

                $amounts = $this->calculateAmounts($rfq, $ad);
                $this->assertAmountWithinAdAndConfiguredLimits($rfq, $ad, $amounts);
                $fee = $this->fees->quote($rfq->asset, $amounts['crypto_amount']);

                $quote = BlockTradeQuote::query()->create([
                    'quote_uuid' => (string) Str::uuid(),
                    'rfq_id' => $rfq->id,
                    'provider_user_id' => $provider->id,
                    'ad_id' => $ad->id,
                    'quote_version' => 1,
                    'asset' => $rfq->asset,
                    'fiat_currency' => $rfq->fiat_currency,
                    'crypto_amount' => $amounts['crypto_amount'],
                    'fiat_amount' => $amounts['fiat_amount'],
                    'price' => (string) $ad->price,
                    'effective_rate' => (string) $ad->price,
                    'fee_asset' => $fee['fee_asset'],
                    'platform_fee' => $fee['fee_amount'],
                    'net_crypto_amount' => $fee['net_amount'],
                    'total_payable_fiat' => $amounts['fiat_amount'],
                    'payment_method' => $paymentMethod,
                    'seller_payment_method_id' => (int) $sellerPaymentMethod->id,
                    'pricing_version' => 'P2P_FIXED_AD_V1',
                    'status' => 'ACTIVE',
                    'expires_at' => now()->addSeconds((int) config('block_trade.quote_ttl_seconds', 60)),
                    'fee_snapshot' => [
                        'fee_asset' => $fee['fee_asset'],
                        'fee_amount' => $fee['fee_amount'],
                        'fee_rate' => $fee['fee_rate'],
                        'net_amount' => $fee['net_amount'],
                        'pricing_decision' => $fee['pricing_decision'] ?? null,
                    ],
                    'metadata' => ['fixed_ad_price' => true],
                ]);

                $sellerId = strtolower($ad->type) === 'sell' ? $provider->id : $rfq->customer_user_id;
                $sellerAccount = $this->ledger->getOrCreateAccount($sellerId, 'funding', $rfq->asset);
                $reservation = $this->reservations->reserve(
                    $sellerAccount->id,
                    $rfq->asset,
                    $amounts['crypto_amount'],
                    'block_trade_quote',
                    'block_trade_quote',
                    (string) $quote->quote_uuid,
                    'block-trade:quote:'.$quote->quote_uuid,
                    ['quote_id' => $quote->id, 'quote_uuid' => $quote->quote_uuid],
                    $quote->expires_at,
                );
                BlockTradeReservation::query()->create([
                    'reservation_uuid' => (string) Str::uuid(),
                    'quote_id' => $quote->id,
                    'ad_id' => $ad->id,
                    'provider_user_id' => $provider->id,
                    'customer_user_id' => $rfq->customer_user_id,
                    'financial_reservation_id' => $reservation->reservation_id,
                    'crypto_amount' => $amounts['crypto_amount'],
                    'asset' => $rfq->asset,
                    'status' => 'ACTIVE',
                    'expires_at' => $quote->expires_at,
                    'metadata' => ['seller_user_id' => $sellerId],
                ]);
                $quote->reservation_id = $reservation->reservation_id;
                $quote->save();

                $rfq->status = 'QUOTES_AVAILABLE';
                $rfq->save();
                DB::table('block_trade_rfq_recipients')->where('rfq_id', $rfq->id)->where('provider_user_id', $provider->id)->update([
                    'status' => 'QUOTED',
                    'updated_at' => now(),
                ]);
                $this->recordAudit($provider->id, $rfq->id, $quote->id, null, 'QUOTE_CREATED', [
                    'quote_uuid' => $quote->quote_uuid,
                    'reservation_id' => $reservation->reservation_id,
                ]);

                return ['quote_uuid' => $quote->quote_uuid];
            });
        });

        return $this->serializeQuote(BlockTradeQuote::query()->where('quote_uuid', $result['quote_uuid'])->firstOrFail());
    }

    public function quote(User $user, string $quoteUuid): array
    {
        $quote = BlockTradeQuote::query()->with(['rfq', 'ad'])->where('quote_uuid', $quoteUuid)->first();
        if (! $quote) {
            throw new BlockTradeException('QUOTE_NOT_FOUND', 'Quote was not found.', 404);
        }
        if ($quote->rfq->customer_user_id !== $user->id && $quote->provider_user_id !== $user->id) {
            throw new BlockTradeException('QUOTE_ACCESS_DENIED', 'Quote is not visible to this account.', 403);
        }

        return $this->serializeQuote($quote);
    }

    public function quotes(User $user, string $rfqUuid): array
    {
        $rfq = $this->ownedRfq($user, $rfqUuid);

        return BlockTradeQuote::query()
            ->where('rfq_id', $rfq->id)
            ->orderBy('id')
            ->get()
            ->map(fn (BlockTradeQuote $quote): array => $this->serializeQuote($quote))
            ->values()
            ->all();
    }

    public function rfq(User $user, string $rfqUuid): array
    {
        $rfq = $this->ownedRfq($user, $rfqUuid);

        return $this->serializeRfq($rfq);
    }

    public function rfqs(User $user, int $perPage = 20): array
    {
        return BlockTradeRfq::query()
            ->where('customer_user_id', $user->id)
            ->latest('id')
            ->paginate(max(1, min(50, $perPage)))
            ->through(fn (BlockTradeRfq $rfq): array => $this->serializeRfq($rfq))
            ->toArray();
    }

    public function cancelRfq(User $user, string $rfqUuid, string $idempotencyKey): array
    {
        $this->assertIdempotencyKey($idempotencyKey);
        $hash = $this->requestHash(['rfq_uuid' => $rfqUuid]);
        $result = DB::transaction(function () use ($user, $rfqUuid, $idempotencyKey, $hash): array {
            return $this->runIdempotent($user, $idempotencyKey, 'RFQ_CANCEL', $hash, function () use ($user, $rfqUuid): array {
                $rfq = $this->ownedRfq($user, $rfqUuid);
                if (! in_array($rfq->status, ['SUBMITTED', 'QUOTES_AVAILABLE'], true)) {
                    throw new BlockTradeException('RFQ_NOT_CANCELLABLE', 'This RFQ can no longer be cancelled.', 409);
                }
                $rfq->status = 'CANCELLED';
                $rfq->cancelled_at = now();
                $rfq->save();
                $this->releaseRfqReservations($rfq, 'CANCELLED');
                $this->recordAudit($user->id, $rfq->id, null, null, 'RFQ_CANCELLED', ['rfq_uuid' => $rfqUuid]);

                return ['rfq_uuid' => $rfqUuid];
            });
        });

        return $this->serializeRfq($this->ownedRfq($user, (string) $result['rfq_uuid']));
    }

    public function rejectQuote(User $user, string $quoteUuid, string $idempotencyKey): array
    {
        $this->assertIdempotencyKey($idempotencyKey);
        $hash = $this->requestHash(['quote_uuid' => $quoteUuid]);
        $result = DB::transaction(function () use ($user, $quoteUuid, $idempotencyKey, $hash): array {
            return $this->runIdempotent($user, $idempotencyKey, 'QUOTE_REJECT', $hash, function () use ($user, $quoteUuid): array {
                $quote = BlockTradeQuote::query()->with('rfq')->where('quote_uuid', $quoteUuid)->lockForUpdate()->first();
                if (! $quote) {
                    throw new BlockTradeException('QUOTE_NOT_FOUND', 'Quote was not found.', 404);
                }
                if ($quote->rfq->customer_user_id !== $user->id) {
                    throw new BlockTradeException('QUOTE_ACCESS_DENIED', 'Quote does not belong to this account.', 403);
                }
                if (! in_array($quote->status, ['ACTIVE'], true)) {
                    throw new BlockTradeException('QUOTE_NOT_ACTIVE', 'This quote is no longer active.', 409);
                }
                $quote->status = 'REJECTED';
                $quote->rejected_at = now();
                $quote->save();
                $this->releaseQuoteReservation($quote, 'REJECTED');
                $this->recordAudit($user->id, $quote->rfq_id, $quote->id, null, 'QUOTE_REJECTED', ['quote_uuid' => $quoteUuid]);

                return ['quote_uuid' => $quoteUuid];
            });
        });

        return $this->serializeQuote(BlockTradeQuote::query()->where('quote_uuid', $result['quote_uuid'])->firstOrFail());
    }

    public function acceptQuote(User $user, string $quoteUuid, string $idempotencyKey): array
    {
        $this->assertIdempotencyKey($idempotencyKey);
        $hash = $this->requestHash(['quote_uuid' => $quoteUuid]);
        $result = DB::transaction(function () use ($user, $quoteUuid, $idempotencyKey, $hash): array {
            return $this->runIdempotent($user, $idempotencyKey, 'QUOTE_ACCEPT', $hash, function () use ($user, $quoteUuid): array {
                $this->assertFeatureEnabled('rfq');
                $lockedUser = User::query()->lockForUpdate()->findOrFail($user->id);
                $quote = BlockTradeQuote::query()->with('rfq')->where('quote_uuid', $quoteUuid)->lockForUpdate()->first();
                if (! $quote) {
                    throw new BlockTradeException('QUOTE_NOT_FOUND', 'Quote was not found.', 404);
                }
                if ($quote->rfq->customer_user_id !== $lockedUser->id) {
                    throw new BlockTradeException('QUOTE_ACCESS_DENIED', 'Quote does not belong to this account.', 403);
                }
                if ($quote->status !== 'ACTIVE') {
                    throw new BlockTradeException('QUOTE_NOT_ACTIVE', 'This quote is no longer available.', 409);
                }
                if ($quote->expires_at->isPast() || $quote->rfq->expires_at->isPast()) {
                    $this->releaseQuoteReservation($quote, 'EXPIRED');
                    $quote->status = 'EXPIRED';
                    $quote->save();
                    throw new BlockTradeException('QUOTE_EXPIRED', 'The quote expired before acceptance.', 409);
                }
                $this->assertCustomerEligible($lockedUser);

                $ad = P2PAd::query()->with('user')->lockForUpdate()->find((int) $quote->ad_id);
                $provider = User::query()->lockForUpdate()->find((int) $quote->provider_user_id);
                if (! $ad || ! $provider || $ad->user_id !== $provider->id || ! $ad->block_trade_enabled || $ad->status !== 'active'
                    || FinancialDecimal::compare((string) $ad->price, (string) $quote->price) !== 0) {
                    $this->releaseQuoteReservation($quote, 'INVALIDATED');
                    $quote->status = 'REJECTED';
                    $quote->save();
                    throw new BlockTradeException('QUOTE_INVALIDATED', 'The merchant offer changed. Request a new quote.', 409);
                }

                $financialReservation = Reservation::query()->where('reservation_id', $quote->reservation_id)->lockForUpdate()->first();
                $capacityReservation = BlockTradeReservation::query()->where('quote_id', $quote->id)->lockForUpdate()->first();
                if (! $financialReservation || ! $capacityReservation
                    || $financialReservation->status !== Reservation::STATUS_ACTIVE
                    || $financialReservation->expires_at?->isPast()
                    || $capacityReservation->status !== 'ACTIVE') {
                    $this->releaseQuoteReservation($quote, 'EXPIRED');
                    $quote->status = 'EXPIRED';
                    $quote->save();
                    throw new BlockTradeException('QUOTE_EXPIRED', 'The quote reservation expired. Request a new quote.', 409);
                }

                $paymentMethod = P2PPaymentMethod::query()
                    ->where('id', $quote->seller_payment_method_id)
                    ->where('is_enabled', true)
                    ->where('method_type', $quote->payment_method)
                    ->where('fiat_currency', $quote->fiat_currency)
                    ->first();
                $sellerId = strtolower($ad->type) === 'sell' ? $provider->id : $lockedUser->id;
                if (! $paymentMethod || (int) $paymentMethod->user_id !== $sellerId) {
                    throw new BlockTradeException('PAYMENT_METHOD_UNAVAILABLE', 'The selected payment method is no longer available.', 409);
                }

                $capacityReservation->status = 'CONVERTED';
                $capacityReservation->converted_at = now();
                $capacityReservation->save();

                $trade = $this->p2p->openTrade($lockedUser, (int) $ad->id, [
                    'fiat_amount' => (string) $quote->fiat_amount,
                    'payment_method' => (string) $quote->payment_method,
                    'seller_payment_method_id' => (int) $quote->seller_payment_method_id,
                    '_block_trade' => [
                        'rfq_uuid' => $quote->rfq->rfq_uuid,
                        'quote_uuid' => $quote->quote_uuid,
                        'reservation_id' => $quote->reservation_id,
                        'crypto_amount' => (string) $quote->crypto_amount,
                        'fee_snapshot' => [
                            'fee_amount' => (string) data_get($quote->fee_snapshot, 'fee_amount', '0'),
                            'net_amount' => (string) data_get($quote->fee_snapshot, 'net_amount', $quote->crypto_amount),
                            'fee_rate' => (string) data_get($quote->fee_snapshot, 'fee_rate', '0'),
                        ],
                        'pricing_version' => (string) $quote->pricing_version,
                    ],
                ]);

                $quote->status = 'ACCEPTED';
                $quote->accepted_at = now();
                $quote->accepted_trade_id = $trade->id;
                $quote->save();
                $quote->rfq->status = 'ACCEPTED';
                $quote->rfq->accepted_quote_uuid = $quote->quote_uuid;
                $quote->rfq->accepted_at = now();
                $quote->rfq->save();

                $this->releaseCompetingReservations($quote);
                $this->recordAudit($lockedUser->id, $quote->rfq_id, $quote->id, $trade->id, 'QUOTE_ACCEPTED', [
                    'quote_uuid' => $quoteUuid,
                    'trade_uuid' => $trade->trade_uuid,
                ]);

                return ['quote_uuid' => $quoteUuid, 'trade_uuid' => $trade->trade_uuid];
            });
        });

        return [
            'quote' => $this->serializeQuote(BlockTradeQuote::query()->where('quote_uuid', $quoteUuid)->firstOrFail()),
            'order' => $this->p2p->showTradeForUser($user, (string) $result['trade_uuid']),
        ];
    }

    public function merchantProfile(User $user): array
    {
        $profile = BlockTradeMerchantProfile::query()->where('user_id', $user->id)->first();

        return $profile ? $profile->toArray() : ['eligible' => false, 'classification' => null, 'status' => 'NOT_APPLIED'];
    }

    public function merchantRfqs(User $user, int $perPage = 20): array
    {
        $this->assertMerchantEligible($user);

        return BlockTradeRfq::query()
            ->whereHas('quotes', fn ($query) => $query->where('provider_user_id', $user->id))
            ->orWhereIn('id', DB::table('block_trade_rfq_recipients')->where('provider_user_id', $user->id)->pluck('rfq_id'))
            ->latest('id')
            ->paginate(max(1, min(50, $perPage)))
            ->through(fn (BlockTradeRfq $rfq): array => $this->serializeRfq($rfq))
            ->toArray();
    }

    public function merchantLiquidity(User $user): array
    {
        $this->assertMerchantEligible($user);
        $ads = P2PAd::query()
            ->where('user_id', $user->id)
            ->where('block_trade_enabled', true)
            ->get(['id', 'asset', 'fiat_currency', 'type', 'available_amount', 'status']);

        return [
            'ads' => $ads->map(function (P2PAd $ad): array {
                $reserved = (string) BlockTradeReservation::query()->where('ad_id', $ad->id)->where('status', 'ACTIVE')->where('expires_at', '>', now())->sum('crypto_amount');

                return [
                    'ad_id' => $ad->id,
                    'asset' => $ad->asset,
                    'fiat_currency' => $ad->fiat_currency,
                    'direction' => strtoupper($ad->type),
                    'available_liquidity' => (string) $ad->available_amount,
                    'reserved_liquidity' => $reserved,
                    'status' => $ad->status,
                ];
            })->values()->all(),
        ];
    }

    public function merchantPerformance(User $user): array
    {
        $this->assertMerchantEligible($user);
        $quotes = BlockTradeQuote::query()->where('provider_user_id', $user->id);
        $completed = P2PTrade::query()->where('seller_id', $user->id)->where('execution_mode', 'BLOCK_TRADE')->count();
        $active = (clone $quotes)->where('status', 'ACTIVE')->count();
        $accepted = (clone $quotes)->where('status', 'ACCEPTED')->count();

        return [
            'completed_orders' => $completed,
            'active_quotes' => $active,
            'accepted_quotes' => $accepted,
            'quote_acceptance_rate' => $active + $accepted > 0 ? round($accepted / ($active + $accepted), 4) : 0,
        ];
    }

    public function orders(User $user, ?string $status = null, int $perPage = 20): array
    {
        $query = P2PTrade::query()
            ->with(['ad', 'buyer', 'seller'])
            ->where('execution_mode', 'BLOCK_TRADE')
            ->where(function ($builder) use ($user): void {
                $builder->where('buyer_id', $user->id)->orWhere('seller_id', $user->id);
            });
        if ($status) {
            $query->where('status', $status);
        }

        return $query->latest('id')->paginate(max(1, min(50, $perPage)))->toArray();
    }

    public function order(User $user, string $tradeUuid): P2PTrade
    {
        $trade = P2PTrade::query()
            ->with(['ad', 'buyer', 'seller'])
            ->where('trade_uuid', $tradeUuid)
            ->where('execution_mode', 'BLOCK_TRADE')
            ->first();
        if (! $trade || ($trade->buyer_id !== $user->id && $trade->seller_id !== $user->id)) {
            throw new BlockTradeException('ORDER_NOT_FOUND', 'Block Trade order was not found.', 404);
        }

        return $trade;
    }

    public function expireDue(int $limit = 500): int
    {
        $count = 0;
        BlockTradeRfq::query()
            ->whereIn('status', ['SUBMITTED', 'QUOTES_AVAILABLE'])
            ->where('expires_at', '<=', now())
            ->orderBy('id')
            ->limit(max(1, min(5000, $limit)))
            ->get()
            ->each(function (BlockTradeRfq $rfq) use (&$count): void {
                $rfq->status = 'EXPIRED';
                $rfq->save();
                $this->releaseRfqReservations($rfq, 'EXPIRED');
                $count++;
            });

        BlockTradeQuote::query()
            ->where('status', 'ACTIVE')
            ->where('expires_at', '<=', now())
            ->orderBy('id')
            ->limit(max(1, min(5000, $limit)))
            ->get()
            ->each(function (BlockTradeQuote $quote) use (&$count): void {
                $quote->status = 'EXPIRED';
                $quote->save();
                $this->releaseQuoteReservation($quote, 'EXPIRED');
                $count++;
            });

        $this->reservations->expireDueReservations();

        return $count;
    }

    private function activePaymentMethods(?User $user = null, ?string $currency = null): array
    {
        $country = $user?->verified_country ?: $user?->residence_country;
        if (($country === null || trim((string) $country) === '') && $currency !== null) {
            $country = $this->paymentMethodRegistry->countryForCurrency($currency);
        }

        return $this->paymentMethodRegistry->activeMethodTypesForModes(
            ['p2p', 'block_trade'],
            $currency,
            $country === null || trim((string) $country) === '' ? null : strtoupper((string) $country)
        );
    }

    private function canonicalPaymentMethod(string $requested, string $currency, ?User $user = null): string
    {
        $requested = strtolower(trim($requested));
        foreach ($this->activePaymentMethods($user, $currency) as $method) {
            if (strtolower((string) $method) === $requested) {
                return (string) $method;
            }
        }

        throw new BlockTradeException('PAYMENT_METHOD_UNAVAILABLE', 'The selected payment method is not approved and available for Block Trade.', 422);
    }

    private function assertFeatureEnabled(string $capability): void
    {
        if (! $this->featureGate->enabled($capability)) {
            throw new BlockTradeException('BLOCK_TRADE_DISABLED', 'Block Trade is not enabled for this environment.', 503);
        }
    }

    private function assertIdempotencyKey(string $key): void
    {
        if (! preg_match('/^[A-Za-z0-9._:-]{8,160}$/', $key)) {
            throw new BlockTradeException('IDEMPOTENCY_KEY_REQUIRED', 'A valid Idempotency-Key header is required.', 422);
        }
    }

    private function normalizeRfq(User $user, array $payload): array
    {
        $direction = strtoupper(trim((string) ($payload['direction'] ?? '')));
        $asset = strtoupper(trim((string) ($payload['asset'] ?? '')));
        $fiat = strtoupper(trim((string) ($payload['fiat_currency'] ?? '')));
        $amountType = strtoupper(trim((string) ($payload['amount_type'] ?? 'FIAT')));
        $amount = FinancialDecimal::normalize((string) ($payload['amount'] ?? $payload['requested_amount'] ?? '0'));

        if (! in_array($direction, ['BUY', 'SELL'], true)
            || ! in_array($asset, array_map('strtoupper', (array) config('p2p.supported_assets', [])), true)
            || ! in_array($fiat, array_map('strtoupper', (array) config('p2p.supported_fiat', [])), true)
            || ! in_array($amountType, ['FIAT', 'CRYPTO'], true)
            || FinancialDecimal::compare($amount, '0') <= 0
            || trim((string) ($payload['payment_method'] ?? '')) === '') {
            throw new BlockTradeException('INVALID_RFQ', 'Provide a valid direction, asset, fiat currency, amount and payment method.', 422);
        }
        $paymentMethod = $this->canonicalPaymentMethod((string) $payload['payment_method'], $fiat, $user);

        return [
            'direction' => $direction,
            'asset' => $asset,
            'fiat_currency' => $fiat,
            'amount_type' => $amountType,
            'requested_amount' => $amount,
            'target_ad_id' => isset($payload['target_ad_id']) ? (int) $payload['target_ad_id'] : null,
            'seller_payment_method_id' => isset($payload['seller_payment_method_id']) ? (int) $payload['seller_payment_method_id'] : null,
            'payment_method' => $paymentMethod,
            'settlement_preference' => strtoupper((string) ($payload['settlement_preference'] ?? 'STANDARD')),
        ];
    }

    private function assertCustomerEligible(User $user): void
    {
        if (! in_array(strtoupper((string) $user->account_status), ['ACTIVE', 'FULLY_ACTIVE'], true)
            || ! $user->email_verified_at) {
            throw new BlockTradeException('ACCOUNT_VERIFICATION_REQUIRED', 'Verify and activate your account before Block Trade execution.', 403);
        }
        if (! $user->kyc_verified_at) {
            throw new BlockTradeException('KYC_REQUIRED', 'Complete identity verification before Block Trade execution.', 403);
        }
    }

    private function assertMerchantEligible(User $merchant): void
    {
        $profile = BlockTradeMerchantProfile::query()->where('user_id', $merchant->id)->lockForUpdate()->first();
        if (! $profile || ! $profile->is_enabled
            || strtolower($profile->status) !== 'approved'
            || strtolower($profile->risk_status) === 'restricted'
            || ! $merchant->email_verified_at
            || ! $merchant->kyc_verified_at
            || ! in_array(strtoupper((string) $merchant->account_status), ['ACTIVE', 'FULLY_ACTIVE'], true)) {
            throw new BlockTradeException('MERCHANT_INELIGIBLE', 'An approved, verified Block Trade merchant profile is required.', 403);
        }
    }

    private function assertConfiguredLimits(array $request): void
    {
        $minimums = (array) config('block_trade.minimum_fiat_amounts', []);
        $maximums = (array) config('block_trade.maximum_fiat_amounts', []);
        $fiat = strtoupper($request['fiat_currency']);
        if (! array_key_exists($fiat, $minimums) || ! array_key_exists($fiat, $maximums)) {
            throw new BlockTradeException('LIMITS_NOT_CONFIGURED', 'Block Trade limits are not configured for this fiat currency.', 503);
        }
        $minimum = (string) $minimums[$fiat];
        $maximum = (string) $maximums[$fiat];
        $fiatAmount = $request['amount_type'] === 'FIAT'
            ? $request['requested_amount']
            : null;
        if ($fiatAmount === null) {
            return;
        }
        if (FinancialDecimal::compare($fiatAmount, $minimum) < 0
            || FinancialDecimal::compare($fiatAmount, $maximum) > 0) {
            throw new BlockTradeException('AMOUNT_OUTSIDE_LIMITS', 'Requested amount is outside configured Block Trade limits.', 422);
        }
    }

    private function selectProviders(BlockTradeRfq $rfq): array
    {
        $query = P2PAd::query()
            ->with('user')
            ->where('status', 'active')
            ->where('block_trade_enabled', true)
            ->where('asset', $rfq->asset)
            ->where('fiat_currency', $rfq->fiat_currency)
            ->where('type', strtoupper($rfq->direction) === 'BUY' ? 'sell' : 'buy');
        if ($rfq->target_ad_id) {
            $query->whereKey($rfq->target_ad_id);
        }

        $providers = [];
        foreach ($query->limit((int) config('block_trade.max_distribution_providers', 5))->get() as $ad) {
            if (! in_array(strtolower($rfq->payment_method), array_map('strtolower', (array) $ad->payment_methods), true)) {
                continue;
            }
            $profile = BlockTradeMerchantProfile::query()->where('user_id', $ad->user_id)->where('is_enabled', true)->where('status', 'approved')->first();
            if (! $profile) {
                continue;
            }
            $providers[] = [
                'provider_user_id' => $ad->user_id,
                'selection_score' => (float) (string) $ad->price,
            ];
        }

        return array_values(array_unique($providers, SORT_REGULAR));
    }

    private function calculateAmounts(BlockTradeRfq $rfq, P2PAd $ad): array
    {
        $cryptoAmount = $rfq->amount_type === 'CRYPTO'
            ? FinancialDecimal::normalize((string) $rfq->requested_amount)
            : FinancialDecimal::normalize(FinancialDecimal::div((string) $rfq->requested_amount, (string) $ad->price));
        $fiatAmount = $rfq->amount_type === 'FIAT'
            ? FinancialDecimal::normalize((string) $rfq->requested_amount)
            : FinancialDecimal::normalize(FinancialDecimal::mul((string) $rfq->requested_amount, (string) $ad->price));

        return ['crypto_amount' => $cryptoAmount, 'fiat_amount' => $fiatAmount];
    }

    private function assertAmountWithinAdAndConfiguredLimits(BlockTradeRfq $rfq, P2PAd $ad, array $amounts): void
    {
        if (FinancialDecimal::compare($amounts['fiat_amount'], (string) $ad->min_limit) < 0
            || FinancialDecimal::compare($amounts['fiat_amount'], (string) $ad->max_limit) > 0) {
            throw new BlockTradeException('AMOUNT_OUTSIDE_AD_LIMITS', 'Requested amount is outside advertisement limits.', 422);
        }
        $request = $rfq->toArray();
        $request['amount_type'] = 'FIAT';
        $request['requested_amount'] = $amounts['fiat_amount'];
        $this->assertConfiguredLimits($request);

        $activeExpress = (string) DB::table('p2p_express_liquidity_reservations')
            ->where('ad_id', $ad->id)->where('status', 'ACTIVE')->where('expires_at', '>', now())->sum('crypto_amount');
        $activeBlock = (string) BlockTradeReservation::query()
            ->where('ad_id', $ad->id)->where('status', 'ACTIVE')->where('expires_at', '>', now())->sum('crypto_amount');
        $free = FinancialDecimal::sub((string) $ad->available_amount, FinancialDecimal::add($activeExpress, $activeBlock));
        if (FinancialDecimal::compare($amounts['crypto_amount'], $free) > 0) {
            throw new BlockTradeException('INSUFFICIENT_LIQUIDITY', 'Advertisement no longer has sufficient liquidity.', 409);
        }
    }

    private function ownedRfq(User $user, string $rfqUuid): BlockTradeRfq
    {
        $rfq = BlockTradeRfq::query()->where('rfq_uuid', $rfqUuid)->first();
        if (! $rfq) {
            throw new BlockTradeException('RFQ_NOT_FOUND', 'RFQ was not found.', 404);
        }
        if ($rfq->customer_user_id !== $user->id) {
            throw new BlockTradeException('RFQ_ACCESS_DENIED', 'RFQ does not belong to this account.', 403);
        }

        return $rfq;
    }

    private function releaseRfqReservations(BlockTradeRfq $rfq, string $reason): void
    {
        foreach (BlockTradeQuote::query()->where('rfq_id', $rfq->id)->whereIn('status', ['ACTIVE'])->get() as $quote) {
            $quote->status = $reason === 'CANCELLED' ? 'CANCELLED' : 'EXPIRED';
            $quote->save();
            $this->releaseQuoteReservation($quote, $reason);
        }
    }

    private function releaseCompetingReservations(BlockTradeQuote $accepted): void
    {
        foreach (BlockTradeQuote::query()->where('rfq_id', $accepted->rfq_id)->where('id', '!=', $accepted->id)->where('status', 'ACTIVE')->get() as $quote) {
            $quote->status = 'SUPERSEDED';
            $quote->save();
            $this->releaseQuoteReservation($quote, 'SUPERSEDED');
        }
    }

    private function releaseQuoteReservation(BlockTradeQuote $quote, string $reason): void
    {
        $capacity = BlockTradeReservation::query()->where('quote_id', $quote->id)->lockForUpdate()->first();
        if (! $capacity || in_array($capacity->status, ['CONVERTED', 'RELEASED'], true)) {
            return;
        }
        $capacity->status = 'RELEASED';
        $capacity->released_at = now();
        $capacity->metadata = array_merge((array) $capacity->metadata, ['release_reason' => $reason]);
        $capacity->save();
        $this->reservations->release((string) $capacity->financial_reservation_id, null, ['release_reason' => $reason]);
    }

    private function runIdempotent(User $user, string $key, string $operation, string $requestHash, callable $callback): array
    {
        $existing = DB::table('block_trade_idempotency_keys')
            ->where('user_id', $user->id)
            ->where('idempotency_key', $key)
            ->lockForUpdate()
            ->first();
        if ($existing) {
            if ($existing->operation !== $operation || $existing->request_hash !== $requestHash) {
                throw new BlockTradeException('IDEMPOTENCY_CONFLICT', 'Idempotency key is already used for a different operation or payload.', 409);
            }
            if ($existing->status === 'COMPLETED' && $existing->response_snapshot) {
                return (array) json_decode((string) $existing->response_snapshot, true);
            }
        }

        $id = $existing ? (int) $existing->id : null;
        if (! $id) {
            $id = DB::table('block_trade_idempotency_keys')->insertGetId([
                'user_id' => $user->id,
                'idempotency_key' => $key,
                'operation' => $operation,
                'request_hash' => $requestHash,
                'status' => 'PROCESSING',
                'response_snapshot' => null,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        } else {
            DB::table('block_trade_idempotency_keys')->where('id', $id)->update(['status' => 'PROCESSING', 'updated_at' => now()]);
        }

        $result = $callback();
        DB::table('block_trade_idempotency_keys')->where('id', $id)->update([
            'status' => 'COMPLETED',
            'response_snapshot' => json_encode($result, JSON_THROW_ON_ERROR),
            'updated_at' => now(),
        ]);

        return $result;
    }

    private function requestHash(array $payload): string
    {
        ksort($payload);

        return hash('sha256', json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
    }

    private function recordAudit(?int $actorUserId, ?int $rfqId, ?int $quoteId, ?int $tradeId, string $eventType, array $payload): void
    {
        DB::table('block_trade_audit_events')->insert([
            'event_uuid' => (string) Str::uuid(),
            'actor_user_id' => $actorUserId,
            'rfq_id' => $rfqId,
            'quote_id' => $quoteId,
            'trade_id' => $tradeId,
            'event_type' => $eventType,
            'payload' => json_encode($payload, JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function serializeAd(P2PAd $ad, ?array $availableMethods = null): array
    {
        $availableMethods ??= $this->activePaymentMethods(null, (string) $ad->fiat_currency);

        return [
            'id' => $ad->id,
            'ad_uuid' => $ad->ad_uuid,
            'merchant_id' => $ad->user_id,
            'direction' => strtoupper($ad->type),
            'asset' => $ad->asset,
            'fiat_currency' => $ad->fiat_currency,
            'price' => (string) $ad->price,
            'available_quantity' => (string) $ad->available_amount,
            'minimum_fiat_amount' => (string) $ad->min_limit,
            'maximum_fiat_amount' => (string) $ad->max_limit,
            'payment_methods' => array_values(array_filter(
                (array) $ad->payment_methods,
                static fn ($method): bool => in_array(
                    strtolower((string) $method),
                    array_map('strtolower', $availableMethods),
                    true
                )
            )),
            'settlement_duration_minutes' => $ad->payment_time_limit_minutes,
            'status' => $ad->status,
        ];
    }

    private function serializeRfq(BlockTradeRfq $rfq): array
    {
        return [
            'rfq_uuid' => $rfq->rfq_uuid,
            'direction' => $rfq->direction,
            'asset' => $rfq->asset,
            'fiat_currency' => $rfq->fiat_currency,
            'amount_type' => $rfq->amount_type,
            'requested_amount' => (string) $rfq->requested_amount,
            'payment_method' => $rfq->payment_method,
            'settlement_preference' => $rfq->settlement_preference,
            'status' => $rfq->status,
            'accepted_quote_uuid' => $rfq->accepted_quote_uuid,
            'expires_at' => $rfq->expires_at?->toISOString(),
            'quotes' => $rfq->relationLoaded('quotes')
                ? $rfq->quotes->map(fn (BlockTradeQuote $quote): array => $this->serializeQuote($quote))->values()->all()
                : null,
        ];
    }

    private function serializeQuote(BlockTradeQuote $quote): array
    {
        return [
            'quote_uuid' => $quote->quote_uuid,
            'rfq_uuid' => $quote->rfq?->rfq_uuid,
            'provider_user_id' => $quote->provider_user_id,
            'quote_version' => $quote->quote_version,
            'asset' => $quote->asset,
            'fiat_currency' => $quote->fiat_currency,
            'crypto_amount' => (string) $quote->crypto_amount,
            'fiat_amount' => (string) $quote->fiat_amount,
            'price' => (string) $quote->price,
            'effective_rate' => (string) $quote->effective_rate,
            'platform_fee' => (string) $quote->platform_fee,
            'net_crypto_amount' => (string) $quote->net_crypto_amount,
            'total_payable_fiat' => (string) $quote->total_payable_fiat,
            'payment_method' => $quote->payment_method,
            'pricing_version' => $quote->pricing_version,
            'fee_snapshot' => $quote->fee_snapshot,
            'status' => $quote->status,
            'expires_at' => $quote->expires_at?->toISOString(),
        ];
    }
}
