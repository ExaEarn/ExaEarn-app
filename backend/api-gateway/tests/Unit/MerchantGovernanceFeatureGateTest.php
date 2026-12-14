<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\MerchantGovernance\MerchantGovernanceFeatureGate;
use Tests\TestCase;

class MerchantGovernanceFeatureGateTest extends TestCase
{
    public function test_default_environment_stays_disabled(): void
    {
        config([
            'merchant_governance.enabled' => false,
            'merchant_governance.self_service_enabled' => false,
            'merchant_governance.express_upgrades_enabled' => false,
            'merchant_governance.block_trade_upgrades_enabled' => false,
            'merchant_governance.institutional_applications_enabled' => false,
            'merchant_governance.external_provider_enabled' => false,
            'merchant_governance.collateral_enabled' => false,
        ]);

        $gate = new MerchantGovernanceFeatureGate;
        self::assertFalse($gate->enabled('application'));
        self::assertFalse($gate->enabled('express'));
        self::assertFalse($gate->enabled('block_trade'));
        self::assertFalse($gate->enabled('institutional'));
        self::assertContains('merchant_governance.enabled', $gate->disabledReasons('application'));
    }

    public function test_independent_category_gates_are_fail_closed(): void
    {
        config([
            'merchant_governance.enabled' => true,
            'merchant_governance.self_service_enabled' => true,
            'merchant_governance.express_upgrades_enabled' => false,
            'merchant_governance.block_trade_upgrades_enabled' => true,
            'merchant_governance.institutional_applications_enabled' => false,
            'merchant_governance.external_provider_enabled' => false,
            'merchant_governance.collateral_enabled' => false,
        ]);

        $gate = new MerchantGovernanceFeatureGate;
        self::assertTrue($gate->enabled('application'));
        self::assertFalse($gate->enabled('express'));
        self::assertTrue($gate->enabled('block_trade'));
        self::assertContains('merchant_governance.institutional_applications_enabled', $gate->disabledReasons('institutional'));
    }
}
