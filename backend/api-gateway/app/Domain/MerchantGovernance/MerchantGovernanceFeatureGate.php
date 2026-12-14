<?php

declare(strict_types=1);

namespace App\Domain\MerchantGovernance;

final class MerchantGovernanceFeatureGate
{
    public function disabledReasons(string $capability = 'application'): array
    {
        $disabled = [];
        if (! (bool) config('merchant_governance.enabled', false)) {
            $disabled[] = 'merchant_governance.enabled';
        }
        if ($capability === 'self_service' && ! (bool) config('merchant_governance.self_service_enabled', false)) {
            $disabled[] = 'merchant_governance.self_service_enabled';
        }
        if ($capability === 'express' && ! (bool) config('merchant_governance.express_upgrades_enabled', false)) {
            $disabled[] = 'merchant_governance.express_upgrades_enabled';
        }
        if ($capability === 'block_trade' && ! (bool) config('merchant_governance.block_trade_upgrades_enabled', false)) {
            $disabled[] = 'merchant_governance.block_trade_upgrades_enabled';
        }
        if ($capability === 'institutional' && ! (bool) config('merchant_governance.institutional_applications_enabled', false)) {
            $disabled[] = 'merchant_governance.institutional_applications_enabled';
        }
        if ($capability === 'external_provider' && ! (bool) config('merchant_governance.external_provider_enabled', false)) {
            $disabled[] = 'merchant_governance.external_provider_enabled';
        }
        if ($capability === 'collateral' && ! (bool) config('merchant_governance.collateral_enabled', false)) {
            $disabled[] = 'merchant_governance.collateral_enabled';
        }

        return array_values(array_unique($disabled));
    }

    public function enabled(string $capability = 'application'): bool
    {
        return $this->disabledReasons($capability) === [];
    }
}
