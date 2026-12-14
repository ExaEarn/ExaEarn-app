<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\P2P\Express\P2PExpressFeatureGate;
use Tests\TestCase;

class P2PExpressFeatureGateTest extends TestCase
{
    public function test_trading_remains_disabled_until_all_flags_and_operational_controls_are_approved(): void
    {
        config([
            'p2p_express.enabled' => true,
            'p2p_express.quotes_enabled' => true,
            'p2p_express.matching_enabled' => true,
            'p2p_express.reservations_enabled' => true,
            'p2p_express.manual_confirmation_enabled' => true,
            'p2p_express.settlement_enabled' => true,
            'p2p_express.compliance_approved' => true,
            'p2p_express.approved_payment_methods' => ['Bank Transfer'],
            'p2p.compliance_approval' => 'approved',
            'p2p.merchant_operations_status' => 'staffed',
            'p2p.dispute_operations_status' => 'staffed',
            'p2p.payment_verification_mode' => 'manual_only',
        ]);
        self::assertTrue((new P2PExpressFeatureGate)->enabled());

        config(['p2p.dispute_operations_status' => 'not_staffed']);
        self::assertFalse((new P2PExpressFeatureGate)->enabled());
        self::assertContains('p2p.dispute_operations_status', (new P2PExpressFeatureGate)->disabledReasons());
    }

    public function test_environment_defaults_fail_closed(): void
    {
        config([
            'p2p_express.enabled' => false,
            'p2p_express.quotes_enabled' => false,
            'p2p_express.matching_enabled' => false,
            'p2p_express.reservations_enabled' => false,
            'p2p_express.manual_confirmation_enabled' => false,
            'p2p_express.settlement_enabled' => false,
            'p2p_express.compliance_approved' => false,
            'p2p_express.approved_payment_methods' => [],
        ]);

        self::assertFalse((new P2PExpressFeatureGate)->enabled());
    }
}
