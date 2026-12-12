<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\ExaLaunchDistributionProvider;
use App\Models\ExaLaunchDistributionRecord;
use App\Models\ExaLaunchDistributionVerification;
use App\Models\ExaLaunchProject;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class ExaLaunchAdminControlCentreTest extends TestCase
{
    use RefreshDatabase;

    public function test_exalaunch_admin_overview_requires_view_permission(): void
    {
        $admin = $this->admin('exalaunch-admin-view-', ['exalaunch.view']);
        $this->actingAs($admin, 'sanctum')
            ->getJson('/api/admin/v1/launchpad/overview')
            ->assertOk()
            ->assertJsonStructure(['data' => ['metrics', 'queues', 'capability_states']]);

        $restricted = $this->admin('exalaunch-admin-restricted-', []);
        $this->actingAs($restricted, 'sanctum')
            ->getJson('/api/admin/v1/launchpad/overview')
            ->assertForbidden();
    }

    public function test_distribution_evidence_review_is_audited_and_requires_reason(): void
    {
        $admin = $this->admin('exalaunch-admin-review-', ['exalaunch.view', 'exalaunch.distribution.review']);
        $verification = $this->pendingVerification();

        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/admin/v1/launchpad/distribution/verifications/{$verification->id}/review", [
                'decision' => 'APPROVED',
                'reason' => 'Official provider page matches the exact mint and project.',
            ])
            ->assertOk()
            ->assertJsonPath('data.status', 'APPROVED');

        $this->assertDatabaseHas('exalaunch_distribution_verifications', [
            'id' => $verification->id,
            'status' => 'APPROVED',
            'reviewed_by' => $admin->id,
        ]);
        $this->assertDatabaseHas('exalaunch_distribution_records', [
            'id' => $verification->record_id,
            'status' => $verification->requested_status,
        ]);
        $this->assertDatabaseHas('admin_logs', [
            'admin_id' => $admin->id,
            'action' => 'exalaunch.distribution.verification.reviewed',
        ]);

        $second = $this->pendingVerification();
        $this->actingAs($admin, 'sanctum')
            ->postJson("/api/admin/v1/launchpad/distribution/verifications/{$second->id}/review", [
                'decision' => 'REJECTED',
                'reason' => 'short',
            ])
            ->assertUnprocessable();
    }

    private function admin(string $prefix, array $permissions): Admin
    {
        $role = Role::query()->create(['name' => $prefix . Str::random(8)]);
        foreach ($permissions as $permissionName) {
            $permission = Permission::query()->firstOrCreate(['name' => $permissionName]);
            $role->permissions()->attach($permission->id);
        }
        return Admin::query()->create([
            'name' => 'ExaLaunch Admin',
            'email' => $prefix . Str::random(8) . '@example.test',
            'password' => 'secure-password',
            'role_id' => $role->id,
            'status' => 'active',
            'two_factor_enabled' => true,
        ]);
    }

    private function pendingVerification(): ExaLaunchDistributionVerification
    {
        $owner = User::factory()->create();
        $project = ExaLaunchProject::query()->create([
            'public_id' => (string) Str::uuid(),
            'owner_user_id' => $owner->id,
            'name' => 'Verification Project',
            'slug' => 'verification-' . Str::lower(Str::random(8)),
            'status' => 'DRAFT',
            'network' => 'SOLANA',
            'launch_mode' => 'SANDBOX',
        ]);
        $provider = ExaLaunchDistributionProvider::query()->create([
            'code' => 'TEST_' . Str::upper(Str::random(8)),
            'name' => 'Test Provider',
            'category' => 'MARKET_ANALYTICS',
            'network' => 'SOLANA',
            'integration_status' => 'MANUAL_VERIFICATION_REQUIRED',
            'verification_mode' => 'MANUAL',
        ]);
        $record = ExaLaunchDistributionRecord::query()->create([
            'public_id' => (string) Str::uuid(),
            'project_id' => $project->id,
            'provider_id' => $provider->id,
            'status' => 'UNKNOWN',
        ]);
        return ExaLaunchDistributionVerification::query()->create([
            'record_id' => $record->id,
            'requested_by' => $owner->id,
            'status' => 'PENDING',
            'requested_status' => 'DETECTED',
            'external_url' => 'https://example.test/token',
            'evidence' => ['source' => 'manual-review'],
        ]);
    }
}
