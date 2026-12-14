<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\ExaLaunchProject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class ExaLaunchIntegrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_listing_readiness_is_owner_scoped_and_does_not_create_an_application(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $project = ExaLaunchProject::query()->create([
            'public_id' => (string) Str::uuid(),
            'owner_user_id' => $owner->id,
            'name' => 'Listing Readiness Project',
            'slug' => 'listing-readiness-project',
            'status' => 'DRAFT',
            'network' => 'SOLANA',
            'launch_mode' => 'SANDBOX',
        ]);
        $project->token()->create([
            'public_id' => (string) Str::uuid(),
            'name' => 'Listing Token',
            'symbol' => 'LIST',
            'standard' => 'SPL',
            'total_supply' => '1000000000',
            'decimals' => 9,
            'mint_address' => 'So11111111111111111111111111111111111111112',
            'status' => 'CONFIGURATION_DRAFT',
        ]);

        $this->actingAs($owner, 'sanctum')
            ->getJson("/api/exalaunch/projects/{$project->id}/listing-readiness")
            ->assertOk()
            ->assertJsonPath('data.project_public_id', $project->public_id)
            ->assertJsonPath('data.readiness.mint_verified', true)
            ->assertJsonPath('data.readiness.security_evidence', false)
            ->assertJsonPath('data.existing_application', null);

        $this->actingAs($other, 'sanctum')
            ->getJson("/api/exalaunch/projects/{$project->id}/listing-readiness")
            ->assertNotFound();

        $this->assertDatabaseCount('listing_applications', 0);
    }
}
