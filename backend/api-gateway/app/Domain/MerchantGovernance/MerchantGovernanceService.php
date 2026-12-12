<?php

declare(strict_types=1);

namespace App\Domain\MerchantGovernance;

use App\Models\User;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

final class MerchantGovernanceService
{
    public function __construct(private readonly MerchantGovernanceFeatureGate $gate) {}

    public function categories(): array
    {
        return [
            'categories' => [
                [
                    'id' => 'P2P',
                    'title' => 'Standard P2P Merchant',
                    'capabilities' => ['P2P_AD_CREATE', 'P2P_AD_EDIT', 'P2P_AD_PUBLISH', 'P2P_BUY_ORDERS', 'P2P_SELL_ORDERS'],
                    'enabled' => $this->gate->enabled('application'),
                ],
                [
                    'id' => 'EXPRESS',
                    'title' => 'Express Merchant',
                    'capabilities' => ['EXPRESS_PARTICIPATION', 'EXPRESS_AUTO_MATCHING'],
                    'enabled' => $this->gate->enabled('express'),
                ],
                [
                    'id' => 'BLOCK_TRADE',
                    'title' => 'Block Trade Merchant',
                    'capabilities' => ['BLOCK_TRADE_AD_CREATE', 'BLOCK_TRADE_EXECUTION', 'BLOCK_TRADE_RFQ_RESPONSE'],
                    'enabled' => $this->gate->enabled('block_trade'),
                ],
                [
                    'id' => 'INSTITUTIONAL',
                    'title' => 'Institutional Merchant',
                    'capabilities' => ['INSTITUTIONAL_SETTLEMENT', 'BLOCK_TRADE_EXECUTION', 'BLOCK_TRADE_RFQ_RESPONSE'],
                    'enabled' => $this->gate->enabled('institutional'),
                ],
                [
                    'id' => 'EXTERNAL_PROVIDER',
                    'title' => 'External Liquidity Provider',
                    'capabilities' => ['EXTERNAL_LIQUIDITY_PROVIDER', 'INSTITUTIONAL_SETTLEMENT'],
                    'enabled' => $this->gate->enabled('external_provider'),
                ],
            ],
            'collateral_enabled' => $this->gate->enabled('collateral'),
        ];
    }

    public function profile(User $user): array
    {
        $identity = DB::table('merchant_governance_identities')->where('user_id', $user->id)->first();
        if (! $identity) {
            return [
                'has_identity' => false,
                'lifecycle_status' => 'NOT_APPLIED',
                'classification' => null,
                'capabilities' => [],
            ];
        }

        $capabilities = DB::table('merchant_governance_capabilities')
            ->where('identity_id', $identity->id)
            ->where('status', 'APPROVED')
            ->whereNull('revoked_at')
            ->pluck('capability')
            ->values()
            ->all();

        return [
            'has_identity' => true,
            'merchant_uuid' => $identity->merchant_uuid,
            'classification' => $identity->classification,
            'verification_status' => $identity->verification_status,
            'risk_classification' => $identity->risk_classification,
            'financial_status' => $identity->financial_status,
            'collateral_status' => $identity->collateral_status,
            'lifecycle_status' => $identity->lifecycle_status,
            'approved_at' => $identity->approved_at,
            'last_review_at' => $identity->last_review_at,
            'next_review_at' => $identity->next_review_at,
            'capabilities' => $capabilities,
        ];
    }

    public function eligibility(User $user, string $category): array
    {
        $category = strtoupper($category);
        $this->assertCategoryExists($category);
        $policy = (array) config("merchant_governance.policies.{$category}", []);

        $accountAge = $user->created_at ? max(0, (int) $user->created_at->diffInDays(now())) : 0;
        $profile = DB::table('p2p_merchant_profiles')->where('user_id', $user->id)->first();
        $completed = $profile ? (int) $profile->completed_orders : 0;
        $completionRate = $profile ? (float) $profile->completion_rate : 0.0;
        $disputeRate = $profile ? (float) $profile->dispute_rate : 0.0;

        $requirements = [
            $this->requirement('EMAIL_VERIFIED', 'Verified email', 'Email verification is required.', (bool) $user->email_verified_at, 'EMAIL_VERIFICATION', 'PENDING_VERIFICATION', 'not_satisfied'),
            $this->requirement('KYC_VERIFIED', 'Identity verification', 'Complete KYC before merchant activation.', (bool) $user->kyc_verified_at, 'KYC', 'ACTION_REQUIRED', 'not_satisfied'),
            $this->requirement('ACCOUNT_STANDING', 'Acceptable account standing', 'The account must be active and not restricted.', in_array(strtoupper((string) $user->account_status), ['ACTIVE', 'FULLY_ACTIVE'], true), 'ACCOUNT_SUPPORT', 'ACTION_REQUIRED', 'not_satisfied'),
            $this->requirement('ACCOUNT_AGE', 'Minimum account age', 'Minimum account age in days.', $accountAge >= (int) ($policy['minimum_account_age_days'] ?? 0), 'ACCOUNT_HISTORY', 'ACTION_REQUIRED', 'not_satisfied', (int) ($policy['minimum_account_age_days'] ?? 0), $accountAge),
            $this->requirement('COMPLETED_ORDERS', 'Minimum completed orders', 'Minimum completed P2P orders.', $completed >= (int) ($policy['minimum_completed_orders'] ?? 0), 'P2P_HISTORY', 'ACTION_REQUIRED', 'not_satisfied', (int) ($policy['minimum_completed_orders'] ?? 0), $completed),
            $this->requirement('COMPLETION_RATE', 'Minimum completion rate', 'Minimum historical completion rate.', $completionRate >= (float) ($policy['minimum_completion_rate'] ?? 0), 'P2P_HISTORY', 'ACTION_REQUIRED', 'not_satisfied', (float) ($policy['minimum_completion_rate'] ?? 0), $completionRate),
            $this->requirement('DISPUTE_RATE', 'Maximum dispute rate', 'Historical dispute rate must remain acceptable.', $disputeRate <= (float) ($policy['maximum_dispute_rate'] ?? 100), 'P2P_RISK', 'UNDER_REVIEW', 'not_satisfied', (float) ($policy['maximum_dispute_rate'] ?? 100), $disputeRate),
        ];

        if (($policy['requires_kyb'] ?? false) === true) {
            $institution = DB::table('institutional_accounts')
                ->where('master_user_id', $user->id)
                ->where('kyb_status', 'APPROVED')
                ->where('status', 'ACTIVE')
                ->exists();
            $requirements[] = $this->requirement('KYB_VERIFIED', 'Corporate KYB', 'Corporate KYB and authorized representative verification are required.', $institution, 'KYB', 'ACTION_REQUIRED', 'not_satisfied');
        } else {
            $requirements[] = [
                'id' => 'KYB_VERIFIED',
                'title' => 'Corporate KYB',
                'description' => 'Not required for this merchant category.',
                'status' => 'NOT_APPLICABLE',
                'mandatory' => false,
                'corrective_action' => null,
                'verification_source' => 'POLICY',
                'assessed_at' => now()->toISOString(),
            ];
        }

        $overall = collect($requirements)->every(fn (array $item): bool => in_array($item['status'], ['SATISFIED', 'NOT_APPLICABLE'], true));

        return [
            'category' => $category,
            'eligible' => $overall,
            'policy_status' => $this->gate->enabled('application') ? 'CONFIGURED' : 'DISABLED',
            'requirements' => $requirements,
            'assessed_at' => now()->toISOString(),
        ];
    }

    public function applications(User $user): array
    {
        return DB::table('merchant_governance_applications')
            ->where('user_id', $user->id)
            ->orderByDesc('id')
            ->get()
            ->map(fn ($row): array => $this->serializeApplication($row))
            ->values()
            ->all();
    }

    public function application(User $user, string $applicationUuid): array
    {
        $row = DB::table('merchant_governance_applications')
            ->where('application_uuid', $applicationUuid)
            ->where('user_id', $user->id)
            ->first();
        if (! $row) {
            throw new MerchantGovernanceException('APPLICATION_NOT_FOUND', 'Merchant application was not found.', 404);
        }
        return $this->serializeApplication($row);
    }

    public function createApplication(User $user, array $payload, string $idempotencyKey): array
    {
        $this->assertIdempotencyKey($idempotencyKey);
        $category = strtoupper((string) ($payload['category'] ?? ''));
        $this->assertCategoryEnabled($category);
        $hash = $this->requestHash(['category' => $category, 'payload' => $payload]);

        $result = DB::transaction(function () use ($user, $category, $payload, $idempotencyKey, $hash): array {
            $existing = $this->runIdempotent($user, $idempotencyKey, 'APPLICATION_CREATE', $hash, function () use ($user, $category, $payload): array {
                $active = DB::table('merchant_governance_applications')
                    ->where('user_id', $user->id)
                    ->where('category', $category)
                    ->whereNotIn('state', ['CLOSED', 'REJECTED', 'CANCELLED'])
                    ->exists();
                if ($active) {
                    throw new MerchantGovernanceException('ACTIVE_APPLICATION_EXISTS', 'An active merchant application already exists for this category.', 409);
                }

                $eligibility = $this->eligibility($user, $category);
                $applicationUuid = (string) Str::uuid();
                $applicationId = DB::table('merchant_governance_applications')->insertGetId([
                    'application_uuid' => $applicationUuid,
                    'user_id' => $user->id,
                    'identity_id' => null,
                    'policy_id' => null,
                    'category' => $category,
                    'application_type' => strtoupper((string) ($payload['application_type'] ?? 'INDIVIDUAL')),
                    'state' => 'DRAFT',
                    'payload' => json_encode($payload, JSON_THROW_ON_ERROR),
                    'eligibility_snapshot' => json_encode($eligibility, JSON_THROW_ON_ERROR),
                    'document_status' => json_encode(['status' => 'NOT_STARTED'], JSON_THROW_ON_ERROR),
                    'metadata' => json_encode(['source' => 'SELF_SERVICE'], JSON_THROW_ON_ERROR),
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
                $this->recordAudit($user->id, $applicationId, null, 'APPLICATION_CREATED', 'merchant_application', $applicationId, null, ['state' => 'DRAFT']);

                return ['application_uuid' => $applicationUuid];
            });
            return $existing;
        });

        return $this->application($user, (string) $result['application_uuid']);
    }

    public function updateApplication(User $user, string $applicationUuid, array $payload, string $idempotencyKey): array
    {
        $this->assertIdempotencyKey($idempotencyKey);
        $hash = $this->requestHash($payload);

        return DB::transaction(function () use ($user, $applicationUuid, $payload, $idempotencyKey, $hash): array {
            $application = DB::table('merchant_governance_applications')
                ->where('application_uuid', $applicationUuid)
                ->where('user_id', $user->id)
                ->lockForUpdate()
                ->first();
            if (! $application) {
                throw new MerchantGovernanceException('APPLICATION_NOT_FOUND', 'Merchant application was not found.', 404);
            }
            if ((string) $application->state !== 'DRAFT') {
                throw new MerchantGovernanceException('APPLICATION_NOT_EDITABLE', 'Only draft applications can be updated.', 409);
            }

            $this->runIdempotent($user, $idempotencyKey, 'APPLICATION_UPDATE', $hash, function () use ($application, $payload): array {
                $previous = json_decode((string) $application->payload, true);
                DB::table('merchant_governance_applications')->where('id', $application->id)->update([
                    'payload' => json_encode(array_merge((array) $previous, $payload), JSON_THROW_ON_ERROR),
                    'updated_at' => now(),
                ]);
                $this->recordAudit($application->user_id, (int) $application->id, null, 'APPLICATION_UPDATED', 'merchant_application', (int) $application->id, ['payload' => $previous], ['payload' => array_merge((array) $previous, $payload)]);
                return ['application_uuid' => $application->application_uuid];
            });

            return $this->application($user, $applicationUuid);
        });
    }

    public function submitApplication(User $user, string $applicationUuid, string $idempotencyKey): array
    {
        $this->assertIdempotencyKey($idempotencyKey);
        $hash = hash('sha256', $applicationUuid);

        return DB::transaction(function () use ($user, $applicationUuid, $idempotencyKey, $hash): array {
            $application = DB::table('merchant_governance_applications')
                ->where('application_uuid', $applicationUuid)
                ->where('user_id', $user->id)
                ->lockForUpdate()
                ->first();
            if (! $application) {
                throw new MerchantGovernanceException('APPLICATION_NOT_FOUND', 'Merchant application was not found.', 404);
            }
            if ((string) $application->state !== 'DRAFT') {
                throw new MerchantGovernanceException('APPLICATION_NOT_SUBMITTABLE', 'This application cannot be submitted.', 409);
            }

            $eligibility = $this->eligibility($user, (string) $application->category);
            if (! (bool) $eligibility['eligible']) {
                throw new MerchantGovernanceException('MERCHANT_ELIGIBILITY_REQUIRED', 'The account does not satisfy every mandatory eligibility requirement.', 403, [
                    'requirements' => $eligibility['requirements'],
                ]);
            }

            $this->runIdempotent($user, $idempotencyKey, 'APPLICATION_SUBMIT', $hash, function () use ($application): array {
                DB::table('merchant_governance_applications')->where('id', $application->id)->update([
                    'state' => 'SUBMITTED',
                    'submitted_at' => now(),
                    'updated_at' => now(),
                ]);
                $this->recordAudit($application->user_id, (int) $application->id, null, 'APPLICATION_SUBMITTED', 'merchant_application', (int) $application->id, ['state' => 'DRAFT'], ['state' => 'SUBMITTED']);
                return ['application_uuid' => $application->application_uuid];
            });

            return $this->application($user, $applicationUuid);
        });
    }

    public function uploadDocument(User $user, string $applicationUuid, string $documentType, UploadedFile $file): array
    {
        if (! in_array(strtolower((string) $file->getMimeType()), ['application/pdf', 'image/jpeg', 'image/png'], true)) {
            throw new MerchantGovernanceException('DOCUMENT_TYPE_NOT_ALLOWED', 'Only PDF, JPEG and PNG documents are accepted.', 422);
        }
        if ($file->getSize() > 10 * 1024 * 1024) {
            throw new MerchantGovernanceException('DOCUMENT_TOO_LARGE', 'Document size must not exceed 10 MB.', 422);
        }

        return DB::transaction(function () use ($user, $applicationUuid, $documentType, $file): array {
            $application = DB::table('merchant_governance_applications')
                ->where('application_uuid', $applicationUuid)
                ->where('user_id', $user->id)
                ->lockForUpdate()
                ->first();
            if (! $application) {
                throw new MerchantGovernanceException('APPLICATION_NOT_FOUND', 'Merchant application was not found.', 404);
            }
            if ((string) $application->state !== 'DRAFT') {
                throw new MerchantGovernanceException('DOCUMENT_UPLOAD_NOT_ALLOWED', 'Documents can only be uploaded for draft applications.', 409);
            }

            $path = $file->store("private/merchant-governance/{$application->id}", 'local');
            $documentUuid = (string) Str::uuid();
            $documentId = DB::table('merchant_governance_documents')->insertGetId([
                'document_uuid' => $documentUuid,
                'application_id' => $application->id,
                'uploaded_by' => $user->id,
                'document_type' => strtoupper(trim($documentType)),
                'storage_disk' => 'local',
                'storage_path' => $path,
                'original_name' => $file->getClientOriginalName(),
                'mime_type' => (string) $file->getMimeType(),
                'size_bytes' => (int) $file->getSize(),
                'sha256' => hash_file('sha256', $file->getRealPath()) ?: hash('sha256', ''),
                'review_status' => 'PENDING',
                'metadata' => json_encode(['sensitive_document' => true], JSON_THROW_ON_ERROR),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $this->recordAudit($user->id, (int) $application->id, null, 'DOCUMENT_SUBMITTED', 'merchant_document', $documentId, null, ['document_type' => strtoupper(trim($documentType)), 'review_status' => 'PENDING']);

            return [
                'document_uuid' => $documentUuid,
                'document_type' => strtoupper(trim($documentType)),
                'review_status' => 'PENDING',
            ];
        });
    }

    public function recommendApplication(User $actor, string $applicationUuid, string $reason): array
    {
        return DB::transaction(function () use ($actor, $applicationUuid, $reason): array {
            $application = DB::table('merchant_governance_applications')->where('application_uuid', $applicationUuid)->lockForUpdate()->first();
            if (! $application || ! in_array((string) $application->state, ['SUBMITTED', 'UNDER_REVIEW'], true)) {
                throw new MerchantGovernanceException('APPLICATION_NOT_REVIEWABLE', 'Application is not in a reviewable state.', 409);
            }
            DB::table('merchant_governance_applications')->where('id', $application->id)->update([
                'state' => 'APPROVAL_PENDING',
                'recommended_by' => $actor->id,
                'review_started_at' => $application->review_started_at ?? now(),
                'metadata' => json_encode(['recommendation_reason' => $reason], JSON_THROW_ON_ERROR),
                'updated_at' => now(),
            ]);
            $this->recordAudit($actor->id, (int) $application->id, null, 'APPLICATION_RECOMMENDED', 'merchant_application', (int) $application->id, ['state' => $application->state], ['state' => 'APPROVAL_PENDING']);
            return ['application_uuid' => $applicationUuid, 'state' => 'APPROVAL_PENDING'];
        });
    }

    public function activateApplication(User $actor, string $applicationUuid, string $reason): array
    {
        return DB::transaction(function () use ($actor, $applicationUuid, $reason): array {
            $application = DB::table('merchant_governance_applications')->where('application_uuid', $applicationUuid)->lockForUpdate()->first();
            if (! $application || (string) $application->state !== 'APPROVAL_PENDING') {
                throw new MerchantGovernanceException('APPLICATION_NOT_APPROVAL_PENDING', 'Application is not awaiting final approval.', 409);
            }
            if ($application->recommended_by && (int) $application->recommended_by === $actor->id) {
                throw new MerchantGovernanceException('DUAL_APPROVAL_REQUIRED', 'The final approver must differ from the recommender.', 403);
            }

            $identityId = $application->identity_id
                ? (int) $application->identity_id
                : DB::table('merchant_governance_identities')->where('user_id', $application->user_id)->value('id');

            if (! $identityId) {
                $identityId = DB::table('merchant_governance_identities')->insertGetId([
                    'merchant_uuid' => (string) Str::uuid(),
                    'user_id' => $application->user_id,
                    'institution_id' => null,
                    'display_name' => trim((string) data_get(json_decode((string) $application->payload, true), 'display_name', 'ExaEarn Merchant')),
                    'classification' => $application->category,
                    'verification_status' => 'VERIFIED',
                    'risk_classification' => 'MEDIUM',
                    'financial_status' => 'NOT_VERIFIED',
                    'collateral_status' => 'NOT_REQUIRED',
                    'lifecycle_status' => 'ACTIVE',
                    'approved_at' => now(),
                    'last_review_at' => now(),
                    'next_review_at' => now()->addMonths(6),
                    'supported_jurisdictions' => json_encode([], JSON_THROW_ON_ERROR),
                    'metadata' => json_encode(['source' => 'MERCHANT_APPLICATION'], JSON_THROW_ON_ERROR),
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            $policy = (array) config("merchant_governance.policies.{$application->category}", []);
            foreach ((array) ($policy['approved_capabilities'] ?? []) as $capability) {
                DB::table('merchant_governance_capabilities')->updateOrInsert(
                    ['identity_id' => $identityId, 'capability' => $capability],
                    ['status' => 'APPROVED', 'approved_by' => $actor->id, 'approved_at' => now(), 'revoked_at' => null, 'limits' => null, 'created_at' => now(), 'updated_at' => now()]
                );
            }

            DB::table('merchant_governance_applications')->where('id', $application->id)->update([
                'identity_id' => $identityId,
                'state' => 'ACTIVE',
                'approved_at' => now(),
                'activated_at' => now(),
                'approved_by' => $actor->id,
                'metadata' => json_encode(array_merge((array) json_decode((string) $application->metadata, true), ['approval_reason' => $reason]), JSON_THROW_ON_ERROR),
                'updated_at' => now(),
            ]);

            if ((string) $application->category === 'P2P') {
                DB::table('p2p_merchant_profiles')->updateOrInsert(
                    ['user_id' => $application->user_id],
                    [
                        'merchant_uuid' => (string) Str::uuid(),
                        'display_name' => trim((string) data_get(json_decode((string) $application->payload, true), 'display_name', 'ExaEarn Merchant')),
                        'state' => 'active',
                        'tier' => 'standard',
                        'approved_at' => now(),
                        'restricted_at' => null,
                        'updated_at' => now(),
                        'created_at' => now(),
                    ]
                );
            }

            $this->recordAudit($actor->id, (int) $application->id, $identityId, 'APPLICATION_ACTIVATED', 'merchant_application', (int) $application->id, ['state' => 'APPROVAL_PENDING'], ['state' => 'ACTIVE']);
            return ['application_uuid' => $applicationUuid, 'state' => 'ACTIVE', 'merchant_identity_id' => $identityId];
        });
    }

    public function suspendIdentity(User $actor, string $merchantUuid, string $reason): array
    {
        return DB::transaction(function () use ($actor, $merchantUuid, $reason): array {
            $identity = DB::table('merchant_governance_identities')->where('merchant_uuid', $merchantUuid)->lockForUpdate()->first();
            if (! $identity) {
                throw new MerchantGovernanceException('MERCHANT_NOT_FOUND', 'Merchant identity was not found.', 404);
            }
            DB::table('merchant_governance_identities')->where('id', $identity->id)->update([
                'lifecycle_status' => 'SUSPENDED',
                'metadata' => json_encode(['suspension_reason' => $reason], JSON_THROW_ON_ERROR),
                'updated_at' => now(),
            ]);
            DB::table('merchant_governance_capabilities')->where('identity_id', $identity->id)->update([
                'status' => 'REVOKED',
                'revoked_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('p2p_merchant_profiles')->where('user_id', $identity->user_id)->update(['restricted_at' => now(), 'updated_at' => now()]);
            $this->recordAudit($actor->id, null, (int) $identity->id, 'MERCHANT_SUSPENDED', 'merchant_identity', (int) $identity->id, ['lifecycle_status' => $identity->lifecycle_status], ['lifecycle_status' => 'SUSPENDED']);
            return ['merchant_uuid' => $merchantUuid, 'lifecycle_status' => 'SUSPENDED'];
        });
    }

    public function hasCapability(User $user, string $capability): bool
    {
        $identity = DB::table('merchant_governance_identities')
            ->where('user_id', $user->id)
            ->where('lifecycle_status', 'ACTIVE')
            ->first();
        if (! $identity) {
            return false;
        }
        return DB::table('merchant_governance_capabilities')
            ->where('identity_id', $identity->id)
            ->where('capability', $capability)
            ->where('status', 'APPROVED')
            ->whereNull('revoked_at')
            ->exists();
    }

    private function requirement(
        string $id,
        string $title,
        string $description,
        bool $satisfied,
        string $source,
        string $unsatisfiedStatus,
        string $sourceStatus,
        float|int|null $requiredValue = null,
        float|int|null $currentValue = null,
    ): array {
        $status = $satisfied ? 'SATISFIED' : match ($unsatisfiedStatus) {
            'PENDING_VERIFICATION' => 'PENDING_VERIFICATION',
            'UNDER_REVIEW' => 'UNDER_REVIEW',
            'ACTION_REQUIRED' => 'ACTION_REQUIRED',
            default => 'NOT_SATISFIED',
        };
        $result = [
            'id' => $id,
            'title' => $title,
            'description' => $description,
            'status' => $status,
            'mandatory' => true,
            'corrective_action' => $satisfied ? null : match ($source) {
                'EMAIL_VERIFICATION' => 'VERIFY_EMAIL',
                'KYC' => 'COMPLETE_KYC',
                'KYB' => 'COMPLETE_KYB',
                'P2P_HISTORY', 'P2P_RISK' => 'IMPROVE_MERCHANT_HISTORY',
                'ACCOUNT_SUPPORT' => 'CONTACT_SUPPORT',
                default => 'COMPLETE_VERIFICATION',
            },
            'verification_source' => $source,
            'assessed_at' => now()->toISOString(),
        ];
        if ($requiredValue !== null) {
            $result['required_value'] = $requiredValue;
        }
        if ($currentValue !== null) {
            $result['current_value'] = $currentValue;
        }
        return $result;
    }

    private function assertCategoryExists(string $category): void
    {
        if (! array_key_exists($category, (array) config('merchant_governance.policies', []))) {
            throw new MerchantGovernanceException('CATEGORY_NOT_FOUND', 'Merchant category was not found.', 404);
        }
    }

    private function assertCategoryEnabled(string $category): void
    {
        $this->assertCategoryExists($category);
        $capability = match ($category) {
            'EXPRESS' => 'express',
            'BLOCK_TRADE' => 'block_trade',
            'INSTITUTIONAL' => 'institutional',
            'EXTERNAL_PROVIDER' => 'external_provider',
            default => 'application',
        };
        if (! $this->gate->enabled($capability)) {
            throw new MerchantGovernanceException('MERCHANT_CATEGORY_DISABLED', 'This merchant category is not enabled.', 503);
        }
    }

    private function serializeApplication(object $row): array
    {
        return [
            'application_uuid' => $row->application_uuid,
            'category' => $row->category,
            'application_type' => $row->application_type,
            'state' => $row->state,
            'payload' => json_decode((string) $row->payload, true) ?: [],
            'eligibility_snapshot' => json_decode((string) $row->eligibility_snapshot, true) ?: [],
            'document_status' => json_decode((string) $row->document_status, true) ?: [],
            'submitted_at' => $row->submitted_at,
            'approved_at' => $row->approved_at,
            'activated_at' => $row->activated_at,
            'created_at' => $row->created_at,
            'updated_at' => $row->updated_at,
        ];
    }

    private function assertIdempotencyKey(string $key): void
    {
        if (! preg_match('/^[A-Za-z0-9._:-]{8,160}$/', $key)) {
            throw new MerchantGovernanceException('IDEMPOTENCY_KEY_REQUIRED', 'A valid Idempotency-Key header is required.', 422);
        }
    }

    private function requestHash(array $payload): string
    {
        ksort($payload);
        return hash('sha256', json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR));
    }

    private function runIdempotent(User $user, string $key, string $operation, string $hash, callable $callback): array
    {
        $existing = DB::table('merchant_governance_idempotency')
            ->where('user_id', $user->id)
            ->where('idempotency_key', $key)
            ->lockForUpdate()
            ->first();
        if ($existing) {
            if ($existing->operation !== $operation || $existing->request_hash !== $hash) {
                throw new MerchantGovernanceException('IDEMPOTENCY_CONFLICT', 'Idempotency key is already used for a different operation or payload.', 409);
            }
            if ($existing->status === 'COMPLETED' && $existing->response_snapshot) {
                return (array) json_decode((string) $existing->response_snapshot, true);
            }
        }

        $id = $existing ? (int) $existing->id : DB::table('merchant_governance_idempotency')->insertGetId([
            'user_id' => $user->id,
            'idempotency_key' => $key,
            'operation' => $operation,
            'request_hash' => $hash,
            'status' => 'PROCESSING',
            'response_snapshot' => null,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $result = $callback();
        DB::table('merchant_governance_idempotency')->where('id', $id)->update([
            'status' => 'COMPLETED',
            'response_snapshot' => json_encode($result, JSON_THROW_ON_ERROR),
            'updated_at' => now(),
        ]);
        return $result;
    }

    private function recordAudit(?int $actorId, ?int $applicationId, ?int $identityId, string $action, string $entityType, int $entityId, mixed $previous, mixed $next): void
    {
        DB::table('merchant_governance_audit_events')->insert([
            'event_uuid' => (string) Str::uuid(),
            'actor_user_id' => $actorId,
            'application_id' => $applicationId,
            'identity_id' => $identityId,
            'action' => $action,
            'entity_type' => $entityType,
            'entity_id' => $entityId,
            'previous_state' => $previous === null ? null : json_encode($previous, JSON_THROW_ON_ERROR),
            'new_state' => $next === null ? null : json_encode($next, JSON_THROW_ON_ERROR),
            'correlation_reference' => 'merchant-governance:' . (string) Str::uuid(),
            'metadata' => json_encode(['source' => 'MERCHANT_GOVERNANCE'], JSON_THROW_ON_ERROR),
            'occurred_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }
}
