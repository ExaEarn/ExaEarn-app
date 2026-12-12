<?php

declare(strict_types=1);

namespace App\Services\BillPayments;

use App\Models\BillPaymentProvider;

class BillPaymentReadinessService
{
    public function __construct(private readonly BillPaymentProviderRegistry $providers) {}

    public function evaluate(): array
    {
        $configuredCodes = $this->providers->configuredProviderCodes();
        $registeredProviders = BillPaymentProvider::query()
            ->where('status', 'ACTIVE')
            ->where('execution_enabled', true)
            ->pluck('provider_code')
            ->map(static fn (string $code): string => strtolower($code))
            ->all();

        $availableProviders = array_values(array_intersect($configuredCodes, $registeredProviders));
        $blockers = [];

        if ($availableProviders === []) {
            $blockers[] = 'NO_ACTIVE_PROVIDER_ADAPTER';
        }
        if (! (bool) config('bill_payments.authorization_enabled', false)) {
            $blockers[] = 'TRANSACTION_AUTHORIZATION_NOT_CONFIGURED';
        }
        if (! (bool) config('bill_payments.execution_enabled', false)) {
            $blockers[] = 'LIVE_EXECUTION_DISABLED';
        }
        $blockers[] = 'PAYMENT_SETTLEMENT_PIPELINE_NOT_RELEASED';

        return [
            'status' => 'BLOCKED',
            'execution_enabled' => false,
            'authorization_enabled' => (bool) config('bill_payments.authorization_enabled', false),
            'rewards_enabled' => false,
            'supported_funding_asset' => 'NGN',
            'configured_provider_count' => count($availableProviders),
            'blockers' => array_values(array_unique($blockers)),
        ];
    }
}
