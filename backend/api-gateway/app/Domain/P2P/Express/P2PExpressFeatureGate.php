<?php

declare(strict_types=1);

namespace App\Domain\P2P\Express;

final class P2PExpressFeatureGate
{
    public function enabled(): bool
    {
        return $this->disabledReasons() === [];
    }

    public function disabledReasons(): array
    {
        $requiredFlags = [
            'p2p_express.enabled',
            'p2p_express.quotes_enabled',
            'p2p_express.matching_enabled',
            'p2p_express.reservations_enabled',
            'p2p_express.manual_confirmation_enabled',
            'p2p_express.settlement_enabled',
            'p2p_express.compliance_approved',
        ];
        $disabled = array_values(array_filter(
            $requiredFlags,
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
        if ((array) config('p2p_express.approved_payment_methods', []) === []) {
            $disabled[] = 'p2p_express.approved_payment_methods';
        }

        return $disabled;
    }
}
