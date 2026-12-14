<?php

declare(strict_types=1);

namespace App\Domain\P2P\Express;

use App\Models\P2PAd;
use App\Models\P2PDispute;
use App\Models\P2PTrade;
use App\Models\User;
use App\Services\FinancialDecimal;
use App\Services\PaymentMethodRegistryService;
use Illuminate\Support\Facades\DB;

final class P2PExpressMatchingService
{
    public function __construct(
        private readonly P2PExpressScorer $scorer,
        private readonly PaymentMethodRegistryService $paymentMethodRegistry,
    ) {}

    public function createDecision(User $user, array $request): int
    {
        return (int) DB::table('p2p_express_matching_decisions')->insertGetId([
            'decision_uuid' => $request['decision_uuid'],
            'user_id' => $user->id,
            'direction' => $request['direction'],
            'asset' => $request['asset'],
            'fiat_currency' => $request['fiat_currency'],
            'amount_type' => $request['amount_type'],
            'requested_amount' => FinancialDecimal::normalize($request['amount']),
            'policy' => $request['policy'],
            'score_version' => P2PExpressScorer::VERSION,
            'weights' => json_encode($this->weightsForPolicy($request['policy']), JSON_THROW_ON_ERROR),
            'outcome' => 'EVALUATING',
            'candidate_count' => 0,
            'metadata' => json_encode(['payment_method' => $request['payment_method']], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function rank(User $customer, array $request, int $decisionId): array
    {
        $merchantAdType = $request['direction'] === 'BUY' ? 'sell' : 'buy';
        $country = $customer->verified_country ?: $customer->residence_country;
        if (($country === null || trim((string) $country) === '') && isset($request['fiat_currency'])) {
            $country = $this->paymentMethodRegistry->countryForCurrency((string) $request['fiat_currency']);
        }
        $approvedMethods = array_map('strtolower', $this->paymentMethodRegistry->activeMethodTypesForModes(
            ['p2p', 'express'],
            (string) $request['fiat_currency'],
            $country ? strtoupper((string) $country) : null
        ));
        $configuredMethods = array_map(
            static fn ($method): string => strtolower(trim((string) $method)),
            (array) config('p2p_express.approved_payment_methods', [])
        );
        $approvedMethods = array_values(array_intersect($approvedMethods, $configuredMethods));
        if (! in_array(strtolower($request['payment_method']), $approvedMethods, true)) {
            return ['candidates' => [], 'failure_code' => 'PAYMENT_METHOD_UNAVAILABLE'];
        }

        $ads = P2PAd::query()
            ->with('user')
            ->where('status', 'active')
            ->where('express_enabled', true)
            ->where('type', $merchantAdType)
            ->where('asset', $request['asset'])
            ->where('fiat_currency', $request['fiat_currency'])
            ->whereJsonContains('payment_methods', $request['payment_method'])
            ->whereExists(function ($query): void {
                $query->selectRaw('1')
                    ->from('p2p_merchant_profiles as express_profiles')
                    ->whereColumn('express_profiles.user_id', 'p2p_ads.user_id')
                    ->whereIn('express_profiles.state', ['approved', 'active'])
                    ->whereNull('express_profiles.restricted_at');
            })
            ->whereExists(function ($query): void {
                $query->selectRaw('1')
                    ->from('p2p_express_merchant_settings as express_settings')
                    ->whereColumn('express_settings.user_id', 'p2p_ads.user_id')
                    ->where('express_settings.is_enabled', true);
            })
            ->orderBy('id')
            ->limit((int) config('p2p_express.max_candidates', 100))
            ->get();

        $evaluated = [];
        $failureCodes = [];
        foreach ($ads as $ad) {
            $candidate = $this->evaluateCandidate($customer, $ad, $request);
            $evaluated[] = $candidate;
            if (! $candidate['eligible']) {
                $failureCodes[] = $candidate['reason_code'];
            }
        }

        $eligible = collect($evaluated)->where('eligible', true)->values();
        if ($eligible->isEmpty()) {
            $this->storeCandidates($decisionId, $evaluated);

            return [
                'candidates' => [],
                'failure_code' => in_array('INSUFFICIENT_LIQUIDITY', $failureCodes, true)
                    ? 'INSUFFICIENT_LIQUIDITY'
                    : (in_array('PAYMENT_METHOD_UNAVAILABLE', $failureCodes, true)
                        ? 'PAYMENT_METHOD_UNAVAILABLE'
                        : 'NO_MATCHING_MERCHANT'),
            ];
        }

        $prices = $eligible->pluck('price');
        $minimumPrice = $prices->reduce(static fn (?string $current, string $price): string => $current === null
            || FinancialDecimal::compare($price, $current) < 0 ? $price : $current);
        $maximumPrice = $prices->reduce(static fn (?string $current, string $price): string => $current === null
            || FinancialDecimal::compare($price, $current) > 0 ? $price : $current);

        $eligible = $eligible->map(function (array $candidate) use ($minimumPrice, $maximumPrice, $request): array {
            $candidate['score'] = $this->scorer->score(
                $this->scoreFactors($candidate, $minimumPrice, $maximumPrice, $request['direction']),
                $this->weightsForPolicy($request['policy'])
            );

            return $candidate;
        })->sort(function (array $left, array $right) use ($request): int {
            $scoreOrder = $right['score']['score'] <=> $left['score']['score'];
            if ($scoreOrder !== 0) {
                return $scoreOrder;
            }

            $priceOrder = FinancialDecimal::compare($left['price'], $right['price']);
            if ($priceOrder !== 0) {
                return $request['direction'] === 'BUY' ? $priceOrder : -$priceOrder;
            }

            return [$left['recent_assignments'], $left['merchant_user_id'], $left['ad']->id]
                <=> [$right['recent_assignments'], $right['merchant_user_id'], $right['ad']->id];
        })->values();

        $rankedByAd = [];
        foreach ($eligible as $index => $candidate) {
            $candidate['rank'] = $index + 1;
            $rankedByAd[(int) $candidate['ad']->id] = $candidate;
        }

        $evaluated = array_map(
            static fn (array $candidate): array => $rankedByAd[(int) $candidate['ad']->id] ?? $candidate,
            $evaluated
        );
        $this->storeCandidates($decisionId, $evaluated);

        return ['candidates' => $eligible->all(), 'failure_code' => null];
    }

    public function setDecisionOutcome(
        int $decisionId,
        string $outcome,
        int $candidateCount,
        ?P2PAd $selectedAd = null,
    ): void {
        DB::table('p2p_express_matching_decisions')->where('id', $decisionId)->update([
            'outcome' => $outcome,
            'candidate_count' => $candidateCount,
            'selected_ad_id' => $selectedAd?->id,
            'selected_merchant_user_id' => $selectedAd?->user_id,
            'updated_at' => now(),
        ]);
    }

    public function requestAmounts(P2PAd $ad, array $request): array
    {
        $assetPrecision = (int) config(
            'p2p_express.asset_precision.'.$request['asset'],
            config('p2p_express.asset_precision.default', 8)
        );
        $fiatPrecision = (int) config(
            'p2p_express.fiat_precision.'.$request['fiat_currency'],
            config('p2p_express.fiat_precision.default', 2)
        );
        $requested = P2PExpressMoney::requirePositive((string) $request['amount']);

        if ($request['amount_type'] === 'FIAT') {
            $fiatAmount = P2PExpressMoney::roundHalfUp($requested, $fiatPrecision);
            $cryptoAmount = P2PExpressMoney::roundHalfUp(
                FinancialDecimal::div($fiatAmount, (string) $ad->price, min(18, $assetPrecision + 8)),
                $assetPrecision
            );
        } else {
            $cryptoAmount = P2PExpressMoney::roundHalfUp($requested, $assetPrecision);
            $fiatAmount = P2PExpressMoney::roundHalfUp(
                FinancialDecimal::mul($cryptoAmount, (string) $ad->price),
                $fiatPrecision
            );
        }

        if (FinancialDecimal::compare($cryptoAmount, '0') <= 0
            || FinancialDecimal::compare($fiatAmount, '0') <= 0) {
            throw new P2PExpressException('AMOUNT_PRECISION_UNSUPPORTED', 'The requested amount is below the supported transaction precision.');
        }

        return [
            'requested_amount' => FinancialDecimal::normalize($requested),
            'crypto_amount' => FinancialDecimal::normalize($cryptoAmount),
            'fiat_amount' => FinancialDecimal::normalize($fiatAmount),
            'asset_precision' => $assetPrecision,
            'fiat_precision' => $fiatPrecision,
        ];
    }

    private function evaluateCandidate(User $customer, P2PAd $ad, array $request): array
    {
        $merchant = $ad->user;
        $setting = DB::table('p2p_express_merchant_settings')
            ->where('user_id', $ad->user_id)
            ->first();
        $profile = DB::table('p2p_merchant_profiles')
            ->where('user_id', $ad->user_id)
            ->first();

        $base = [
            'ad' => $ad,
            'merchant_user_id' => (int) $ad->user_id,
            'price' => (string) $ad->price,
            'eligible' => false,
            'reason_code' => null,
            'score' => null,
            'rank' => null,
            'recent_assignments' => 0,
        ];

        if (! $merchant
            || (int) $merchant->id === (int) $customer->id
            || ! in_array(strtoupper((string) $merchant->account_status), ['ACTIVE', 'FULLY_ACTIVE'], true)
            || ! $merchant->email_verified_at
            || ! $merchant->kyc_verified_at
            || ! $profile
            || ! in_array(strtolower((string) $profile->state), ['approved', 'active'], true)
            || $profile->restricted_at
            || ! $setting
            || ! $setting->is_enabled) {
            return array_merge($base, ['reason_code' => 'MERCHANT_INELIGIBLE']);
        }

        $assets = $this->decodeArray($setting->supported_assets);
        $fiatCurrencies = $this->decodeArray($setting->supported_fiat_currencies);
        $paymentMethods = $this->decodeArray($setting->supported_payment_methods);
        $regions = $this->decodeArray($setting->supported_regions);
        $customerRegion = strtoupper((string) ($customer->verified_country ?: $customer->residence_country ?: ''));

        if (! in_array($request['asset'], array_map('strtoupper', $assets), true)
            || ! in_array($request['fiat_currency'], array_map('strtoupper', $fiatCurrencies), true)
            || ! in_array(strtolower($request['payment_method']), array_map('strtolower', $paymentMethods), true)
            || ($regions !== [] && ! in_array($customerRegion, array_map('strtoupper', $regions), true))
            || ($ad->region && $customerRegion !== '' && strtoupper((string) $ad->region) !== $customerRegion)) {
            return array_merge($base, ['reason_code' => 'PAYMENT_METHOD_UNAVAILABLE']);
        }

        $amounts = $this->requestAmounts($ad, $request);
        if (FinancialDecimal::compare($amounts['fiat_amount'], (string) $ad->min_limit) < 0
            || FinancialDecimal::compare($amounts['fiat_amount'], (string) $ad->max_limit) > 0
            || ($setting->min_order_amount !== null
                && FinancialDecimal::compare($amounts['fiat_amount'], (string) $setting->min_order_amount) < 0)
            || ($setting->max_order_amount !== null
                && FinancialDecimal::compare($amounts['fiat_amount'], (string) $setting->max_order_amount) > 0)) {
            return array_merge($base, ['reason_code' => 'AMOUNT_OUT_OF_RANGE']);
        }

        $reserved = (string) DB::table('p2p_express_liquidity_reservations')
            ->where('ad_id', $ad->id)
            ->where('status', 'ACTIVE')
            ->where('expires_at', '>', now())
            ->sum('crypto_amount');
        $remaining = FinancialDecimal::sub((string) $ad->available_amount, $reserved);
        if (FinancialDecimal::compare($amounts['crypto_amount'], $remaining) > 0) {
            return array_merge($base, ['reason_code' => 'INSUFFICIENT_LIQUIDITY']);
        }

        $maxConcurrent = min(
            (int) $setting->max_concurrent_orders,
            (int) config('p2p_express.max_concurrent_orders_per_merchant', 3)
        );
        $activeOrders = P2PTrade::query()
            ->whereIn('status', ['pending', 'payment_sent', 'disputed'])
            ->where(function ($query) use ($merchant): void {
                $query->where('buyer_id', $merchant->id)->orWhere('seller_id', $merchant->id);
            })
            ->count();
        if ($activeOrders >= $maxConcurrent) {
            return array_merge($base, ['reason_code' => 'MERCHANT_AT_CAPACITY']);
        }
        $activeQuotes = (int) DB::table('p2p_express_quotes')
            ->where('merchant_user_id', $merchant->id)
            ->where('status', 'ACTIVE')
            ->where('expires_at', '>', now())
            ->count();
        if ($activeOrders + $activeQuotes >= $maxConcurrent) {
            return array_merge($base, ['reason_code' => 'MERCHANT_AT_CAPACITY']);
        }

        $terminalTrades = P2PTrade::query()
            ->where(function ($query) use ($merchant): void {
                $query->where('buyer_id', $merchant->id)->orWhere('seller_id', $merchant->id);
            })
            ->whereIn('status', ['released', 'cancelled', 'expired'])
            ->where('created_at', '>=', now()->subDays(90))
            ->get(['status', 'created_at', 'released_at']);
        $completed = $terminalTrades->where('status', 'released')->count();
        $denominator = $terminalTrades->count();
        $disputes = P2PDispute::query()
            ->whereHas('trade', function ($query) use ($merchant): void {
                $query->where('buyer_id', $merchant->id)->orWhere('seller_id', $merchant->id);
            })
            ->where('created_at', '>=', now()->subDays(90))
            ->count();
        $recentAssignments = (int) DB::table('p2p_express_quotes')
            ->where('merchant_user_id', $merchant->id)
            ->where('status', 'ACCEPTED')
            ->where('created_at', '>=', now()->subDay())
            ->count();

        $settlementTimes = $terminalTrades
            ->where('status', 'released')
            ->filter(fn (P2PTrade $trade): bool => $trade->created_at !== null && $trade->released_at !== null)
            ->map(fn (P2PTrade $trade): int => max(0, $trade->created_at->diffInSeconds($trade->released_at)))
            ->sort()
            ->values()
            ->all();
        $medianSettlementSeconds = $this->median($settlementTimes);

        $paymentMethodId = $this->eligiblePaymentMethodId($customer, $ad, $request);
        if ($paymentMethodId === null) {
            return array_merge($base, ['reason_code' => 'PAYMENT_METHOD_UNAVAILABLE']);
        }

        return array_merge($base, [
            'eligible' => true,
            'reason_code' => null,
            'amounts' => $amounts,
            'remaining_liquidity' => $remaining,
            'max_concurrent_orders' => $maxConcurrent,
            'active_orders' => $activeOrders,
            'completed_orders_90d' => $completed,
            'terminal_orders_90d' => $denominator,
            'disputes_90d' => $disputes,
            'median_settlement_seconds' => $medianSettlementSeconds,
            'recent_assignments' => $recentAssignments,
            'reputation_score' => (string) $profile->reputation_score,
            'dispute_rate' => (string) $profile->dispute_rate,
            'merchant_display_name' => (string) $profile->display_name,
            'payment_method_id' => $paymentMethodId,
        ]);
    }

    private function scoreFactors(array $candidate, string $minimumPrice, string $maximumPrice, string $direction): array
    {
        if (FinancialDecimal::compare($minimumPrice, $maximumPrice) === 0) {
            $priceScore = 100.0;
        } else {
            $range = FinancialDecimal::sub($maximumPrice, $minimumPrice);
            $favorableDifference = $direction === 'BUY'
                ? FinancialDecimal::sub($maximumPrice, $candidate['price'])
                : FinancialDecimal::sub($candidate['price'], $minimumPrice);
            $priceScore = max(0.0, min(100.0, (float) FinancialDecimal::mul(
                FinancialDecimal::div($favorableDifference, $range, 8),
                '100',
                4
            )));
        }

        $prior = (int) config('p2p_express.merchant_prior_orders', 20);
        $completion = $candidate['terminal_orders_90d'] + $prior > 0
            ? (($candidate['completed_orders_90d'] + ($prior * 0.8))
                / ($candidate['terminal_orders_90d'] + $prior)) * 100
            : 80.0;
        $disputeRate = $candidate['terminal_orders_90d'] > 0
            ? ($candidate['disputes_90d'] / $candidate['terminal_orders_90d']) * 100
            : (float) $candidate['dispute_rate'];
        $speed = $candidate['median_settlement_seconds'] === null
            ? 50.0
            : max(0.0, 100.0 - min(100.0, ((float) $candidate['median_settlement_seconds'] / 1800) * 100));
        $liquidityRatio = (float) FinancialDecimal::div(
            $candidate['remaining_liquidity'],
            $candidate['amounts']['crypto_amount'],
            8
        );
        $availability = $candidate['max_concurrent_orders'] > 0
            ? (($candidate['max_concurrent_orders'] - $candidate['active_orders']) / $candidate['max_concurrent_orders']) * 100
            : 0;

        return [
            'price' => $priceScore,
            'completion' => max(0.0, min(100.0, $completion)),
            'settlement_speed' => $speed,
            'liquidity' => min(100.0, max(0.0, $liquidityRatio * 100)),
            'dispute' => max(0.0, min(100.0, 100.0 - $disputeRate)),
            'merchant_availability' => max(0.0, min(100.0, $availability)),
        ];
    }

    private function eligiblePaymentMethodId(User $customer, P2PAd $ad, array $request): ?int
    {
        $sellerId = $request['direction'] === 'BUY' ? (int) $ad->user_id : (int) $customer->id;
        $requestedId = $request['direction'] === 'SELL'
            ? (int) ($request['seller_payment_method_id'] ?? 0)
            : 0;
        $method = DB::table('p2p_payment_methods')
            ->where('user_id', $sellerId)
            ->where('method_type', $request['payment_method'])
            ->where('fiat_currency', $request['fiat_currency'])
            ->where('is_enabled', true)
            ->when($requestedId > 0, fn ($query) => $query->where('id', $requestedId))
            ->orderByDesc('is_default')
            ->orderByDesc('id')
            ->first(['id']);

        return $method ? (int) $method->id : null;
    }

    private function storeCandidates(int $decisionId, array $candidates): void
    {
        $eligible = collect($candidates)->filter(fn (array $candidate): bool => ($candidate['eligible'] ?? false) === true)
            ->keyBy(fn (array $candidate): int => (int) $candidate['ad']->id);
        foreach ($candidates as $candidate) {
            $ad = $candidate['ad'] ?? null;
            if (! $ad instanceof P2PAd) {
                continue;
            }
            $ranked = $eligible->get((int) $ad->id);
            DB::table('p2p_express_matching_candidates')->insert([
                'matching_decision_id' => $decisionId,
                'ad_id' => $ad->id,
                'merchant_user_id' => $ad->user_id,
                'eligible' => (bool) ($candidate['eligible'] ?? false),
                'reason_code' => $candidate['reason_code'] ?? null,
                'rank' => $ranked['rank'] ?? null,
                'score' => $candidate['score']['score'] ?? null,
                'score_breakdown' => isset($candidate['score'])
                    ? json_encode($candidate['score'], JSON_THROW_ON_ERROR)
                    : null,
                'snapshot' => json_encode([
                    'asset' => $ad->asset,
                    'fiat_currency' => $ad->fiat_currency,
                    'price' => (string) $ad->price,
                    'available_amount' => (string) $ad->available_amount,
                    'payment_methods' => $ad->payment_methods ?? [],
                    'merchant_display_name' => $candidate['merchant_display_name'] ?? null,
                    'amounts' => $candidate['amounts'] ?? null,
                ], JSON_THROW_ON_ERROR),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    private function decodeArray(mixed $value): array
    {
        if (is_array($value)) {
            return $value;
        }
        if (! is_string($value) || trim($value) === '') {
            return [];
        }
        $decoded = json_decode($value, true);

        return is_array($decoded) ? $decoded : [];
    }

    private function median(array $values): ?int
    {
        if ($values === []) {
            return null;
        }

        sort($values, SORT_NUMERIC);
        $middle = intdiv(count($values), 2);

        return count($values) % 2 === 1
            ? $values[$middle]
            : (int) round(($values[$middle - 1] + $values[$middle]) / 2);
    }

    private function weightsForPolicy(string $policy): array
    {
        return match (strtoupper($policy)) {
            'BEST_PRICE' => [
                'price' => 60,
                'completion' => 15,
                'settlement_speed' => 10,
                'liquidity' => 5,
                'dispute' => 5,
                'merchant_availability' => 5,
            ],
            'FASTEST' => [
                'price' => 15,
                'completion' => 20,
                'settlement_speed' => 40,
                'liquidity' => 5,
                'dispute' => 10,
                'merchant_availability' => 10,
            ],
            'MOST_RELIABLE' => [
                'price' => 15,
                'completion' => 35,
                'settlement_speed' => 10,
                'liquidity' => 5,
                'dispute' => 25,
                'merchant_availability' => 10,
            ],
            default => (array) config('p2p_express.scoring_weights'),
        };
    }
}
