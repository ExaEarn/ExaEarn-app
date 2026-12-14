<?php

declare(strict_types=1);

namespace App\Domain\P2P\BlockTrade;

final class BlockTradeFeatureGate
{
    public function disabledReasons(string $capability = 'rfq'): array
    {
        $requiredFlags = [
            'block_trade.enabled',
            'block_trade.institutional_merchants_enabled',
            'block_trade.settlement_enabled',
            'block_trade.enhanced_risk_enabled',
        ];
        $capabilityFlag = match ($capability) {
            'marketplace' => 'block_trade.marketplace_enabled',
            'rfq' => 'block_trade.rfq_enabled',
            'negotiation' => 'block_trade.negotiation_enabled',
            default => null,
        };
        if ($capabilityFlag !== null) {
            $requiredFlags[] = $capabilityFlag;
        } else {
            $requiredFlags[] = 'block_trade.enabled';
        }

        $disabled = array_values(array_filter(
            array_unique($requiredFlags),
            static fn (string $key): bool => ! (bool) config($key)
        ));

        if (config('p2p.compliance_approval') !== 'approved') {
            $disabled[] = 'p2p.compliance_approval';
        }
        if (config('p2p.merchant_operations_status') !== 'staffed') {
            $disabled[] = 'p2p.merchant_operations_status';
        }
        if (config('p2p.dispute_operations_status') !== 'staffed') {
            $disabled[] = 'p2p.dispute_operations_status';
        }
        if (config('p2p.payment_verification_mode') !== 'manual_only') {
            $disabled[] = 'p2p.payment_verification_mode';
        }

        return array_values(array_unique($disabled));
    }

    public function enabled(string $capability = 'rfq'): bool
    {
        return $this->disabledReasons($capability) === [];
    }
}
