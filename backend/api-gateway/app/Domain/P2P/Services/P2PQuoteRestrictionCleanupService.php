<?php

declare(strict_types=1);

namespace App\Domain\P2P\Services;

use App\Models\BlockTradeQuote;
use App\Models\P2PExpressQuote;
use App\Models\Reservation;
use App\Services\ReservationService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final class P2PQuoteRestrictionCleanupService
{
    public function __construct(private readonly ReservationService $reservations) {}

    public function invalidateUnacceptedQuotes(int $firstUserId, int $secondUserId, int $actorUserId): void
    {
        $this->invalidateExpressQuotes($firstUserId, $secondUserId);
        $this->invalidateBlockTradeQuotes($firstUserId, $secondUserId, $actorUserId);
        $this->revokeRfqInvitations($firstUserId, $secondUserId);
    }

    private function invalidateExpressQuotes(int $firstUserId, int $secondUserId): void
    {
        $quotes = P2PExpressQuote::query()
            ->where('status', 'ACTIVE')
            ->where(function ($query) use ($firstUserId, $secondUserId): void {
                $query->where(function ($pair) use ($firstUserId, $secondUserId): void {
                    $pair->where('user_id', $firstUserId)->where('merchant_user_id', $secondUserId);
                })->orWhere(function ($pair) use ($firstUserId, $secondUserId): void {
                    $pair->where('user_id', $secondUserId)->where('merchant_user_id', $firstUserId);
                });
            })
            ->orderBy('id')
            ->lockForUpdate()
            ->get();

        foreach ($quotes as $quote) {
            $reservation = Reservation::query()
                ->where('reservation_id', $quote->reservation_id)
                ->lockForUpdate()
                ->first();
            if ($reservation && in_array($reservation->status, [
                Reservation::STATUS_ACTIVE,
                Reservation::STATUS_PARTIALLY_CONSUMED,
            ], true)) {
                $this->reservations->release((string) $reservation->reservation_id, null, [
                    'reason' => 'counterparty_blocked',
                    'quote_uuid' => $quote->quote_uuid,
                ]);
            }

            DB::table('p2p_express_liquidity_reservations')
                ->where('quote_id', $quote->id)
                ->where('status', 'ACTIVE')
                ->update([
                    'status' => 'REJECTED',
                    'released_at' => now(),
                    'updated_at' => now(),
                ]);
            $quote->status = 'REJECTED';
            $quote->save();

            DB::table('p2p_express_execution_events')->insert([
                'event_uuid' => (string) Str::uuid(),
                'user_id' => $quote->user_id,
                'quote_id' => $quote->id,
                'trade_id' => null,
                'event_type' => 'QUOTE_INVALIDATED_BLOCK',
                'delivery_status' => 'PENDING',
                'payload' => json_encode(['quote_uuid' => $quote->quote_uuid], JSON_THROW_ON_ERROR),
                'occurred_at' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    private function invalidateBlockTradeQuotes(int $firstUserId, int $secondUserId, int $actorUserId): void
    {
        $quoteIds = DB::table('block_trade_quotes as quote')
            ->join('block_trade_rfqs as rfq', 'rfq.id', '=', 'quote.rfq_id')
            ->where('quote.status', 'ACTIVE')
            ->where(function ($pair) use ($firstUserId, $secondUserId): void {
                $pair->where(function ($direct) use ($firstUserId, $secondUserId): void {
                    $direct->where('rfq.customer_user_id', $firstUserId)
                        ->where('quote.provider_user_id', $secondUserId);
                })->orWhere(function ($reverse) use ($firstUserId, $secondUserId): void {
                    $reverse->where('rfq.customer_user_id', $secondUserId)
                        ->where('quote.provider_user_id', $firstUserId);
                });
            })
            ->orderBy('quote.id')
            ->pluck('quote.id');

        foreach ($quoteIds as $quoteId) {
            $quote = BlockTradeQuote::query()->whereKey($quoteId)->lockForUpdate()->first();
            if (! $quote || $quote->status !== 'ACTIVE') {
                continue;
            }

            $capacity = DB::table('block_trade_reservations')
                ->where('quote_id', $quote->id)
                ->lockForUpdate()
                ->first();
            if ($capacity && ! in_array($capacity->status, ['CONVERTED', 'RELEASED'], true)) {
                DB::table('block_trade_reservations')->where('id', $capacity->id)->update([
                    'status' => 'RELEASED',
                    'released_at' => now(),
                    'metadata' => json_encode(array_merge(
                        $this->decodeArray($capacity->metadata),
                        ['release_reason' => 'COUNTERPARTY_BLOCKED'],
                    ), JSON_THROW_ON_ERROR),
                    'updated_at' => now(),
                ]);
                $financialReservation = Reservation::query()
                    ->where('reservation_id', $capacity->financial_reservation_id)
                    ->lockForUpdate()
                    ->first();
                if ($financialReservation && in_array($financialReservation->status, [
                    Reservation::STATUS_ACTIVE,
                    Reservation::STATUS_PARTIALLY_CONSUMED,
                ], true)) {
                    $this->reservations->release((string) $financialReservation->reservation_id, null, [
                        'release_reason' => 'COUNTERPARTY_BLOCKED',
                    ]);
                }
            }

            $quote->status = 'REJECTED';
            $quote->rejected_at = now();
            $quote->save();

            DB::table('block_trade_audit_events')->insert([
                'event_uuid' => (string) Str::uuid(),
                'actor_user_id' => $actorUserId,
                'rfq_id' => $quote->rfq_id,
                'quote_id' => $quote->id,
                'trade_id' => null,
                'event_type' => 'QUOTE_INVALIDATED_BLOCK',
                'payload' => json_encode(['quote_uuid' => $quote->quote_uuid], JSON_THROW_ON_ERROR),
                'occurred_at' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    private function revokeRfqInvitations(int $firstUserId, int $secondUserId): void
    {
        $recipientIds = DB::table('block_trade_rfq_recipients as recipient')
            ->join('block_trade_rfqs as rfq', 'rfq.id', '=', 'recipient.rfq_id')
            ->whereIn('recipient.status', ['INVITED', 'QUOTED'])
            ->where(function ($pair) use ($firstUserId, $secondUserId): void {
                $pair->where(function ($direct) use ($firstUserId, $secondUserId): void {
                    $direct->where('rfq.customer_user_id', $firstUserId)
                        ->where('recipient.provider_user_id', $secondUserId);
                })->orWhere(function ($reverse) use ($firstUserId, $secondUserId): void {
                    $reverse->where('rfq.customer_user_id', $secondUserId)
                        ->where('recipient.provider_user_id', $firstUserId);
                });
            })
            ->pluck('recipient.id');

        if ($recipientIds->isNotEmpty()) {
            DB::table('block_trade_rfq_recipients')
                ->whereIn('id', $recipientIds)
                ->update(['status' => 'REVOKED', 'updated_at' => now()]);
        }
    }

    private function decodeArray(mixed $value): array
    {
        if (is_array($value)) {
            return $value;
        }
        if (! is_string($value) || $value === '') {
            return [];
        }

        $decoded = json_decode($value, true);

        return is_array($decoded) ? $decoded : [];
    }
}
