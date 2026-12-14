<?php

declare(strict_types=1);

return [
    'enabled' => (bool) env('P2P_EXPRESS_ENABLED', false),
    'quotes_enabled' => (bool) env('P2P_EXPRESS_QUOTES_ENABLED', false),
    'matching_enabled' => (bool) env('P2P_EXPRESS_MATCHING_ENABLED', false),
    'reservations_enabled' => (bool) env('P2P_EXPRESS_RESERVATIONS_ENABLED', false),
    'manual_confirmation_enabled' => (bool) env('P2P_EXPRESS_MANUAL_CONFIRMATION_ENABLED', false),
    'settlement_enabled' => (bool) env('P2P_EXPRESS_SETTLEMENT_ENABLED', false),
    'compliance_approved' => (bool) env('P2P_EXPRESS_COMPLIANCE_APPROVED', false),
    'require_kyc' => (bool) env('P2P_EXPRESS_REQUIRE_KYC', true),
    'approved_payment_methods' => array_values(array_filter(array_map(
        'trim',
        explode(',', (string) env('P2P_EXPRESS_APPROVED_PAYMENT_METHODS', ''))
    ))),
    'quote_ttl_seconds' => max(5, min(60, (int) env('P2P_EXPRESS_QUOTE_TTL_SECONDS', 30))),
    'max_active_quotes_per_user' => max(1, min(5, (int) env('P2P_EXPRESS_MAX_ACTIVE_QUOTES', 3))),
    'max_candidates' => max(1, min(250, (int) env('P2P_EXPRESS_MAX_CANDIDATES', 100))),
    'max_concurrent_orders_per_merchant' => max(1, min(10, (int) env('P2P_EXPRESS_MAX_MERCHANT_ORDERS', 3))),
    'merchant_prior_orders' => max(1, (int) env('P2P_EXPRESS_MERCHANT_PRIOR_ORDERS', 20)),
    'asset_precision' => [
        'default' => 8,
    ],
    'fiat_precision' => [
        'default' => 2,
        'JPY' => 0,
        'KRW' => 0,
        'NGN' => 2,
        'USD' => 2,
        'GHS' => 2,
        'KES' => 2,
        'ZAR' => 2,
    ],
    'scoring_weights' => [
        'price' => 35,
        'completion' => 25,
        'settlement_speed' => 15,
        'liquidity' => 10,
        'dispute' => 10,
        'merchant_availability' => 5,
    ],
];
