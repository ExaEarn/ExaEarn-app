<?php

declare(strict_types=1);

namespace App\Services\BillPayments;

use App\Exceptions\BillPaymentUnavailableException;
use App\Models\BillPaymentProvider;
use RuntimeException;

class BillPaymentProviderRegistry
{
    public function provider(string $providerCode): BillPaymentProviderInterface
    {
        $provider = BillPaymentProvider::query()
            ->where('provider_code', strtolower($providerCode))
            ->where('execution_enabled', true)
            ->where('status', 'ACTIVE')
            ->first();

        $configuration = config('bill_payments.providers.'.strtolower($providerCode));
        if (
            ! $provider
            || ! is_array($configuration)
            || ($configuration['enabled'] ?? false) !== true
            || ! is_string($configuration['driver'] ?? null)
        ) {
            throw new BillPaymentUnavailableException('The requested bill payment provider is not configured.');
        }

        $adapter = app($configuration['driver']);
        if (! $adapter instanceof BillPaymentProviderInterface || $adapter->key() !== strtolower($providerCode)) {
            throw new RuntimeException('Configured bill payment provider adapter is invalid.');
        }

        return $adapter;
    }

    public function configuredProviderCodes(): array
    {
        $providers = (array) config('bill_payments.providers', []);

        return array_values(array_filter(
            array_keys($providers),
            fn (string $code): bool => ($providers[$code]['enabled'] ?? false) === true,
        ));
    }
}
