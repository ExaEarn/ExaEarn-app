<?php

declare(strict_types=1);

namespace App\Domain\P2P\Express;

use App\Domain\P2P\Services\P2PFeeService;
use App\Domain\P2P\Services\P2PRiskEngine;
use App\Models\Account;
use App\Models\P2PAd;
use App\Models\P2PExpressLiquidityReservation;
use App\Models\P2PExpressMerchantSetting;
use App\Models\P2PExpressQuote;
use App\Models\P2PPaymentMethod;
use App\Models\P2PTrade;
use App\Models\Reservation;
use App\Models\User;
use App\Services\BalanceProjectionService;
use App\Services\CompliancePolicyService;
use App\Services\FinancialDecimal;
use App\Services\P2PService;
use App\Services\PaymentMethodRegistryService;
use App\Services\ReservationService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;

final class P2PExpressQuoteService
{
    public function __construct(
        private readonly P2PExpressMatchingService $matching,
        private readonly P2PFeeService $fees,
        private readonly P2PRiskEngine $risk,
        private readonly ReservationService $reservations,
        private readonly CompliancePolicyService $compliance,
        private readonly P2PService $p2p,
        private readonly P2PExpressFeatureGate $featureGate,
        private readonly BalanceProjectionService $balances,
        private readonly PaymentMethodRegistryService $paymentMethodRegistry,
    ) {}

    public function configuration(): array
    {
        $approvedMethods = $this->activePaymentMethods('express');

        return [
            'available' => $this->featureGatesPass() && ! $this->isGloballyPaused() && $approvedMethods !== [],
            'paused' => $this->isGloballyPaused(),
            'quote_ttl_seconds' => (int) config('p2p_express.quote_ttl_seconds', 30),
            'max_active_quotes_per_user' => (int) config('p2p_express.max_active_quotes_per_user', 3),
            'supported_assets' => array_values((array) config('p2p.supported_assets', [])),
            'supported_fiat_currencies' => array_values((array) config('p2p.supported_fiat', [])),
            'approved_payment_methods' => $approvedMethods,
            'execution_mode' => 'EXISTING_P2P_ESCROW',
            'payment_confirmation' => 'EXISTING_COUNTERPARTY_CONFIRMATION',
            'pricing_basis' => 'FIXED_MERCHANT_ADVERTISEMENT',
            'external_payment_fees_included' => false,
        ];
    }

    public function paymentMethods(User $user): array
    {
        $methods = $this->activePaymentMethods('express');

        $receivingMethods = DB::table('p2p_payment_methods')
            ->where('user_id', $user->id)
            ->where('is_enabled', true)
            ->whereIn('method_type', $methods)
            ->orderByDesc('is_default')
            ->orderBy('id')
            ->get(['id', 'method_type', 'fiat_currency', 'display_name', 'is_default'])
            ->map(static fn ($method): array => [
                'id' => (int) $method->id,
                'method_type' => (string) $method->method_type,
                'fiat_currency' => (string) $method->fiat_currency,
                'display_name' => (string) $method->display_name,
                'is_default' => (bool) $method->is_default,
            ])
            ->values()
            ->all();

        return [
            'approved_payment_methods' => $methods,
            'my_receiving_methods' => $receivingMethods,
        ];
    }

    public function indicativeRates(): array
    {
        $approvedMethods = array_map('strtolower', $this->activePaymentMethods('express'));
        if ($approvedMethods === []) {
            return ['as_of' => now()->toISOString(), 'executable' => false, 'rates' => []];
        }

        $ads = P2PAd::query()
            ->where('status', 'active')
            ->where('express_enabled', true)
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
            ->orderBy('asset')
            ->orderBy('fiat_currency')
            ->orderBy('type')
            ->limit((int) config('p2p_express.max_candidates', 100))
            ->get(['asset', 'fiat_currency', 'type', 'price', 'updated_at', 'payment_methods']);

        $rates = $ads
            ->filter(fn (P2PAd $ad): bool => array_intersect(
                array_map('strtolower', (array) $ad->payment_methods),
                $approvedMethods
            ) !== [])
            ->groupBy(fn (P2PAd $ad): string => $ad->asset.'|'.$ad->fiat_currency.'|'.$ad->type)
            ->map(function ($group): array {
                /** @var P2PAd $first */
                $first = $group->first();
                $prices = $group->pluck('price')->map(static fn ($price): string => (string) $price);
                $price = $first->type === 'sell'
                    ? $prices->reduce(static fn (?string $current, string $next): string => $current === null
                        || FinancialDecimal::compare($next, $current) < 0 ? $next : $current)
                    : $prices->reduce(static fn (?string $current, string $next): string => $current === null
                        || FinancialDecimal::compare($next, $current) > 0 ? $next : $current);

                return [
                    'direction' => $first->type === 'sell' ? 'BUY' : 'SELL',
                    'asset' => (string) $first->asset,
                    'fiat_currency' => (string) $first->fiat_currency,
                    'best_advertised_price' => $price,
                    'source' => 'ACTIVE_MERCHANT_ADS',
                    'is_executable' => false,
                    'observed_ad_count' => $group->count(),
                ];
            })
            ->values()
            ->all();

        return [
            'as_of' => now()->toISOString(),
            'executable' => false,
            'rates' => $rates,
        ];
    }

    public function createQuote(User $user, array $payload, string $idempotencyKey): array
    {
        $request = $this->normalizeRequest($user, $payload);
        $this->assertIdempotencyKey($idempotencyKey);
        $requestHash = $this->requestHash($request);

        $result = $this->runIdempotent($user, $idempotencyKey, 'QUOTE_CREATE', $requestHash, function () use ($user, $request): array {
            $this->assertFeatureEnabled();
            $lockedUser = User::query()->lockForUpdate()->findOrFail($user->id);

            $activeQuotes = P2PExpressQuote::query()
                ->where('user_id', $user->id)
                ->where('status', 'ACTIVE')
                ->where('expires_at', '>', now())
                ->count();
            if ($activeQuotes >= (int) config('p2p_express.max_active_quotes_per_user', 3)) {
                return $this->errorResult('ACTIVE_QUOTE_LIMIT', 'Cancel or allow an existing quote to expire before requesting another.', 429);
            }

            $decisionUuid = (string) Str::uuid();
            $decisionId = $this->matching->createDecision($lockedUser, $request + ['decision_uuid' => $decisionUuid]);

            if (! in_array(strtoupper((string) $lockedUser->account_status), ['ACTIVE', 'FULLY_ACTIVE'], true)
                || ! $lockedUser->email_verified_at) {
                $this->matching->setDecisionOutcome($decisionId, 'VERIFICATION_REQUIRED', 0);

                return $this->errorResult('ACCOUNT_VERIFICATION_REQUIRED', 'Verify and activate your account before requesting an Express quote.', 403);
            }
            if ((bool) config('p2p_express.require_kyc', true) && ! $lockedUser->kyc_verified_at) {
                $this->matching->setDecisionOutcome($decisionId, 'KYC_REQUIRED', 0);

                return $this->errorResult('KYC_REQUIRED', 'Complete identity verification before requesting an Express quote.', 403);
            }

            $compliance = $this->compliance->decide($lockedUser, 'P2P', [
                'action' => 'EXPRESS_TRADE',
                'amount' => $request['amount'],
                'currency' => $request['amount_type'] === 'FIAT' ? $request['fiat_currency'] : $request['asset'],
                'jurisdiction' => $lockedUser->verified_country ?: $lockedUser->residence_country,
                'log' => true,
            ]);
            if (($compliance['decision'] ?? null) !== 'ALLOW') {
                $this->matching->setDecisionOutcome($decisionId, 'MANUAL_REVIEW', 0);

                return $this->errorResult('COMPLIANCE_REVIEW_REQUIRED', 'This account is not eligible for Express trading.', 403);
            }

            $risk = $this->risk->evaluate($lockedUser, 'express_quote', null, [
                'matching_decision_uuid' => $decisionUuid,
                'direction' => $request['direction'],
                'asset' => $request['asset'],
                'fiat_currency' => $request['fiat_currency'],
            ]);
            if (($risk['decision'] ?? 'require_review') !== 'allow') {
                $this->matching->setDecisionOutcome($decisionId, 'MANUAL_REVIEW', 0);

                return $this->errorResult('MANUAL_REVIEW_REQUIRED', 'This request requires additional review and cannot be quoted automatically.', 403);
            }

            $ranked = $this->matching->rank($lockedUser, $request, $decisionId);
            if ($ranked['candidates'] === []) {
                $this->matching->setDecisionOutcome($decisionId, 'NO_MATCH', 0);

                return $this->errorResult(
                    $ranked['failure_code'] ?? 'NO_MATCHING_MERCHANT',
                    'No eligible Express merchant is available for this request.',
                    409
                );
            }

            foreach ($ranked['candidates'] as $candidate) {
                $ad = P2PAd::query()->with('user')->lockForUpdate()->find((int) $candidate['ad']->id);
                if (! $ad || ! $ad->express_enabled || $ad->status !== 'active'
                    || FinancialDecimal::compare((string) $ad->price, (string) $candidate['price']) !== 0) {
                    continue;
                }

                $merchant = User::query()->lockForUpdate()->find((int) $ad->user_id);
                $merchantSetting = DB::table('p2p_express_merchant_settings')
                    ->where('user_id', $ad->user_id)
                    ->where('is_enabled', true)
                    ->lockForUpdate()
                    ->first();
                if (! $merchant || ! $merchantSetting) {
                    continue;
                }
                $activeMerchantOrders = $this->activeMerchantCapacityUse((int) $merchant->id);
                $merchantCapacity = min(
                    (int) $merchantSetting->max_concurrent_orders,
                    (int) config('p2p_express.max_concurrent_orders_per_merchant', 3)
                );
                if ($activeMerchantOrders >= $merchantCapacity) {
                    continue;
                }

                $amounts = $this->matching->requestAmounts($ad, $request);
                $otherReservations = (string) DB::table('p2p_express_liquidity_reservations')
                    ->where('ad_id', $ad->id)
                    ->where('status', 'ACTIVE')
                    ->where('expires_at', '>', now())
                    ->sum('crypto_amount');
                $remainingAdAmount = FinancialDecimal::sub((string) $ad->available_amount, $otherReservations);
                if (FinancialDecimal::compare($amounts['crypto_amount'], $remainingAdAmount) > 0) {
                    continue;
                }

                $sellerId = $ad->type === 'sell' ? (int) $ad->user_id : (int) $lockedUser->id;
                $walletAccount = Account::query()
                    ->where('user_id', $sellerId)
                    ->where('account_type', 'funding')
                    ->where('asset', $request['asset'])
                    ->lockForUpdate()
                    ->first();
                if (! $walletAccount) {
                    continue;
                }
                $walletProjection = $this->balances->accountProjection($walletAccount);
                if (FinancialDecimal::compare((string) $walletProjection['available'], $amounts['crypto_amount']) < 0) {
                    continue;
                }

                $paymentMethodId = $this->verifyPaymentMethod($ad, $lockedUser, $request, $candidate);
                if ($paymentMethodId === null) {
                    continue;
                }

                $fee = $this->fees->quote($request['asset'], $amounts['crypto_amount']);
                $feeSnapshot = [
                    'fee_amount' => FinancialDecimal::normalize((string) $fee['fee_amount']),
                    'net_amount' => FinancialDecimal::normalize((string) $fee['net_amount']),
                    'fee_rate' => FinancialDecimal::normalize((string) $fee['fee_rate']),
                ];
                if (FinancialDecimal::compare($feeSnapshot['net_amount'], '0') <= 0
                    || FinancialDecimal::compare(
                        FinancialDecimal::add($feeSnapshot['fee_amount'], $feeSnapshot['net_amount']),
                        $amounts['crypto_amount']
                    ) !== 0) {
                    throw new P2PExpressException('PRICING_UNAVAILABLE', 'A valid fee quote is not available for this trade.', 503);
                }

                $quoteUuid = (string) Str::uuid();
                $expiresAt = now()->addSeconds((int) config('p2p_express.quote_ttl_seconds', 30));
                $walletReservation = $this->reservations->reserve(
                    (int) $walletAccount->id,
                    $request['asset'],
                    $amounts['crypto_amount'],
                    'p2p_express_quote',
                    'p2p_express_quote',
                    $quoteUuid,
                    'p2p-express-quote:'.$quoteUuid,
                    [
                        'quote_uuid' => $quoteUuid,
                        'matching_decision_uuid' => $decisionUuid,
                    ],
                    $expiresAt,
                );

                $effectiveRate = FinancialDecimal::div(
                    $amounts['fiat_amount'],
                    $feeSnapshot['net_amount']
                );
                $quote = P2PExpressQuote::query()->create([
                    'quote_uuid' => $quoteUuid,
                    'user_id' => $lockedUser->id,
                    'ad_id' => $ad->id,
                    'merchant_user_id' => $ad->user_id,
                    'matching_decision_id' => $decisionId,
                    'reservation_id' => $walletReservation->reservation_id,
                    'direction' => $request['direction'],
                    'asset' => $request['asset'],
                    'fiat_currency' => $request['fiat_currency'],
                    'amount_type' => $request['amount_type'],
                    'requested_amount' => $amounts['requested_amount'],
                    'crypto_amount' => $amounts['crypto_amount'],
                    'fiat_amount' => $amounts['fiat_amount'],
                    'price' => (string) $ad->price,
                    'effective_rate' => $effectiveRate,
                    'fee_asset' => $request['asset'],
                    'fee_amount' => $feeSnapshot['fee_amount'],
                    'net_amount' => $feeSnapshot['net_amount'],
                    'total_payable_fiat' => $amounts['fiat_amount'],
                    'payment_method' => $request['payment_method'],
                    'seller_payment_method_id' => $paymentMethodId,
                    'pricing_version' => 'p2p-fee-v1',
                    'status' => 'ACTIVE',
                    'expires_at' => $expiresAt,
                    'metadata' => [
                        'matching_policy' => $request['policy'],
                        'matching_score_version' => $candidate['score']['version'],
                        'matching_score' => $candidate['score']['score'],
                        'fee_rate' => $feeSnapshot['fee_rate'],
                        'fee_pricing_decision' => $fee['pricing_decision'] ?? null,
                        'external_payment_fees' => [
                            'included' => false,
                            'amount' => null,
                            'note' => 'Fees charged separately by the selected payment provider are not collected by ExaEarn and are not included.',
                        ],
                    ],
                ]);

                P2PExpressLiquidityReservation::query()->create([
                    'reservation_uuid' => (string) Str::uuid(),
                    'quote_id' => $quote->id,
                    'ad_id' => $ad->id,
                    'merchant_user_id' => $ad->user_id,
                    'customer_user_id' => $user->id,
                    'financial_reservation_id' => $walletReservation->reservation_id,
                    'crypto_amount' => $amounts['crypto_amount'],
                    'asset' => $request['asset'],
                    'status' => 'ACTIVE',
                    'expires_at' => $expiresAt,
                    'metadata' => ['matching_decision_uuid' => $decisionUuid],
                ]);

                $this->matching->setDecisionOutcome($decisionId, 'MATCHED', count($ranked['candidates']), $ad);
                $this->recordEvent($user->id, $quote->id, null, 'QUOTE_CREATED', [
                    'quote_uuid' => $quoteUuid,
                    'matching_decision_uuid' => $decisionUuid,
                    'direction' => $request['direction'],
                    'asset' => $request['asset'],
                    'fiat_currency' => $request['fiat_currency'],
                ]);

                return ['quote_uuid' => $quoteUuid];
            }

            $this->matching->setDecisionOutcome($decisionId, 'NO_MATCH', count($ranked['candidates']));

            return $this->errorResult('INSUFFICIENT_LIQUIDITY', 'The selected merchant no longer has sufficient available liquidity.', 409);
        });

        $this->throwIfError($result);

        return $this->serializeQuote($this->ownedQuote($user, (string) $result['quote_uuid']));
    }

    public function getQuote(User $user, string $quoteUuid): array
    {
        $quote = $this->ownedQuote($user, $quoteUuid);
        if ($quote->status === 'ACTIVE' && $quote->expires_at->isPast()) {
            $this->expireQuote((int) $quote->id);
            $quote->refresh();
        }

        return $this->serializeQuote($quote);
    }

    public function cancelQuote(User $user, string $quoteUuid, string $idempotencyKey): array
    {
        $this->assertIdempotencyKey($idempotencyKey);
        $result = $this->runIdempotent(
            $user,
            $idempotencyKey,
            'QUOTE_CANCEL',
            $this->requestHash(['quote_uuid' => $quoteUuid]),
            function () use ($user, $quoteUuid): array {
                $quote = P2PExpressQuote::query()
                    ->where('quote_uuid', $quoteUuid)
                    ->where('user_id', $user->id)
                    ->lockForUpdate()
                    ->first();
                if (! $quote) {
                    return $this->errorResult('QUOTE_NOT_FOUND', 'Quote was not found.', 404);
                }
                if ($quote->status === 'ACTIVE') {
                    $this->releaseQuote($quote, 'CANCELLED', 'QUOTE_CANCELLED');
                } elseif (! in_array($quote->status, ['CANCELLED', 'EXPIRED', 'REJECTED'], true)) {
                    return $this->errorResult('QUOTE_NOT_CANCELLABLE', 'The quote has already been accepted and cannot be cancelled.', 409);
                }

                return ['quote_uuid' => $quoteUuid];
            }
        );

        $this->throwIfError($result);

        return $this->serializeQuote($this->ownedQuote($user, (string) $result['quote_uuid']));
    }

    public function acceptQuote(User $user, string $quoteUuid, string $idempotencyKey): array
    {
        $this->assertIdempotencyKey($idempotencyKey);
        $result = $this->runIdempotent(
            $user,
            $idempotencyKey,
            'QUOTE_ACCEPT',
            $this->requestHash(['quote_uuid' => $quoteUuid]),
            function () use ($user, $quoteUuid): array {
                $this->assertFeatureEnabled();
                $lockedUser = User::query()->lockForUpdate()->findOrFail($user->id);
                $quote = P2PExpressQuote::query()
                    ->where('quote_uuid', $quoteUuid)
                    ->where('user_id', $user->id)
                    ->lockForUpdate()
                    ->first();
                if (! $quote) {
                    return $this->errorResult('QUOTE_NOT_FOUND', 'Quote was not found.', 404);
                }
                if ($quote->status === 'ACTIVE' && $quote->expires_at->isPast()) {
                    $this->releaseQuote($quote, 'EXPIRED', 'QUOTE_EXPIRED');

                    return $this->errorResult('QUOTE_EXPIRED', 'The quote expired before acceptance. Request a new quote.', 409);
                }
                if ($quote->status !== 'ACTIVE') {
                    return $this->errorResult('QUOTE_NOT_ACTIVE', 'This quote is no longer available for acceptance.', 409);
                }
                if (! in_array(strtoupper((string) $lockedUser->account_status), ['ACTIVE', 'FULLY_ACTIVE'], true)
                    || ! $lockedUser->email_verified_at) {
                    $this->releaseQuote($quote, 'REJECTED', 'QUOTE_REJECTED');

                    return $this->errorResult('ACCOUNT_VERIFICATION_REQUIRED', 'Verify and activate your account before accepting an Express quote.', 403);
                }
                if ((bool) config('p2p_express.require_kyc', true) && ! $lockedUser->kyc_verified_at) {
                    $this->releaseQuote($quote, 'REJECTED', 'QUOTE_REJECTED');

                    return $this->errorResult('KYC_REQUIRED', 'Complete identity verification before accepting an Express quote.', 403);
                }

                $compliance = $this->compliance->decide($lockedUser, 'P2P', [
                    'action' => 'EXPRESS_TRADE',
                    'amount' => (string) $quote->fiat_amount,
                    'currency' => (string) $quote->fiat_currency,
                    'jurisdiction' => $lockedUser->verified_country ?: $lockedUser->residence_country,
                    'log' => true,
                ]);
                $risk = $this->risk->evaluate($lockedUser, 'express_accept', (string) $quote->fiat_amount, [
                    'quote_uuid' => $quoteUuid,
                    'matching_decision_id' => $quote->matching_decision_id,
                ]);
                if (($compliance['decision'] ?? null) !== 'ALLOW'
                    || ($risk['decision'] ?? 'require_review') !== 'allow') {
                    $this->releaseQuote($quote, 'REJECTED', 'QUOTE_REJECTED');

                    return $this->errorResult('MANUAL_REVIEW_REQUIRED', 'This request requires additional review and cannot be accepted automatically.', 403);
                }

                $ad = P2PAd::query()->with('user')->lockForUpdate()->find((int) $quote->ad_id);
                if (! $ad || ! $ad->express_enabled || $ad->status !== 'active'
                    || FinancialDecimal::compare((string) $ad->price, (string) $quote->price) !== 0) {
                    $this->releaseQuote($quote, 'REJECTED', 'QUOTE_INVALIDATED');

                    return $this->errorResult('QUOTE_INVALIDATED', 'The merchant offer changed. Request a new quote.', 409);
                }

                $otherReservations = (string) DB::table('p2p_express_liquidity_reservations')
                    ->where('ad_id', $ad->id)
                    ->where('status', 'ACTIVE')
                    ->where('quote_id', '!=', $quote->id)
                    ->where('expires_at', '>', now())
                    ->sum('crypto_amount');
                $freeAmount = FinancialDecimal::sub((string) $ad->available_amount, $otherReservations);
                if (FinancialDecimal::compare((string) $quote->crypto_amount, $freeAmount) > 0
                    || FinancialDecimal::compare((string) $quote->fiat_amount, (string) $ad->min_limit) < 0
                    || FinancialDecimal::compare((string) $quote->fiat_amount, (string) $ad->max_limit) > 0) {
                    $this->releaseQuote($quote, 'REJECTED', 'QUOTE_INVALIDATED');

                    return $this->errorResult('QUOTE_INVALIDATED', 'The merchant no longer has sufficient liquidity for this quote.', 409);
                }

                $merchant = User::query()->lockForUpdate()->find((int) $quote->merchant_user_id);
                $merchantSettings = DB::table('p2p_express_merchant_settings')
                    ->where('user_id', $quote->merchant_user_id)
                    ->where('is_enabled', true)
                    ->lockForUpdate()
                    ->first();
                $merchantProfile = DB::table('p2p_merchant_profiles')
                    ->where('user_id', $quote->merchant_user_id)
                    ->whereIn('state', ['approved', 'active'])
                    ->whereNull('restricted_at')
                    ->lockForUpdate()
                    ->first();
                if (! $merchant
                    || ! $merchant->email_verified_at
                    || ! $merchant->kyc_verified_at
                    || ! in_array(strtoupper((string) $merchant->account_status), ['ACTIVE', 'FULLY_ACTIVE'], true)
                    || ! $merchantProfile
                    || ! $merchantSettings
                    || ! in_array($quote->asset, array_map('strtoupper', $this->jsonArray($merchantSettings->supported_assets)), true)
                    || ! in_array($quote->fiat_currency, array_map('strtoupper', $this->jsonArray($merchantSettings->supported_fiat_currencies)), true)
                    || ! in_array(strtolower($quote->payment_method), array_map('strtolower', $this->jsonArray($merchantSettings->supported_payment_methods)), true)
                    || $this->activeMerchantCapacityUse((int) $merchant->id) > min(
                        (int) $merchantSettings->max_concurrent_orders,
                        (int) config('p2p_express.max_concurrent_orders_per_merchant', 3)
                    )) {
                    $this->releaseQuote($quote, 'REJECTED', 'QUOTE_INVALIDATED');

                    return $this->errorResult('QUOTE_INVALIDATED', 'The merchant is no longer eligible. Request a new quote.', 409);
                }

                $sellerId = $ad->type === 'sell' ? (int) $ad->user_id : (int) $user->id;
                $paymentMethod = P2PPaymentMethod::query()
                    ->where('id', $quote->seller_payment_method_id)
                    ->where('user_id', $sellerId)
                    ->where('method_type', $quote->payment_method)
                    ->where('fiat_currency', $quote->fiat_currency)
                    ->where('is_enabled', true)
                    ->first();
                if (! $paymentMethod) {
                    $this->releaseQuote($quote, 'REJECTED', 'QUOTE_INVALIDATED');

                    return $this->errorResult('PAYMENT_METHOD_UNAVAILABLE', 'The selected payment method is no longer available.', 409);
                }

                $financialReservation = Reservation::query()
                    ->where('reservation_id', $quote->reservation_id)
                    ->lockForUpdate()
                    ->first();
                $capacityReservation = P2PExpressLiquidityReservation::query()
                    ->where('quote_id', $quote->id)
                    ->lockForUpdate()
                    ->first();
                if (! $financialReservation || ! $capacityReservation
                    || $financialReservation->status !== Reservation::STATUS_ACTIVE
                    || $financialReservation->expires_at?->isPast()
                    || $capacityReservation->status !== 'ACTIVE') {
                    $this->releaseQuote($quote, 'EXPIRED', 'QUOTE_EXPIRED');

                    return $this->errorResult('QUOTE_EXPIRED', 'The quote reservation expired. Request a new quote.', 409);
                }

                $capacityReservation->status = 'CONVERTED';
                $capacityReservation->converted_at = now();
                $capacityReservation->save();

                $trade = $this->p2p->openTrade($lockedUser, (int) $ad->id, [
                    'fiat_amount' => (string) $quote->fiat_amount,
                    'payment_method' => (string) $quote->payment_method,
                    'seller_payment_method_id' => (int) $quote->seller_payment_method_id,
                    '_express' => [
                        'quote_uuid' => $quote->quote_uuid,
                        'matching_decision_uuid' => DB::table('p2p_express_matching_decisions')
                            ->where('id', $quote->matching_decision_id)
                            ->value('decision_uuid'),
                        'reservation_id' => $quote->reservation_id,
                        'crypto_amount' => (string) $quote->crypto_amount,
                        'fee_snapshot' => [
                            'fee_amount' => (string) $quote->fee_amount,
                            'net_amount' => (string) $quote->net_amount,
                            'fee_rate' => (string) data_get($quote->metadata, 'fee_rate', '0'),
                        ],
                        'pricing_version' => (string) $quote->pricing_version,
                    ],
                ]);

                $quote->status = 'ACCEPTED';
                $quote->accepted_at = now();
                $quote->accepted_trade_id = $trade->id;
                $quote->save();

                $this->recordEvent($user->id, $quote->id, $trade->id, 'QUOTE_ACCEPTED', [
                    'quote_uuid' => $quoteUuid,
                    'trade_uuid' => $trade->trade_uuid,
                    'execution_mode' => 'EXPRESS',
                ]);

                return ['quote_uuid' => $quoteUuid, 'trade_uuid' => $trade->trade_uuid];
            }
        );

        $this->throwIfError($result);

        return [
            'quote' => $this->serializeQuote($this->ownedQuote($user, $quoteUuid)),
            'order' => $this->p2p->showTradeForUser($user, (string) $result['trade_uuid']),
        ];
    }

    public function quotes(User $user, int $perPage = 20): array
    {
        return P2PExpressQuote::query()
            ->where('user_id', $user->id)
            ->latest('id')
            ->paginate(max(1, min(50, $perPage)))
            ->through(fn (P2PExpressQuote $quote): array => $this->serializeQuote($quote))
            ->toArray();
    }

    public function orders(User $user, ?string $status = null): array
    {
        return $this->p2p->myTrades($user, $status, 'EXPRESS')->all();
    }

    public function merchantSettings(User $user): array
    {
        $profile = DB::table('p2p_merchant_profiles')->where('user_id', $user->id)->first();
        $setting = P2PExpressMerchantSetting::query()->where('user_id', $user->id)->first();

        return [
            'eligible' => $profile !== null
                && in_array(strtolower((string) $profile->state), ['approved', 'active'], true)
                && $profile->restricted_at === null
                && (bool) $user->email_verified_at
                && (bool) $user->kyc_verified_at,
            'settings' => $setting ? [
                'enabled' => (bool) $setting->is_enabled,
                'supported_assets' => $setting->supported_assets ?? [],
                'supported_fiat_currencies' => $setting->supported_fiat_currencies ?? [],
                'supported_payment_methods' => $setting->supported_payment_methods ?? [],
                'supported_regions' => $setting->supported_regions ?? [],
                'min_order_amount' => $setting->min_order_amount,
                'max_order_amount' => $setting->max_order_amount,
                'max_concurrent_orders' => (int) $setting->max_concurrent_orders,
            ] : null,
        ];
    }

    public function updateMerchantSettings(User $user, array $payload): array
    {
        $profile = DB::table('p2p_merchant_profiles')->where('user_id', $user->id)->first();
        if (! $profile
            || ! in_array(strtolower((string) $profile->state), ['approved', 'active'], true)
            || $profile->restricted_at !== null
            || ! $user->email_verified_at
            || ! $user->kyc_verified_at) {
            throw new P2PExpressException('MERCHANT_INELIGIBLE', 'An approved and verified merchant profile is required.', 403);
        }

        if (($payload['enabled'] ?? false) && ! $this->featureGatesPass()) {
            throw new P2PExpressException('EXPRESS_TRADING_DISABLED', 'Express trading is not enabled for this environment.', 503);
        }

        $assets = $this->normalizeSupportedList($payload['supported_assets'] ?? [], (array) config('p2p.supported_assets', []), true);
        $fiat = $this->normalizeSupportedList($payload['supported_fiat_currencies'] ?? [], (array) config('p2p.supported_fiat', []), true);
        $methods = $this->normalizeSupportedList($payload['supported_payment_methods'] ?? [], (array) config('p2p.supported_payment_methods', []), false);
        $regions = $this->normalizeSupportedList($payload['supported_regions'] ?? [], [], true, 16);
        $approvedMethods = array_map('strtolower', $this->activePaymentMethods(
            'express',
            null,
            $user->verified_country ?: $user->residence_country
        ));
        if (($payload['enabled'] ?? false) && array_diff(array_map('strtolower', $methods), $approvedMethods) !== []) {
            throw new P2PExpressException('PAYMENT_METHOD_UNAVAILABLE', 'Only payment methods approved for this environment can be enabled.', 422);
        }

        if (($payload['enabled'] ?? false) && ($assets === [] || $fiat === [] || $methods === [])) {
            throw new P2PExpressException('INVALID_MERCHANT_SETTINGS', 'Choose at least one approved asset, fiat currency, and payment method.', 422);
        }

        $minimum = isset($payload['min_order_amount'])
            ? $this->requirePositiveAmount((string) $payload['min_order_amount'])
            : null;
        $maximum = isset($payload['max_order_amount'])
            ? $this->requirePositiveAmount((string) $payload['max_order_amount'])
            : null;
        if ($minimum !== null && $maximum !== null && FinancialDecimal::compare($minimum, $maximum) > 0) {
            throw new P2PExpressException('INVALID_ORDER_LIMITS', 'The minimum order amount cannot exceed the maximum.', 422);
        }
        $maxConcurrentOrders = (int) ($payload['max_concurrent_orders'] ?? 1);
        if ($maxConcurrentOrders < 1 || $maxConcurrentOrders > (int) config('p2p_express.max_concurrent_orders_per_merchant', 3)) {
            throw new P2PExpressException('INVALID_MERCHANT_SETTINGS', 'The concurrent order limit is outside the configured range.', 422);
        }

        DB::transaction(function () use ($assets, $fiat, $maxConcurrentOrders, $maximum, $methods, $minimum, $regions, $user, $payload): void {
            $lockedUser = User::query()->lockForUpdate()->findOrFail($user->id);
            $profile = DB::table('p2p_merchant_profiles')
                ->where('user_id', $lockedUser->id)
                ->whereIn('state', ['approved', 'active'])
                ->whereNull('restricted_at')
                ->lockForUpdate()
                ->first();
            if (! $profile || ! $lockedUser->email_verified_at || ! $lockedUser->kyc_verified_at
                || ! in_array(strtoupper((string) $lockedUser->account_status), ['ACTIVE', 'FULLY_ACTIVE'], true)) {
                throw new P2PExpressException('MERCHANT_INELIGIBLE', 'An approved and verified merchant profile is required.', 403);
            }
            if (($payload['enabled'] ?? false) && ! $this->featureGatesPass()) {
                throw new P2PExpressException('EXPRESS_TRADING_DISABLED', 'Express trading is not enabled for this environment.', 503);
            }
            P2PExpressMerchantSetting::query()->updateOrCreate(
                ['user_id' => $lockedUser->id],
                [
                    'is_enabled' => (bool) ($payload['enabled'] ?? false),
                    'supported_assets' => $assets,
                    'supported_fiat_currencies' => $fiat,
                    'supported_payment_methods' => $methods,
                    'supported_regions' => $regions,
                    'min_order_amount' => $minimum === null ? null : FinancialDecimal::normalize($minimum),
                    'max_order_amount' => $maximum === null ? null : FinancialDecimal::normalize($maximum),
                    'max_concurrent_orders' => $maxConcurrentOrders,
                ]
            );
        }, 3);

        return $this->merchantSettings($user);
    }

    public function merchantPerformance(User $user): array
    {
        $trades = P2PTrade::query()
            ->where(function ($query) use ($user): void {
                $query->where('buyer_id', $user->id)->orWhere('seller_id', $user->id);
            })
            ->where('execution_mode', 'EXPRESS')
            ->where('created_at', '>=', now()->subDays(30))
            ->get(['status', 'created_at', 'released_at']);
        $completed = $trades->where('status', 'released')->count();
        $terminal = $trades->whereIn('status', ['released', 'cancelled', 'expired'])->count();
        $settlementTimes = $trades->where('status', 'released')
            ->filter(fn (P2PTrade $trade): bool => $trade->created_at !== null && $trade->released_at !== null)
            ->map(fn (P2PTrade $trade): int => max(0, $trade->created_at->diffInSeconds($trade->released_at)))
            ->sort()
            ->values()
            ->all();

        return [
            'period' => '30d',
            'completed_orders' => $completed,
            'terminal_orders' => $terminal,
            'completion_rate_percent' => $terminal > 0 ? round(($completed / $terminal) * 100, 2) : null,
            'median_settlement_seconds' => $this->median($settlementTimes),
        ];
    }

    public function expireDueQuotes(int $limit = 500): int
    {
        $ids = P2PExpressQuote::query()
            ->where('status', 'ACTIVE')
            ->where('expires_at', '<=', now())
            ->orderBy('id')
            ->limit(max(1, min(2000, $limit)))
            ->pluck('id');

        $expired = 0;
        foreach ($ids as $id) {
            DB::transaction(function () use ($id, &$expired): void {
                $quote = P2PExpressQuote::query()->lockForUpdate()->find((int) $id);
                if ($quote && $quote->status === 'ACTIVE' && $quote->expires_at->isPast()) {
                    $this->releaseQuote($quote, 'EXPIRED', 'QUOTE_EXPIRED');
                    $expired++;
                }
            });
        }

        return $expired;
    }

    private function normalizeRequest(User $user, array $payload): array
    {
        $direction = strtoupper((string) ($payload['direction'] ?? ''));
        $asset = strtoupper(trim((string) ($payload['asset'] ?? '')));
        $fiat = strtoupper(trim((string) ($payload['fiat_currency'] ?? '')));
        $amountType = strtoupper((string) ($payload['amount_type'] ?? ''));
        $method = trim((string) ($payload['payment_method'] ?? ''));
        $policy = strtoupper((string) ($payload['policy'] ?? 'BALANCED'));
        $supportedMethods = $this->activePaymentMethods(
            'express',
            $fiat,
            $user->verified_country ?: $user->residence_country
        );
        $canonicalMethod = collect($supportedMethods)->first(
            static fn ($value): bool => strtolower(trim((string) $value)) === strtolower($method)
        );

        if (! in_array($direction, ['BUY', 'SELL'], true)
            || ! in_array($amountType, ['FIAT', 'CRYPTO'], true)
            || ! in_array($policy, ['BALANCED', 'BEST_PRICE', 'FASTEST', 'MOST_RELIABLE'], true)
            || ! in_array($asset, array_map('strtoupper', (array) config('p2p.supported_assets', [])), true)
            || ! in_array($fiat, array_map('strtoupper', (array) config('p2p.supported_fiat', [])), true)
            || $canonicalMethod === null) {
            throw new P2PExpressException('INVALID_QUOTE_REQUEST', 'The selected direction, market, policy, or payment method is not supported.', 422);
        }

        $sellerPaymentMethodId = isset($payload['seller_payment_method_id'])
            ? (int) $payload['seller_payment_method_id']
            : null;
        if ($direction === 'SELL') {
            $methodQuery = P2PPaymentMethod::query()
                ->where('user_id', $user->id)
                ->where('method_type', $canonicalMethod)
                ->where('fiat_currency', $fiat)
                ->where('is_enabled', true);
            $sellerMethod = $sellerPaymentMethodId
                ? (clone $methodQuery)->where('id', $sellerPaymentMethodId)->first()
                : $methodQuery->where('is_default', true)->first();
            if (! $sellerMethod) {
                throw new P2PExpressException('PAYMENT_METHOD_UNAVAILABLE', 'Select an active receiving method for this fiat currency.', 422);
            }
            $sellerPaymentMethodId = (int) $sellerMethod->id;
        }

        return [
            'direction' => $direction,
            'asset' => $asset,
            'fiat_currency' => $fiat,
            'amount_type' => $amountType,
            'amount' => $this->requirePositiveAmount((string) ($payload['amount'] ?? '')),
            'payment_method' => (string) $canonicalMethod,
            'seller_payment_method_id' => $sellerPaymentMethodId,
            'policy' => $policy,
        ];
    }

    private function verifyPaymentMethod(P2PAd $ad, User $user, array $request, array $candidate): ?int
    {
        $sellerId = $ad->type === 'sell' ? (int) $ad->user_id : (int) $user->id;
        $methodId = $request['direction'] === 'SELL'
            ? (int) ($request['seller_payment_method_id'] ?? 0)
            : (int) ($candidate['payment_method_id'] ?? 0);

        $available = P2PPaymentMethod::query()
            ->where('id', $methodId)
            ->where('user_id', $sellerId)
            ->where('method_type', $request['payment_method'])
            ->where('fiat_currency', $request['fiat_currency'])
            ->where('is_enabled', true)
            ->exists();

        return $available ? $methodId : null;
    }

    private function requirePositiveAmount(string $value): string
    {
        try {
            return P2PExpressMoney::requirePositive($value);
        } catch (InvalidArgumentException) {
            throw new P2PExpressException(
                'INVALID_AMOUNT',
                'Amount must be a positive decimal value.',
                422,
                [],
            );
        }
    }

    private function serializeQuote(P2PExpressQuote $quote): array
    {
        return [
            'quote_uuid' => $quote->quote_uuid,
            'status' => $quote->status,
            'direction' => $quote->direction,
            'asset' => $quote->asset,
            'fiat_currency' => $quote->fiat_currency,
            'amount_type' => $quote->amount_type,
            'requested_amount' => (string) $quote->requested_amount,
            'crypto_amount' => (string) $quote->crypto_amount,
            'fiat_amount' => (string) $quote->fiat_amount,
            'price' => (string) $quote->price,
            'effective_rate' => (string) $quote->effective_rate,
            'fee' => [
                'asset' => $quote->fee_asset,
                'amount' => (string) $quote->fee_amount,
                'net_crypto_amount' => (string) $quote->net_amount,
                'pricing_version' => $quote->pricing_version,
            ],
            'total_payable_fiat' => (string) $quote->total_payable_fiat,
            'payment_method' => $quote->payment_method,
            'external_payment_fees' => [
                'included' => false,
                'amount' => null,
                'note' => 'Fees charged separately by the selected payment provider are not collected by ExaEarn and are not included.',
            ],
            'expires_at' => $quote->expires_at?->toISOString(),
            'accepted_trade_uuid' => $quote->accepted_trade_id
                ? P2PTrade::query()->whereKey($quote->accepted_trade_id)->value('trade_uuid')
                : null,
            'created_at' => $quote->created_at?->toISOString(),
        ];
    }

    private function ownedQuote(User $user, string $quoteUuid): P2PExpressQuote
    {
        return P2PExpressQuote::query()
            ->where('user_id', $user->id)
            ->where('quote_uuid', $quoteUuid)
            ->firstOrFail();
    }

    private function releaseQuote(P2PExpressQuote $quote, string $status, string $event): void
    {
        $reservation = Reservation::query()
            ->where('reservation_id', $quote->reservation_id)
            ->lockForUpdate()
            ->first();
        if ($reservation && in_array($reservation->status, [Reservation::STATUS_ACTIVE, Reservation::STATUS_PARTIALLY_CONSUMED], true)) {
            $this->reservations->release((string) $reservation->reservation_id, null, [
                'reason' => strtolower($status),
                'quote_uuid' => $quote->quote_uuid,
            ]);
        }

        P2PExpressLiquidityReservation::query()
            ->where('quote_id', $quote->id)
            ->where('status', 'ACTIVE')
            ->update([
                'status' => $status,
                'released_at' => now(),
                'updated_at' => now(),
            ]);

        $quote->status = $status;
        if ($status === 'CANCELLED') {
            $quote->cancelled_at = now();
        }
        $quote->save();

        $this->recordEvent((int) $quote->user_id, (int) $quote->id, null, $event, [
            'quote_uuid' => $quote->quote_uuid,
            'status' => $status,
        ]);
    }

    private function runIdempotent(
        User $user,
        string $key,
        string $operation,
        string $requestHash,
        callable $callback,
    ): array {
        return DB::transaction(function () use ($callback, $key, $operation, $requestHash, $user): array {
            DB::table('p2p_express_idempotency_keys')->insertOrIgnore([
                'user_id' => $user->id,
                'idempotency_key' => $key,
                'operation' => $operation,
                'request_hash' => $requestHash,
                'status' => 'PROCESSING',
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $record = DB::table('p2p_express_idempotency_keys')
                ->where('user_id', $user->id)
                ->where('idempotency_key', $key)
                ->lockForUpdate()
                ->first();
            if (! $record
                || $record->operation !== $operation
                || ! hash_equals((string) $record->request_hash, $requestHash)) {
                throw new P2PExpressException('IDEMPOTENCY_KEY_REUSED', 'The idempotency key is already bound to another request.', 409);
            }

            if ($record->status === 'COMPLETED') {
                return $this->decodeSnapshot($record->response_snapshot);
            }

            $result = $callback();
            DB::table('p2p_express_idempotency_keys')->where('id', $record->id)->update([
                'status' => 'COMPLETED',
                'quote_uuid' => $result['quote_uuid'] ?? null,
                'trade_uuid' => $result['trade_uuid'] ?? null,
                'response_snapshot' => json_encode($result, JSON_THROW_ON_ERROR),
                'updated_at' => now(),
            ]);

            return $result;
        }, 3);
    }

    private function decodeSnapshot(mixed $snapshot): array
    {
        if (is_array($snapshot)) {
            return $snapshot;
        }
        if (! is_string($snapshot) || $snapshot === '') {
            throw new P2PExpressException('IDEMPOTENCY_STATE_INVALID', 'The stored request outcome is unavailable.', 500);
        }
        $decoded = json_decode($snapshot, true);
        if (! is_array($decoded)) {
            throw new P2PExpressException('IDEMPOTENCY_STATE_INVALID', 'The stored request outcome is invalid.', 500);
        }

        return $decoded;
    }

    private function requestHash(array $request): string
    {
        return hash('sha256', json_encode($request, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
    }

    private function assertIdempotencyKey(string $key): void
    {
        if (preg_match('/^[A-Za-z0-9._:-]{16,160}$/', $key) !== 1) {
            throw new P2PExpressException('IDEMPOTENCY_KEY_REQUIRED', 'A valid Idempotency-Key header is required.', 422);
        }
    }

    private function assertFeatureEnabled(): void
    {
        if (! $this->featureGatesPass()) {
            throw new P2PExpressException('EXPRESS_TRADING_DISABLED', 'Express trading is not enabled for this environment.', 503);
        }
        if ($this->isGloballyPaused()) {
            throw new P2PExpressException('MARKET_TEMPORARILY_UNAVAILABLE', 'Express trading is temporarily paused.', 503);
        }
    }

    private function featureGatesPass(): bool
    {
        return $this->featureGate->enabled();
    }

    private function activePaymentMethods(string $mode, ?string $currency = null, ?string $country = null): array
    {
        if (($country === null || trim($country) === '') && $currency !== null) {
            $country = $this->paymentMethodRegistry->countryForCurrency($currency);
        }

        $methods = $this->paymentMethodRegistry->activeMethodTypesForModes(
            ['p2p', $mode],
            $currency,
            $country === null || trim($country) === '' ? null : strtoupper($country)
        );

        if ($mode === 'express') {
            $configuredMethods = array_map(
                static fn ($method): string => strtolower(trim((string) $method)),
                (array) config('p2p_express.approved_payment_methods', [])
            );
            $methods = array_values(array_filter(
                $methods,
                static fn (string $method): bool => in_array(strtolower($method), $configuredMethods, true)
            ));
        }

        return $methods;
    }

    private function isGloballyPaused(): bool
    {
        return (bool) DB::table('p2p_express_control_state')
            ->where('control_key', 'global_pause')
            ->value('is_enabled');
    }

    private function normalizeSupportedList(array $values, array $allowed, bool $uppercase, int $maxLength = 32): array
    {
        $normalized = collect($values)
            ->map(static function ($value) use ($maxLength, $uppercase): string {
                $value = trim((string) $value);
                if (strlen($value) > $maxLength) {
                    throw new P2PExpressException('INVALID_MERCHANT_SETTINGS', 'A merchant setting value exceeds the allowed length.', 422);
                }

                return $uppercase ? strtoupper($value) : $value;
            })
            ->filter()
            ->unique()
            ->values()
            ->all();

        if ($allowed !== []) {
            $allowedValues = array_map(
                static fn ($value): string => $uppercase ? strtoupper((string) $value) : (string) $value,
                $allowed
            );
            if (array_diff($normalized, $allowedValues) !== []) {
                throw new P2PExpressException('INVALID_MERCHANT_SETTINGS', 'A selected market or payment method is not supported.', 422);
            }
        }

        return $normalized;
    }

    private function activeMerchantCapacityUse(int $merchantUserId): int
    {
        $activeTrades = P2PTrade::query()
            ->whereIn('status', ['pending', 'payment_sent', 'disputed'])
            ->where(function ($query) use ($merchantUserId): void {
                $query->where('buyer_id', $merchantUserId)->orWhere('seller_id', $merchantUserId);
            })
            ->count();
        $activeQuotes = P2PExpressQuote::query()
            ->where('merchant_user_id', $merchantUserId)
            ->where('status', 'ACTIVE')
            ->where('expires_at', '>', now())
            ->count();

        return $activeTrades + $activeQuotes;
    }

    private function jsonArray(mixed $value): array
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

    private function errorResult(string $code, string $message, int $httpStatus): array
    {
        return ['error' => ['code' => $code, 'message' => $message, 'http_status' => $httpStatus]];
    }

    private function throwIfError(array $result): void
    {
        if (isset($result['error'])) {
            $error = $result['error'];
            throw new P2PExpressException(
                (string) $error['code'],
                (string) $error['message'],
                (int) $error['http_status']
            );
        }
    }

    private function recordEvent(?int $userId, ?int $quoteId, ?int $tradeId, string $type, array $payload): void
    {
        DB::table('p2p_express_execution_events')->insert([
            'event_uuid' => (string) Str::uuid(),
            'user_id' => $userId,
            'quote_id' => $quoteId,
            'trade_id' => $tradeId,
            'event_type' => $type,
            'delivery_status' => 'RECORDED',
            'payload' => json_encode($payload, JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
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
}
