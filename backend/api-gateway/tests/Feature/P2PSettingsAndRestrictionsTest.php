<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;

final class P2PSettingsAndRestrictionsTest extends TestCase
{
    use RefreshDatabase;

    public function test_settings_update_restore_and_blocking_are_owner_scoped(): void
    {
        $owner = User::factory()->create();
        $target = User::factory()->create();
        $other = User::factory()->create();

        $this->actingAs($owner)
            ->getJson('/api/v1/p2p/settings')
            ->assertOk()
            ->assertJsonPath('data.preferences.trading.default_asset', 'USDT');

        $this->actingAs($owner)
            ->putJson('/api/v1/p2p/settings/trading', [
                'preferences' => [
                    'default_asset' => 'BTC',
                    'default_fiat_currency' => 'NGN',
                    'default_direction' => 'SELL',
                ],
                'version' => 1,
            ])
            ->assertOk()
            ->assertJsonPath('data.preferences.default_asset', 'BTC');

        $block = $this->actingAs($owner)
            ->postJson('/api/v1/p2p/blocked-users', [
                'target_user_id' => $target->id,
                'reason_category' => 'UNWANTED_INTERACTION',
                'reason_description' => 'Private owner note',
            ])
            ->assertStatus(201)
            ->json('data');

        $this->actingAs($owner)
            ->getJson('/api/v1/p2p/blocked-users')
            ->assertOk()
            ->assertJsonPath('data.0.target_user_id', $target->id);

        $this->actingAs($other)
            ->getJson('/api/v1/p2p/blocked-users')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->actingAs($owner)
            ->deleteJson("/api/v1/p2p/blocked-users/{$block['block_uuid']}")
            ->assertOk()
            ->assertJsonPath('data.status', 'REMOVED');

        $this->actingAs($owner)
            ->postJson('/api/v1/p2p/settings/restore-defaults')
            ->assertOk()
            ->assertJsonPath('data.preferences.trading.default_asset', 'USDT');
    }

    public function test_report_and_block_action_is_owner_scoped_and_idempotent(): void
    {
        $reporter = User::factory()->create();
        $reported = User::factory()->create();

        $first = $this->actingAs($reporter)
            ->postJson('/api/v1/p2p/reports', [
                'reported_user_id' => $reported->id,
                'category' => 'HARASSMENT',
                'description' => 'Repeated unwanted contact',
                'action' => 'REPORT_AND_BLOCK',
            ])
            ->assertStatus(201)
            ->json('data');

        $second = $this->actingAs($reporter)
            ->postJson('/api/v1/p2p/reports', [
                'reported_user_id' => $reported->id,
                'category' => 'HARASSMENT',
                'description' => 'Repeated unwanted contact',
                'action' => 'REPORT_AND_BLOCK',
            ])
            ->assertStatus(201)
            ->json('data');

        $this->assertSame($first['report_id'], $second['report_id']);
        $this->assertSame(1, DB::table('p2p_user_reports')
            ->where('reporter_user_id', $reporter->id)
            ->where('reported_user_id', $reported->id)
            ->count());
    }

    public function test_approved_merchants_can_read_and_update_availability(): void
    {
        $merchant = User::factory()->create();
        DB::table('p2p_merchant_profiles')->insert([
            'merchant_uuid' => (string) Str::uuid(),
            'user_id' => $merchant->id,
            'display_name' => $merchant->name,
            'state' => 'approved',
            'tier' => 'standard',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->actingAs($merchant)
            ->getJson('/api/v1/p2p/merchant/settings/availability')
            ->assertOk()
            ->assertJsonPath('data.availability', 'OFFLINE')
            ->assertJsonPath('data.accept_p2p_orders', false);

        $this->actingAs($merchant)
            ->patchJson('/api/v1/p2p/merchant/settings/availability', [
                'availability' => 'ONLINE',
                'accept_p2p_orders' => true,
                'time_zone' => 'Africa/Lagos',
            ])
            ->assertOk()
            ->assertJsonPath('data.availability', 'ONLINE')
            ->assertJsonPath('data.accept_p2p_orders', true);
    }

    public function test_preferred_merchant_add_and_remove_is_owner_scoped(): void
    {
        $owner = User::factory()->create();
        $merchant = User::factory()->create();

        $this->actingAs($owner)
            ->postJson('/api/v1/p2p/preferred-merchants', ['merchant_user_id' => $merchant->id])
            ->assertStatus(201);

        $this->actingAs($owner)
            ->getJson('/api/v1/p2p/preferred-merchants')
            ->assertOk()
            ->assertJsonPath('data.0.merchant_user_id', $merchant->id);

        $this->actingAs($owner)
            ->deleteJson("/api/v1/p2p/preferred-merchants/{$merchant->id}")
            ->assertOk();
    }
}
