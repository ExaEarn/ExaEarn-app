<?php

declare(strict_types=1);

namespace App\Services\ExaPay\Offline;

use App\Models\Admin;
use App\Models\ExaPayComplianceEvidence;
use App\Models\ExaPayHardwareEligibility;
use App\Models\ExaPayPilotApproval;
use App\Models\ExaPayRegulatedIssuer;
use App\Models\ExaPayReserveAccount;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

final class ExaPayRegulatedReadinessService
{
    public function __construct(private readonly OfflineValueIssuer $issuer)
    {
    }

    public function readiness(): array
    {
        $issuers = ExaPayRegulatedIssuer::query()->get();
        $reserveAccounts = ExaPayReserveAccount::query()->get();
        $hardware = ExaPayHardwareEligibility::query()->get();
        $evidence = ExaPayComplianceEvidence::query()->get();
        $pilots = ExaPayPilotApproval::query()->get();

        $blockers = [];
        if ($issuers->isEmpty()) $blockers[] = 'licensed_issuer_evidence_missing';
        if ($reserveAccounts->isEmpty()) $blockers[] = 'reserve_account_registry_missing';
        if ($hardware->isEmpty()) $blockers[] = 'hardware_eligibility_evidence_missing';
        if ($evidence->whereIn('status', ['VERIFIED'])->count() < 10) $blockers[] = 'compliance_evidence_incomplete';
        if ($pilots->where('status', 'VERIFIED')->isEmpty()) $blockers[] = 'pilot_approval_missing';

        return [
            'simulation_only' => true,
            'real_money_activation' => 'BLOCKED',
            'issuer_adapter' => $this->issuer->authorizationStatus(),
            'issuers' => $issuers,
            'reserve_accounts' => $reserveAccounts,
            'hardware_eligibility' => $hardware,
            'compliance_evidence' => $evidence,
            'pilot_approvals' => $pilots,
            'blockers' => $blockers,
            'status' => $blockers === [] ? 'IN_PROGRESS' : 'BLOCKED',
        ];
    }

    public function createIssuer(array $payload): ExaPayRegulatedIssuer
    {
        if (strtoupper((string) $payload['adapter_type']) !== 'MOCK') {
            throw new RuntimeException('Only sandbox/mock issuer adapters may be registered in this phase.');
        }
        return ExaPayRegulatedIssuer::query()->create([
            'issuer_uuid' => (string) Str::uuid(),
            'legal_name' => $payload['legal_name'],
            'jurisdiction' => strtoupper((string) $payload['jurisdiction']),
            'license_reference' => $payload['license_reference'] ?? null,
            'authorization_status' => 'NOT_STARTED',
            'approved_assets' => ['SIMUSDT'],
            'issuance_permissions' => [],
            'safeguarding_arrangement' => $payload['safeguarding_arrangement'] ?? null,
            'adapter_type' => 'MOCK',
            'status' => 'BLOCKED',
            'metadata' => ['real_money_accessible' => false, 'sandbox_only' => true],
        ]);
    }

    public function createReserveAccount(array $payload): ExaPayReserveAccount
    {
        return ExaPayReserveAccount::query()->create([
            'reserve_account_uuid' => (string) Str::uuid(),
            'account_type' => $payload['account_type'],
            'asset' => 'SIMUSDT',
            'currency' => strtoupper((string) $payload['currency']),
            'custodian' => $payload['custodian'],
            'segregation_status' => 'NOT_VERIFIED',
            'backing_minor' => 0,
            'liability_minor' => 0,
            'status' => 'BLOCKED',
            'metadata' => ['sandbox_registry_only' => true, 'real_funds' => false],
        ]);
    }

    public function setHardwareEligibility(array $payload): ExaPayHardwareEligibility
    {
        $allowedStates = ['SIMULATION_ONLY', 'HARDWARE_CANDIDATE', 'HARDWARE_TESTED', 'SECURITY_REVIEW_PENDING', 'INDEPENDENTLY_VALIDATED', 'PILOT_ELIGIBLE'];
        if (!in_array((string) $payload['state'], $allowedStates, true)) throw new RuntimeException('Unsupported hardware eligibility state.');
        if ($payload['state'] === 'PILOT_ELIGIBLE') {
            throw new RuntimeException('PILOT_ELIGIBLE requires an independent evidence workflow and is never assigned by this API.');
        }
        return ExaPayHardwareEligibility::query()->updateOrCreate(
            ['device_family' => $payload['device_family'], 'hardware_version' => $payload['hardware_version']],
            [
                'eligibility_uuid' => (string) Str::uuid(),
                'state' => $payload['state'],
                'evidence' => $payload['evidence'] ?? [],
                'evidence_expires_at' => $payload['evidence_expires_at'] ?? null,
                'assessment_reference' => $payload['assessment_reference'] ?? null,
            ],
        );
    }

    public function setComplianceEvidence(array $payload): ExaPayComplianceEvidence
    {
        return ExaPayComplianceEvidence::query()->updateOrCreate(
            ['requirement_key' => $payload['requirement_key'], 'jurisdiction' => $payload['jurisdiction'] ?? null, 'document_reference' => $payload['document_reference']],
            [
                'evidence_uuid' => (string) Str::uuid(),
                'status' => $payload['status'],
                'responsible_party' => $payload['responsible_party'] ?? null,
                'verified_at' => $payload['verified_at'] ?? null,
                'expires_at' => $payload['expires_at'] ?? null,
                'metadata' => $payload['metadata'] ?? ['simulation_only' => true],
            ],
        );
    }

    public function proposePilot(array $payload, Admin $admin): ExaPayPilotApproval
    {
        if (!in_array((string) $payload['status'], ['NOT_STARTED', 'IN_PROGRESS', 'EVIDENCE_REQUIRED', 'UNDER_REVIEW'], true)) {
            throw new RuntimeException('A pilot proposal must start in a non-approved state.');
        }
        return ExaPayPilotApproval::query()->create([
            'pilot_uuid' => (string) Str::uuid(),
            'scope' => $payload['scope'],
            'issuer_id' => $payload['issuer_id'] ?? null,
            'approved_device_models' => $payload['approved_device_models'] ?? [],
            'eligible_customer_cohorts' => $payload['eligible_customer_cohorts'] ?? [],
            'approved_merchants' => $payload['approved_merchants'] ?? [],
            'maximum_exposure_minor' => (int) ($payload['maximum_exposure_minor'] ?? 0),
            'transaction_limit_minor' => (int) ($payload['transaction_limit_minor'] ?? 0),
            'pilot_duration_days' => (int) ($payload['pilot_duration_days'] ?? 0),
            'expires_at' => $payload['expires_at'] ?? null,
            'status' => $payload['status'],
            'evidence_references' => $payload['evidence_references'] ?? [],
            'requested_by_admin_id' => $admin->id,
        ]);
    }

    public function approvePilot(ExaPayPilotApproval $pilot, Admin $admin, array $payload): ExaPayPilotApproval
    {
        if ((int) $pilot->requested_by_admin_id === (int) $admin->id) {
            throw new RuntimeException('A distinct administrator must approve a pilot.');
        }
        if (!is_array($payload['evidence_references'] ?? null) || count($payload['evidence_references']) < 1) {
            throw new RuntimeException('Pilot approval requires documentary evidence references.');
        }
        if (!$pilot->issuer_id) throw new RuntimeException('A specific issuer record is required.');
        $pilot->evidence_references = $payload['evidence_references'];
        $pilot->approved_by_admin_id = $admin->id;
        $pilot->approved_at = now();
        $pilot->expires_at = $payload['expires_at'] ?? now()->addDays(max(1, (int) $pilot->pilot_duration_days));
        $pilot->status = 'UNDER_REVIEW';
        $pilot->save();
        return $pilot->fresh();
    }

    public function assertSandboxOnly(): void
    {
        $issuer = $this->issuer->authorizationStatus();
        if (($issuer['real_money_accessible'] ?? false) !== false) {
            throw new RuntimeException('Real-money issuer access is prohibited from readiness operations.');
        }
    }
}
