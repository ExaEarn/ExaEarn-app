<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\ExaLaunchProject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class ExaLaunchPublicApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_discovery_returns_only_allowlisted_token_information(): void
    {
        $owner = User::factory()->create();
        $project = ExaLaunchProject::query()->create([
            'public_id' => (string) Str::uuid(),
            'owner_user_id' => $owner->id,
            'name' => 'Public Project',
            'slug' => 'public-project',
            'status' => 'DRAFT',
            'network' => 'SOLANA',
            'launch_mode' => 'SANDBOX',
            'project_metadata' => [
                'public_description' => 'Public description',
                'public_visibility' => true,
                'private_compliance_document' => 'must-not-leak',
            ],
        ]);
        $project->token()->create([
            'public_id' => (string) Str::uuid(),
            'name' => 'Public Token',
            'symbol' => 'PUB',
            'standard' => 'SPL',
            'total_supply' => '1000000000',
            'decimals' => 9,
            'mint_address' => 'So11111111111111111111111111111111111111112',
            'status' => 'CONFIGURATION_DRAFT',
            'metadata' => ['name' => 'Public Token'],
        ]);

        $response = $this->getJson('/api/v1/public/launchpad/tokens')
            ->assertOk()
            ->assertJsonPath('data.data.0.name', 'Public Token')
            ->assertJsonPath('data.data.0.project.description', 'Public description')
            ->assertJsonMissing(['private_compliance_document']);

        $this->assertArrayNotHasKey('owner_user_id', $response->json('data.data.0.project'));
    }

    public function test_public_token_lookup_requires_exact_mint_and_returns_unknown_security_state(): void
    {
        $owner = User::factory()->create();
        $project = ExaLaunchProject::query()->create([
            'public_id' => (string) Str::uuid(),
            'owner_user_id' => $owner->id,
            'name' => 'Security Project',
            'slug' => 'security-project',
            'status' => 'DRAFT',
            'network' => 'SOLANA',
            'launch_mode' => 'SANDBOX',
            'project_metadata' => ['public_visibility' => true],
        ]);
        $project->token()->create([
            'public_id' => (string) Str::uuid(),
            'name' => 'Security Token',
            'symbol' => 'SEC',
            'standard' => 'SPL',
            'total_supply' => '1000000000',
            'decimals' => 9,
            'mint_address' => 'So11111111111111111111111111111111111111112',
            'status' => 'CONFIGURATION_DRAFT',
        ]);

        $this->getJson('/api/v1/public/launchpad/tokens/solana/So11111111111111111111111111111111111111112')
            ->assertOk()
            ->assertJsonPath('data.token.mint_address', 'So11111111111111111111111111111111111111112');

        $this->getJson('/api/v1/public/launchpad/tokens/solana/different-mint')
            ->assertNotFound();

        $this->getJson('/api/v1/public/launchpad/tokens/solana/So11111111111111111111111111111111111111112/security')
            ->assertOk()
            ->assertJsonPath('data.state', 'UNKNOWN')
            ->assertJsonPath('data.findings', []);
    }

    public function test_public_statistics_do_not_fabricate_unavailable_values(): void
    {
        $this->getJson('/api/v1/public/launchpad/statistics')
            ->assertOk()
            ->assertJsonPath('data.active_launches', 0)
            ->assertJsonPath('data.graduated_tokens', 0)
            ->assertJsonPath('data.verified_trading_volume', null);
    }

    public function test_public_pulse_returns_verified_records_without_fabricated_market_metrics(): void
    {
        $owner = User::factory()->create();
        $project = ExaLaunchProject::query()->create([
            'public_id' => (string) Str::uuid(),
            'owner_user_id' => $owner->id,
            'name' => 'Pulse Project',
            'slug' => 'pulse-project',
            'status' => 'DRAFT',
            'network' => 'SOLANA',
            'launch_mode' => 'SANDBOX',
            'project_metadata' => ['public_visibility' => true],
        ]);
        $project->token()->create([
            'public_id' => (string) Str::uuid(),
            'name' => 'Pulse Token',
            'symbol' => 'PULSE',
            'standard' => 'SPL',
            'total_supply' => '1000000000',
            'decimals' => 9,
            'mint_address' => 'So11111111111111111111111111111111111111112',
            'status' => 'CONFIGURATION_DRAFT',
        ]);

        $this->getJson('/api/v1/public/launchpad/pulse')
            ->assertOk()
            ->assertJsonPath('data.newly_launched.0.symbol', 'PULSE')
            ->assertJsonPath('data.trending', [])
            ->assertJsonPath('data.near_graduation', [])
            ->assertJsonPath('data.graduated', [])
            ->assertJsonPath('data.freshness.market_data_available', false);
    }
}
