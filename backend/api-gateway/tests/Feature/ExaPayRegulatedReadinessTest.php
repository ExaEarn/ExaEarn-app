<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\ExaPayPilotApproval;
use App\Models\ExaPayRegulatedIssuer;
use App\Models\Permission;
use App\Models\Role;
use App\Services\ExaPay\Offline\OfflineValueIssuer;
use App\Services\RecentAuthenticationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Mockery;
use Tests\TestCase;

final class ExaPayRegulatedReadinessTest extends TestCase
{
    use RefreshDatabase;

    public function test_mock_issuer_never_authorizes_real_money_issue(): void
    {
        $issuer = app(OfflineValueIssuer::class);
        $status = $issuer->authorizationStatus();
        $this->assertFalse($status['real_money_accessible']);

        $this->expectException(\RuntimeException::class);
        $issuer->assertIssueAllowed('SIMUSDT', 100);
    }

    public function test_readiness_and_pilot_activation_fail_closed(): void
    {
        $role = Role::query()->create(['name' => 'exapay_readiness_test']);
        $view = Permission::query()->firstOrCreate(['name' => 'exapay.offline.view']);
        $manage = Permission::query()->firstOrCreate(['name' => 'exapay.offline.manage']);
        $role->permissions()->attach([$view->id, $manage->id]);
        $admin = Admin::query()->create([
            'name' => 'Readiness Admin',
            'email' => Str::uuid().'@example.test',
            'password' => 'test-only-password',
            'role_id' => $role->id,
            'status' => 'active',
            'two_factor_enabled' => true,
        ]);

        $this->actingAs($admin, 'sanctum')
            ->getJson('/api/admin/exapay/offline/readiness')
            ->assertOk()
            ->assertJsonPath('data.real_money_activation', 'BLOCKED');

        $recentAuth = Mockery::mock(RecentAuthenticationService::class);
        $recentAuth->shouldReceive('isRecent')->once()->andReturn(true);
        $this->app->instance(RecentAuthenticationService::class, $recentAuth);

        $response = $this->actingAs($admin, 'sanctum')
            ->postJson('/api/admin/exapay/offline/readiness/pilots', [
                'scope' => 'bounded simulation only',
                'maximum_exposure_minor' => 10000,
                'transaction_limit_minor' => 1000,
                'pilot_duration_days' => 30,
                'status' => 'NOT_STARTED',
                'evidence_references' => [],
            ])
            ->assertStatus(201);

        $pilotUuid = $response->json('data.pilot_uuid');
        $pilot = ExaPayPilotApproval::query()->where('pilot_uuid', $pilotUuid)->firstOrFail();
        $this->assertNotSame('VERIFIED', $pilot->status);
    }

    public function test_hardware_pilot_eligible_is_rejected_by_api(): void
    {
        $role = Role::query()->create(['name' => 'exapay_hardware_test']);
        $manage = Permission::query()->firstOrCreate(['name' => 'exapay.offline.manage']);
        $role->permissions()->attach($manage->id);
        $admin = Admin::query()->create([
            'name' => 'Hardware Admin',
            'email' => Str::uuid().'@example.test',
            'password' => 'test-only-password',
            'role_id' => $role->id,
            'status' => 'active',
            'two_factor_enabled' => true,
        ]);

        $recentAuth = Mockery::mock(RecentAuthenticationService::class);
        $recentAuth->shouldReceive('isRecent')->once()->andReturn(true);
        $this->app->instance(RecentAuthenticationService::class, $recentAuth);

        $this->actingAs($admin, 'sanctum')
            ->postJson('/api/admin/exapay/offline/readiness/hardware', [
                'device_family' => 'TEST_CARD',
                'hardware_version' => '1',
                'state' => 'PILOT_ELIGIBLE',
            ])
            ->assertConflict()
            ->assertJsonPath('error_code', 'hardware_eligibility_rejected');
    }
}
