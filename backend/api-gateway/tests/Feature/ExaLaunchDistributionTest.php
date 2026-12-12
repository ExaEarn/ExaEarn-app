<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\ExaLaunchProject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

class ExaLaunchDistributionTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
    }

    public function test_provider_registry_is_unverified_and_manual(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->getJson('/api/exalaunch/distribution/providers')->assertOk();
        $dex = collect($response->json('data'))->firstWhere('code', 'DEXSCREENER');
        $this->assertSame('CONFIGURED', $dex['integration_status']);
        $this->assertSame('MANUAL', $dex['verification_mode']);
    }

    public function test_dex_screener_sync_requires_exact_mint_match_and_caches_normalized_data(): void
    {
        $user = User::factory()->create();
        $project = $this->projectWithMint($user, 'So11111111111111111111111111111111111111112');
        Http::fake([
            'https://api.dexscreener.com/latest/dex/tokens/*' => Http::response([
                'pairs' => [
                    [
                        'chainId' => 'solana',
                        'pairAddress' => 'pair-1',
                        'url' => 'https://dexscreener.com/solana/pair-1',
                        'baseToken' => ['address' => 'So11111111111111111111111111111111111111112'],
                        'quoteToken' => ['address' => 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'],
                        'priceUsd' => '55.123',
                        'liquidity' => ['usd' => 1000],
                        'volume' => ['h24' => 2000],
                        'marketCap' => 3000,
                        'fdv' => 4000,
                        'txns' => ['h24' => ['buys' => 7, 'sells' => 3]],
                        'pairCreatedAt' => 1700000000000,
                    ],
                ],
            ], 200),
        ]);

        $this->actingAs($user)
            ->postJson("/api/exalaunch/projects/{$project->id}/distribution/DEXSCREENER/sync")
            ->assertOk()
            ->assertJsonPath('data.token_visibility_status', 'MARKET_DETECTED')
            ->assertJsonPath('data.price_usd', '55.123000000000000000');

        Http::assertSentCount(1);
    }

    public function test_dex_screener_rejects_pairs_that_do_not_reference_requested_mint(): void
    {
        $user = User::factory()->create();
        $project = $this->projectWithMint($user, 'So11111111111111111111111111111111111111112');
        Http::fake([
            'https://api.dexscreener.com/latest/dex/tokens/*' => Http::response([
                'pairs' => [[
                    'chainId' => 'solana',
                    'baseToken' => ['address' => 'DifferentMint1111111111111111111111111111111'],
                    'quoteToken' => ['address' => 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'],
                ]],
            ], 200),
        ]);

        $this->actingAs($user)
            ->postJson("/api/exalaunch/projects/{$project->id}/distribution/DEXSCREENER/sync")
            ->assertOk()
            ->assertJsonPath('data.token_visibility_status', 'NOT_DETECTED');
    }

    public function test_birdeye_reports_credentials_required_without_fabricated_success(): void
    {
        config()->set('exalaunch.distribution.birdeye_api_key', '');
        $user = User::factory()->create();
        $project = $this->projectWithMint($user, 'So11111111111111111111111111111111111111112');

        $this->actingAs($user)
            ->postJson("/api/exalaunch/projects/{$project->id}/distribution/BIRDEYE/sync")
            ->assertOk()
            ->assertJsonPath('data.token_visibility_status', 'STALE');

        $this->assertDatabaseHas('exalaunch_distribution_providers', [
            'code' => 'BIRDEYE',
            'integration_status' => 'CREDENTIALS_REQUIRED',
        ]);
    }

    public function test_duplicate_provider_record_is_prevented(): void
    {
        $user = User::factory()->create();
        $project = $this->projectWithMint($user, 'So11111111111111111111111111111111111111112');

        Http::fake([
            'https://api.dexscreener.com/latest/dex/tokens/*' => Http::response(['pairs' => []], 200),
        ]);
        $first = $this->actingAs($user)->postJson("/api/exalaunch/projects/{$project->id}/distribution/DEXSCREENER/sync")->assertOk();
        Cache::flush();
        $second = $this->actingAs($user)->postJson("/api/exalaunch/projects/{$project->id}/distribution/DEXSCREENER/sync")->assertOk();

        $this->assertSame($first->json('data.id'), $second->json('data.id'));
        $this->assertDatabaseCount('exalaunch_distribution_records', 1);
    }

    public function test_jupiter_exact_mint_lookup_distinguishes_token_and_trading_routes(): void
    {
        $user = User::factory()->create();
        $mint = 'So11111111111111111111111111111111111111112';
        $project = $this->projectWithMint($user, $mint);
        Http::fake(function ($request) use ($mint) {
            if (str_contains($request->url(), '/tokens/v2/search')) {
                return Http::response([[
                    'id' => $mint,
                    'usdPrice' => 55,
                    'liquidity' => 1000,
                    'mcap' => 2000,
                    'fdv' => 3000,
                    'stats24h' => ['numBuys' => 4, 'numSells' => 3],
                ]], 200);
            }
            return Http::response(['outAmount' => '123'], 200);
        });

        $this->actingAs($user)
            ->postJson("/api/exalaunch/projects/{$project->id}/distribution/JUPITER/sync")
            ->assertOk()
            ->assertJsonPath('data.token_visibility_status', 'TRADING_AVAILABLE')
            ->assertJsonPath('data.provider_payload.buy_route', true)
            ->assertJsonPath('data.provider_payload.sell_route', true);
    }

    public function test_geckoterminal_requires_exact_token_address_and_detects_pools(): void
    {
        $user = User::factory()->create();
        $mint = 'So11111111111111111111111111111111111111112';
        $project = $this->projectWithMint($user, $mint);
        Http::fake([
            'https://api.geckoterminal.com/api/v2/networks/solana/tokens/*' => Http::response([
                'data' => [
                    'attributes' => [
                        'address' => $mint,
                        'price_usd' => '55',
                        'total_reserve_in_usd' => '1000',
                        'volume_usd' => ['h24' => '2000'],
                        'market_cap_usd' => '3000',
                        'fdv_usd' => '4000',
                    ],
                    'relationships' => ['top_pools' => ['data' => [['id' => 'pool-1']]]],
                ],
            ], 200),
        ]);

        $this->actingAs($user)
            ->postJson("/api/exalaunch/projects/{$project->id}/distribution/GECKOTERMINAL/sync")
            ->assertOk()
            ->assertJsonPath('data.token_visibility_status', 'MARKET_DETECTED')
            ->assertJsonPath('data.external_url', 'https://www.geckoterminal.com/solana/tokens/' . $mint);
    }

    public function test_solscan_uses_solana_rpc_to_verify_mint_supply_and_launch_transaction(): void
    {
        config()->set('crypto.chains.solana.rpc_url', 'https://rpc.example.test');
        config()->set('services.helius.api_key', '');
        config()->set('exalaunch.distribution.solscan_api_key', '');
        $user = User::factory()->create();
        $mint = 'So11111111111111111111111111111111111111112';
        $project = $this->projectWithMint($user, $mint);
        $project->launches()->create([
            'public_id' => (string) \Illuminate\Support\Str::uuid(),
            'token_id' => $project->token->id,
            'provider' => 'RAYDIUM_LAUNCHLAB',
            'status' => 'CONFIRMED',
            'configuration' => ['network' => 'SOLANA'],
            'provider_response' => ['transaction_signature' => 'launch-signature'],
            'idempotency_key' => (string) \Illuminate\Support\Str::uuid(),
        ]);
        Http::fake(function ($request) {
            $method = $request->data()['method'] ?? null;
            return match ($method) {
                'getAccountInfo' => Http::response(['jsonrpc' => '2.0', 'result' => [
                    'value' => ['owner' => 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'],
                ]], 200),
                'getTokenSupply' => Http::response(['jsonrpc' => '2.0', 'result' => [
                    'value' => ['amount' => '1000000000', 'decimals' => 9],
                ]], 200),
                'getSignaturesForAddress' => Http::response(['jsonrpc' => '2.0', 'result' => [
                    ['signature' => 'creation-signature'],
                ]], 200),
                'getTransaction' => Http::response(['jsonrpc' => '2.0', 'result' => [
                    'meta' => ['err' => null],
                    'transaction' => ['signatures' => ['verified']],
                ]], 200),
                default => Http::response(['jsonrpc' => '2.0', 'error' => ['message' => 'Unexpected method']], 400),
            };
        });

        $this->actingAs($user)
            ->postJson("/api/exalaunch/projects/{$project->id}/distribution/SOLSCAN/sync")
            ->assertOk()
            ->assertJsonPath('data.token_visibility_status', 'TOKEN_DETECTED')
            ->assertJsonPath('data.external_url', 'https://solscan.io/token/' . $mint)
            ->assertJsonPath('data.provider_payload.token_supply', '1000000000')
            ->assertJsonPath('data.provider_payload.creation_transaction_verified', true)
            ->assertJsonPath('data.provider_payload.launch_evidence.0.verified', true)
            ->assertJsonPath('data.provider_payload.solscan_api_indexing', 'NOT_CONFIGURED');
    }

    public function test_live_dex_screener_integration_matches_the_exact_public_mint(): void
    {
        if (!filter_var(env('EXALAUNCH_LIVE_PROVIDER_TEST', false), FILTER_VALIDATE_BOOLEAN)) {
            $this->markTestSkipped('Set EXALAUNCH_LIVE_PROVIDER_TEST=true for an approved live read-only provider check.');
        }
        config()->set('exalaunch.distribution.ca_bundle', env('EXALAUNCH_CA_BUNDLE'));
        $user = User::factory()->create();
        $project = $this->projectWithMint($user, 'So11111111111111111111111111111111111111112');

        $this->actingAs($user)
            ->postJson("/api/exalaunch/projects/{$project->id}/distribution/DEXSCREENER/sync")
            ->assertOk()
            ->assertJsonPath('data.token_visibility_status', 'MARKET_DETECTED');
    }

    private function projectWithMint(User $user, string $mint): ExaLaunchProject
    {
        $project = ExaLaunchProject::query()->create([
            'public_id' => (string) \Illuminate\Support\Str::uuid(),
            'owner_user_id' => $user->id,
            'name' => 'Synced Project',
            'slug' => 'synced-project-' . strtolower(\Illuminate\Support\Str::random(6)),
            'status' => 'DRAFT',
            'network' => 'SOLANA',
            'launch_mode' => 'SANDBOX',
        ]);
        $project->token()->create([
            'public_id' => (string) \Illuminate\Support\Str::uuid(),
            'name' => 'Synced Token',
            'symbol' => 'SYNC',
            'standard' => 'SPL',
            'total_supply' => '1000000000',
            'decimals' => 9,
            'mint_address' => $mint,
            'status' => 'CONFIGURATION_DRAFT',
        ]);
        return $project->fresh('token');
    }

    public function test_manual_verification_request_is_pending_and_never_auto_applied(): void
    {
        $user = User::factory()->create();
        $project = ExaLaunchProject::query()->create([
            'public_id' => '12ee4763-e205-4eb1-9f39-42b9d48fabd8',
            'owner_user_id' => $user->id,
            'name' => 'Distribution Project',
            'slug' => 'distribution-project',
            'status' => 'DRAFT',
            'network' => 'SOLANA',
            'launch_mode' => 'SANDBOX',
        ]);

        $response = $this->actingAs($user)
            ->postJson("/api/exalaunch/projects/{$project->id}/distribution/DEXSCREENER/verify", [
                'status' => 'DETECTED',
                'external_url' => 'https://dexscreener.com/solana/example',
                'evidence' => ['source' => 'manual-review'],
            ]);
        $response->assertAccepted()
            ->assertJsonPath('data.status', 'PENDING')
            ->assertJsonPath('data.requested_status', 'DETECTED');

        $this->assertDatabaseHas('exalaunch_distribution_records', [
            'project_id' => $project->id,
            'status' => 'UNKNOWN',
        ]);
    }

    public function test_other_users_cannot_request_project_distribution_verification(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $project = ExaLaunchProject::query()->create([
            'public_id' => 'b8439f82-4d7e-41ad-a7ac-b6a033735945',
            'owner_user_id' => $owner->id,
            'name' => 'Private Distribution',
            'slug' => 'private-distribution',
            'status' => 'DRAFT',
            'network' => 'SOLANA',
            'launch_mode' => 'SANDBOX',
        ]);

        $response = $this->actingAs($other)
            ->postJson("/api/exalaunch/projects/{$project->id}/distribution/SOLSCAN/verify", [
                'status' => 'DETECTED',
            ]);
        $response->assertNotFound();
    }
}
