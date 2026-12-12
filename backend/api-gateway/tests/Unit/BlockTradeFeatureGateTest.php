<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\P2P\BlockTrade\BlockTradeFeatureGate;
use Tests\TestCase;

class BlockTradeFeatureGateTest extends TestCase
{
    public function test_block_trade_stays_disabled_until_every_required_gate_passes(): void
    {
        config([
            'block_trade.enabled' => true,
            'block_trade.rfq_enabled' => true,
            'block_trade.marketplace_enabled' => false,
            'block_trade.institutional_merchants_enabled' => true,
            'block_trade.settlement_enabled' => true,
            'block_trade.enhanced_risk_enabled' => true,
            'p2p.compliance_approval' => 'approved',
            'p2p.merchant_operations_status' => 'staffed',
            'p2p.dispute_operations_status' => 'staffed',
            'p2p.payment_verification_mode' => 'manual_only',
        ]);

        $gate = new BlockTradeFeatureGate;
        self::assertTrue($gate->enabled('rfq'));
        self::assertFalse($gate->enabled('marketplace'));
        self::assertContains('block_trade.marketplace_enabled', $gate->disabledReasons('marketplace'));
    }

    public function test_default_environment_fails_closed(): void
    {
        config([
            'block_trade.enabled' => false,
            'block_trade.rfq_enabled' => false,
            'block_trade.marketplace_enabled' => false,
            'block_trade.institutional_merchants_enabled' => false,
            'block_trade.settlement_enabled' => false,
            'block_trade.enhanced_risk_enabled' => false,
            'p2p.compliance_approval' => 'required',
            'p2p.merchant_operations_status' => 'not_staffed',
            'p2p.dispute_operations_status' => 'not_staffed',
            'p2p.payment_verification_mode' => 'manual_only',
        ]);

        self::assertFalse((new BlockTradeFeatureGate)->enabled('rfq'));
        self::assertFalse((new BlockTradeFeatureGate)->enabled('marketplace'));
    }
}
