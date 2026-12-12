<?php

declare(strict_types=1);

$minimums = json_decode((string) env('BLOCK_TRADE_MINIMUM_FIAT_AMOUNTS', '{}'), true);
$maximums = json_decode((string) env('BLOCK_TRADE_MAXIMUM_FIAT_AMOUNTS', '{}'), true);

return [
    'enabled' => (bool) env('BLOCK_TRADE_ENABLED', false),
    'marketplace_enabled' => (bool) env('BLOCK_TRADE_MARKETPLACE_ENABLED', false),
    'rfq_enabled' => (bool) env('BLOCK_TRADE_RFQ_ENABLED', false),
    'negotiation_enabled' => (bool) env('BLOCK_TRADE_NEGOTIATION_ENABLED', false),
    'institutional_merchants_enabled' => (bool) env('BLOCK_TRADE_INSTITUTIONAL_MERCHANTS_ENABLED', false),
    'external_providers_enabled' => (bool) env('BLOCK_TRADE_EXTERNAL_PROVIDERS_ENABLED', false),
    'collateral_enabled' => (bool) env('BLOCK_TRADE_COLLATERAL_ENABLED', false),
    'multi_provider_enabled' => (bool) env('BLOCK_TRADE_MULTI_PROVIDER_ENABLED', false),
    'settlement_enabled' => (bool) env('BLOCK_TRADE_SETTLEMENT_ENABLED', false),
    'enhanced_risk_enabled' => (bool) env('BLOCK_TRADE_ENHANCED_RISK_ENABLED', false),
    'minimum_fiat_amounts' => is_array($minimums) ? $minimums : [],
    'maximum_fiat_amounts' => is_array($maximums) ? $maximums : [],
    'rfq_ttl_seconds' => max(60, min(3600, (int) env('BLOCK_TRADE_RFQ_TTL_SECONDS', 600))),
    'quote_ttl_seconds' => max(15, min(120, (int) env('BLOCK_TRADE_QUOTE_TTL_SECONDS', 60))),
    'max_active_rfqs_per_customer' => max(1, min(10, (int) env('BLOCK_TRADE_MAX_ACTIVE_RFQS', 3))),
    'max_active_quotes_per_provider' => max(1, min(25, (int) env('BLOCK_TRADE_MAX_ACTIVE_QUOTES', 5))),
    'max_distribution_providers' => max(1, min(25, (int) env('BLOCK_TRADE_MAX_DISTRIBUTION_PROVIDERS', 5))),
];
