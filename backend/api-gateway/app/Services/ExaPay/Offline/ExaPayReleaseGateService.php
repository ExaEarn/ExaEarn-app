<?php

declare(strict_types=1);

namespace App\Services\ExaPay\Offline;

final class ExaPayReleaseGateService
{
    public function evaluate(): array
    {
        $requirements = [
            'validated_secure_monetary_hardware',
            'approved_cryptographic_protocol_assessment',
            'verified_anti_cloning_and_rollback',
            'audited_ledger_and_redemption_controls',
            'approved_backing_and_issuing_arrangements',
            'applicable_regulatory_authorization',
            'documented_fraud_liability_and_consumer_protection',
            'tested_operational_resilience',
            'approved_bounded_real_money_pilot',
            'formal_responsible_party_signoff',
        ];
        $config = (array) config('exapay_offline.real_money_pilot', []);
        $missing = [];
        foreach ($requirements as $requirement) {
            if (($config[$requirement] ?? false) !== true) $missing[] = $requirement;
        }

        $simulationPilot = [
            'status' => 'CONDITIONAL',
            'blockers' => [],
        ];
        $simulationTestEvidence = [
            'offline_protocol_tests' => 'MOBILE_SUITE_CONFIGURED',
            'backend_integration_tests' => 'CONFIGURED_NOT_EXECUTED_LOCALLY',
            'physical_ble_qr_tests' => 'BLOCKED',
            'physical_hardware_tests' => 'BLOCKED',
        ];

        $realMoneyPilot = [
            'status' => $missing === [] ? 'BLOCKED_PENDING_INDEPENDENT_RELEASE' : 'NO_GO',
            'blockers' => $missing,
            'boolean_activation_is_sufficient' => false,
        ];

        return [
            'asset' => 'SIMUSDT',
            'simulation_only' => true,
            'real_funds_accessible' => false,
            'simulation_pilot' => $simulationPilot,
            'simulation_test_evidence' => $simulationTestEvidence,
            'real_money_pilot' => $realMoneyPilot,
            'prohibited_activation' => true,
        ];
    }
}
