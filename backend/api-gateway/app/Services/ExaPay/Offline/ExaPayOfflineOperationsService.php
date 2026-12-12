<?php

declare(strict_types=1);

namespace App\Services\ExaPay\Offline;

use App\Models\Admin;
use App\Models\ExaPayOfflineDispute;
use App\Models\ExaPayOfflineFraudCase;
use App\Models\ExaPayOfflineMerchant;
use App\Models\ExaPayOfflineReconciliationClaim;
use App\Models\Merchant;
use App\Models\User;
use App\Services\AuditLogService;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

final class ExaPayOfflineOperationsService
{
    public function enrollMerchant(User $user, ?int $merchantRecordId, array $payload): ExaPayOfflineMerchant
    {
        $merchantRecord = $merchantRecordId
            ? Merchant::query()->whereKey($merchantRecordId)->where('user_id', $user->id)->first()
            : null;

        return DB::transaction(function () use ($user, $merchantRecord, $payload): ExaPayOfflineMerchant {
            $existing = ExaPayOfflineMerchant::query()
                ->where('user_id', $user->id)
                ->when($merchantRecord, fn ($query) => $query->where('merchant_record_id', $merchantRecord->id))
                ->lockForUpdate()
                ->first();

            $attributes = [
                'merchant_record_id' => $merchantRecord?->id,
                'user_id' => $user->id,
                'device_uuid' => isset($payload['device_uuid']) ? strtolower((string) $payload['device_uuid']) : null,
                'kyb_status' => $merchantRecord?->kyb_status ?? 'APPLIED',
                'acceptance_status' => 'DISABLED',
                'asset' => 'SIMUSDT',
                'max_transaction_minor' => (int) $payload['max_transaction_minor'],
                'max_unredeemed_exposure_minor' => (int) $payload['max_unredeemed_exposure_minor'],
                'reconciliation_deadline_hours' => (int) $payload['reconciliation_deadline_hours'],
                'metadata' => [
                    'offline_acceptance_only' => true,
                    'online_settlement' => false,
                    'real_funds_accessible' => false,
                ],
            ];
            if ($existing) {
                $existing->fill($attributes)->save();
                return $existing->fresh();
            }
            return ExaPayOfflineMerchant::query()->create([
                'offline_merchant_uuid' => (string) Str::uuid(),
                ...$attributes,
            ]);
        }, 3);
    }

    public function approveMerchant(ExaPayOfflineMerchant $merchant, Admin $admin, string $reason): ExaPayOfflineMerchant
    {
        if ($merchant->kyb_status !== 'VERIFIED') {
            throw new RuntimeException('Offline merchant acceptance requires verified existing merchant KYB.');
        }
        $merchant->acceptance_status = 'ACTIVE';
        $merchant->kyb_status = 'VERIFIED';
        $merchant->accepted_at = now();
        $merchant->suspended_at = null;
        $merchant->suspension_reason = null;
        $merchant->save();

        app(AuditLogService::class)->log((int) $merchant->user_id, 'exapay.offline.merchant.acceptance.approved', request(), [
            'offline_merchant_uuid' => $merchant->offline_merchant_uuid,
            'admin_id' => $admin->id,
            'reason' => $reason,
            'asset' => 'SIMUSDT',
            'real_funds_accessible' => false,
        ]);
        return $merchant->fresh();
    }

    public function suspendMerchant(ExaPayOfflineMerchant $merchant, Admin $admin, string $reason): ExaPayOfflineMerchant
    {
        $merchant->acceptance_status = 'SUSPENDED';
        $merchant->suspended_at = now();
        $merchant->suspension_reason = $reason;
        $merchant->save();
        app(AuditLogService::class)->log((int) $merchant->user_id, 'exapay.offline.merchant.acceptance.suspended', request(), [
            'offline_merchant_uuid' => $merchant->offline_merchant_uuid,
            'admin_id' => $admin->id,
            'reason' => $reason,
        ]);
        return $merchant->fresh();
    }

    public function acceptReceipt(ExaPayOfflineMerchant $merchant, string $claimUuid): array
    {
        if ($merchant->acceptance_status !== 'ACTIVE') {
            throw new RuntimeException('This merchant is not eligible to accept offline SIMUSDT receipts.');
        }
        if ($merchant->asset !== 'SIMUSDT') {
            throw new RuntimeException('The merchant policy does not support SIMUSDT.');
        }
        $claim = ExaPayOfflineReconciliationClaim::query()
            ->where('claim_uuid', $claimUuid)
            ->where('user_id', $merchant->user_id)
            ->first();
        if (!$claim) throw new RuntimeException('The reconciliation claim was not found for this merchant payer.');
        if (!in_array($claim->status, ['VERIFIED', 'REDEMPTION_PENDING', 'REDEEMED'], true)) {
            return [
                'acceptance_status' => 'PENDING_RECONCILIATION',
                'claim_uuid' => $claim->claim_uuid,
                'claim_status' => $claim->status,
                'online_settlement' => false,
                'real_funds_accessible' => false,
            ];
        }
        $signedEvidenceCount = $claim->evidence()->whereIn('status', ['VERIFIED', 'SUBMITTED'])->count();
        if ($signedEvidenceCount < 1) {
            throw new RuntimeException('Recipient cryptographic evidence is missing; no local acceptance was recorded.');
        }
        $amount = (int) $claim->expected_amount_minor;
        if ($amount < 1 || $amount > (int) $merchant->max_transaction_minor) {
            throw new RuntimeException('The receipt amount exceeds the merchant offline acceptance limit.');
        }
        if ((int) $merchant->unredeemed_exposure_minor + $amount > (int) $merchant->max_unredeemed_exposure_minor) {
            throw new RuntimeException('The receipt would exceed cumulative merchant unredeemed exposure.');
        }
        $status = $claim->status === 'REDEEMED'
            ? 'CONFIRMED_SIMULATED_ONLINE_SETTLEMENT'
            : ($claim->status === 'REDEMPTION_PENDING' ? 'REDEMPTION_PENDING' : 'VERIFIED_REDEMPTION_ELIGIBLE');
        if ($claim->status !== 'REDEEMED') {
            $merchant->increment('unredeemed_exposure_minor', $amount);
        }
        return [
            'acceptance_status' => $status,
            'claim_uuid' => $claim->claim_uuid,
            'amount_minor' => $amount,
            'asset' => 'SIMUSDT',
            'online_settlement' => $claim->status === 'REDEEMED',
            'real_funds_accessible' => false,
        ];
    }

    public function createDispute(ExaPayOfflineMerchant $merchant, array $payload, ?Admin $admin): ExaPayOfflineDispute
    {
        $claim = isset($payload['claim_uuid'])
            ? ExaPayOfflineReconciliationClaim::query()->where('claim_uuid', (string) $payload['claim_uuid'])->first()
            : null;
        return ExaPayOfflineDispute::query()->create([
            'dispute_uuid' => (string) Str::uuid(),
            'offline_merchant_id' => $merchant->id,
            'reconciliation_claim_id' => $claim?->id,
            'user_id' => $merchant->user_id,
            'transfer_uuid' => $payload['transfer_uuid'] ?? null,
            'dispute_type' => (string) $payload['dispute_type'],
            'severity' => (string) ($payload['severity'] ?? 'MEDIUM'),
            'status' => 'OPEN',
            'exposure_minor' => (int) ($payload['exposure_minor'] ?? 0),
            'evidence' => $payload['evidence'] ?? [],
            'created_by_admin_id' => $admin?->id,
        ]);
    }

    public function updateDispute(ExaPayOfflineDispute $dispute, Admin $admin, array $payload): ExaPayOfflineDispute
    {
        $allowed = ['OPEN', 'UNDER_REVIEW', 'EVIDENCE_REQUIRED', 'CONFIRMED_FRAUD', 'FALSE_POSITIVE', 'RESOLVED', 'ESCALATED'];
        if (!in_array((string) $payload['status'], $allowed, true)) throw new RuntimeException('Unsupported dispute status.');
        $dispute->status = (string) $payload['status'];
        $dispute->assigned_admin_id = $admin->id;
        $dispute->resolution_code = $payload['resolution_code'] ?? $dispute->resolution_code;
        if (in_array($dispute->status, ['RESOLVED', 'FALSE_POSITIVE'], true)) {
            $dispute->resolved_at = now();
        }
        $dispute->save();
        return $dispute->fresh();
    }

    public function detectConflictFraud(string $reasonCode, int $severityMinor, ?int $userId, ?int $deviceId, array $evidence): ExaPayOfflineFraudCase
    {
        $severity = $severityMinor >= 100000 ? 'CRITICAL' : ($severityMinor >= 10000 ? 'HIGH' : 'MEDIUM');
        return ExaPayOfflineFraudCase::query()->create([
            'case_uuid' => (string) Str::uuid(),
            'user_id' => $userId,
            'device_id' => $deviceId,
            'instrument_uuid' => is_string($evidence['instrument_uuid'] ?? null) ? $evidence['instrument_uuid'] : null,
            'reason_code' => $reasonCode,
            'severity' => $severity,
            'status' => 'OPEN',
            'evidence' => $evidence,
            'exposure_minor' => $severityMinor,
            'recommended_action' => 'REVIEW_SIGNATURES_AND_VALUE_LINEAGE',
            'detected_at' => now(),
        ]);
    }
}
