<?php

declare(strict_types=1);

namespace App\Services\Fiat;

use Illuminate\Support\Facades\DB;
use RuntimeException;

class PaymentProviderRouter
{
    public function __construct(private readonly SandboxPaymentProvider $sandbox)
    {
    }

    public function provider(?string $requested = null, ?string $country = null, ?string $currency = null, ?string $capability = null): PaymentProviderInterface
    {
        $this->syncConfiguredProviders();
        $providerKey = strtolower(trim((string) ($requested ?? 'sandbox')));

        if ($providerKey !== 'sandbox') {
            throw new RuntimeException(sprintf(
                'Payment provider "%s" has no operational adapter configured.',
                $providerKey
            ));
        }

        if (!app()->environment(['local', 'testing'])) {
            throw new RuntimeException('Sandbox payment provider is restricted to local and testing environments.');
        }

        $settings = (array) config('fiat.providers.sandbox', []);
        if (($settings['state'] ?? null) !== 'SANDBOX') {
            throw new RuntimeException('Sandbox payment provider is not enabled.');
        }

        if ($country !== null && !in_array(strtoupper($country), array_map('strtoupper', (array) ($settings['countries'] ?? [])), true)) {
            throw new RuntimeException('Sandbox payment provider does not support the requested country.');
        }

        if ($currency !== null && !in_array(strtoupper($currency), array_map('strtoupper', (array) ($settings['currencies'] ?? [])), true)) {
            throw new RuntimeException('Sandbox payment provider does not support the requested currency.');
        }

        if ($capability !== null && !(bool) ($settings['capabilities'][$capability] ?? false)) {
            throw new RuntimeException('Sandbox payment provider does not support the requested capability.');
        }

        return $this->sandbox;
    }

    public function syncConfiguredProviders(): void
    {
        foreach ((array) config('fiat.providers', []) as $provider => $settings) {
            DB::table('payment_provider_accounts')->updateOrInsert(
                ['account_reference' => $provider.'-primary'],
                [
                    'provider' => $provider,
                    'environment' => $provider === 'sandbox' ? 'sandbox' : 'production',
                    'state' => $provider === 'sandbox' ? (string) ($settings['state'] ?? 'CREDENTIALS_REQUIRED') : 'ADAPTER_UNAVAILABLE',
                    'capabilities' => json_encode($provider === 'sandbox' ? ($settings['capabilities'] ?? []) : [], JSON_THROW_ON_ERROR),
                    'secret_references' => json_encode(['configured_by_env' => $provider !== 'sandbox'], JSON_THROW_ON_ERROR),
                    'metadata' => json_encode($settings, JSON_THROW_ON_ERROR),
                    'updated_at' => now(),
                    'created_at' => now(),
                ]
            );
        }
    }
}
