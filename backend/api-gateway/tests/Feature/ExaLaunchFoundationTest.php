<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\ExaLaunchProject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ExaLaunchFoundationTest extends TestCase
{
    use RefreshDatabase;

    public function test_capabilities_report_disabled_deployment_without_fake_success(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->getJson('/api/exalaunch/capabilities')
            ->assertOk()
            ->assertJsonPath('data.deployment_enabled', false)
            ->assertJsonPath('data.sandbox_enabled', true)
            ->assertJsonPath('data.public_discovery_enabled', false);
    }

    public function test_project_and_allocations_are_persisted_with_decimal_reconciliation(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/exalaunch/projects', [
            'name' => 'Example Launch',
            'symbol' => 'EXAMPLE',
            'description' => 'A sandbox project.',
            'network' => 'SOLANA',
            'mode' => 'SANDBOX',
            'supply' => '1000000000',
            'decimals' => 9,
            'allocations' => [
                ['name' => 'Community', 'percentage' => '60'],
                ['name' => 'Liquidity', 'percentage' => '40'],
            ],
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.status', 'DRAFT')
            ->assertJsonPath('data.token.status', 'CONFIGURATION_DRAFT')
            ->assertJsonCount(2, 'data.token.allocations');
        $this->assertDatabaseHas('exalaunch_projects', ['owner_user_id' => $user->id, 'network' => 'SOLANA']);
        $this->assertDatabaseHas('exalaunch_allocations', ['name' => 'Community', 'quantity' => '600000000.000000000000000000']);
    }

    public function test_invalid_allocations_are_rejected(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/exalaunch/projects', [
            'name' => 'Invalid Launch',
            'symbol' => 'INVALID',
            'network' => 'SOLANA',
            'mode' => 'SANDBOX',
            'supply' => '1000',
            'allocations' => [
                ['name' => 'Community', 'percentage' => '60'],
                ['name' => 'Liquidity', 'percentage' => '30'],
            ],
        ])->assertStatus(422)
            ->assertJsonFragment(['message' => 'Token allocations must reconcile to 100%.']);
    }

    public function test_sandbox_preview_never_returns_a_mint_or_transaction(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/exalaunch/sandbox/preview', [
            'name' => 'Sandbox Launch',
            'symbol' => 'SANDBOX',
            'network' => 'SOLANA',
            'mode' => 'SANDBOX',
            'supply' => '1000',
            'allocations' => [
                ['name' => 'Community', 'percentage' => '100'],
            ],
        ])->assertOk()
            ->assertJsonPath('data.environment', 'LOCAL_SANDBOX')
            ->assertJsonPath('data.deployment_executed', false)
            ->assertJsonPath('data.mint_address', null)
            ->assertJsonPath('data.transaction_signature', null);
    }

    public function test_production_launch_request_fails_closed(): void
    {
        $user = User::factory()->create();
        $project = ExaLaunchProject::query()->create([
            'public_id' => 'b09f0fe5-d56d-4b15-a60a-42d78847946f',
            'owner_user_id' => $user->id,
            'name' => 'Blocked Launch',
            'slug' => 'blocked-launch',
            'status' => 'DRAFT',
            'network' => 'SOLANA',
            'launch_mode' => 'SANDBOX',
        ]);

        $this->actingAs($user)
            ->withHeader('Idempotency-Key', 'blocked-launch-1')
            ->postJson("/api/exalaunch/projects/{$project->id}/launch", [
                'provider' => 'EXAEARN_SANDBOX',
                'configuration' => [],
            ])
            ->assertStatus(422)
            ->assertJsonFragment(['message' => 'ExaLaunch deployment is not enabled.']);
    }
}
