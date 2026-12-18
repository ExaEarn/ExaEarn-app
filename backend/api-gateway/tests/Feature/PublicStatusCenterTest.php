<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\Permission;
use App\Models\PublicStatusCheck;
use App\Models\PublicStatusSubscriber;
use App\Models\Role;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class PublicStatusCenterTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_status_never_assumes_unmonitored_components_are_operational(): void
    {
        $response = $this->getJson('/api/v1/public/status')->assertOk();
        $response->assertJsonPath('data.overall_status', 'UNMONITORED');
        $this->assertCount(13, $response->json('data.components'));
        foreach ($response->json('data.components') as $component) {
            $this->assertSame('UNMONITORED', $component['status']);
            $this->assertNull($component['uptime']['24h']);
        }
    }

    public function test_status_samples_require_the_monitor_token_and_full_coverage_before_overall_operational(): void
    {
        config(['status.ingest_token' => 'test-monitor-secret', 'status.fresh_seconds' => 300]);
        $checks = [];
        foreach (['website', 'web_app', 'mobile_api', 'authentication', 'wallets', 'deposits', 'withdrawals', 'trading', 'p2p', 'gift_cards', 'exapay', 'notifications', 'developer_api'] as $component) {
            $checks[] = ['component' => $component, 'status' => 'OPERATIONAL', 'response_time_ms' => 90, 'checked_at' => now()->toIso8601String(), 'source' => 'test-monitor'];
        }
        $this->postJson('/api/v1/monitoring/status-checks', ['checks' => $checks])->assertUnauthorized();
        $this->withToken('test-monitor-secret')->postJson('/api/v1/monitoring/status-checks', ['checks' => $checks])->assertAccepted();
        $response = $this->getJson('/api/v1/public/status?period=24h')->assertOk();
        $response->assertJsonPath('data.overall_status', 'OPERATIONAL');
        $this->assertNull($response->json('data.components.0.uptime.24h'), 'A single check is insufficient coverage to report uptime.');
    }

    public function test_stale_monitor_samples_are_marked_unmonitored(): void
    {
        config(['status.fresh_seconds' => 60]);
        PublicStatusCheck::query()->create(['component_key' => 'website', 'status' => 'OPERATIONAL', 'response_time_ms' => 20, 'source' => 'test', 'checked_at' => now()->subMinutes(2)]);
        $response = $this->getJson('/api/v1/public/status')->assertOk();
        $website = collect($response->json('data.components'))->firstWhere('id', 'website');
        $this->assertSame('UNMONITORED', $website['status']);
        $this->assertNull($website['checked_at']);
    }

    public function test_admin_incident_changes_require_operations_permissions_and_publish_timeline(): void
    {
        $payload = ['title' => 'Wallet processing delay', 'summary' => 'Some wallet requests are taking longer than usual.', 'severity' => 'MEDIUM', 'status' => 'INVESTIGATING', 'components' => ['wallets'], 'started_at' => now()->subMinute()->toIso8601String(), 'update' => 'We are investigating reports of delayed wallet updates.', 'publish' => true];
        $this->postJson('/api/admin/v1/status-management/incidents', $payload)->assertUnauthorized();

        $role = Role::query()->create(['name' => 'status-operator']);
        $role->permissions()->attach(Permission::query()->firstOrCreate(['name' => 'operations.config.manage'])->id);
        $admin = Admin::query()->create(['name' => 'Status operator', 'email' => 'status-operator@example.org', 'password' => 'test-password', 'role_id' => $role->id, 'status' => 'active', 'two_factor_enabled' => true]);
        $response = $this->actingAs($admin)->postJson('/api/admin/v1/status-management/incidents', $payload)->assertCreated();
        $this->assertNotNull($response->json('data.published_at'));
        $this->getJson('/api/v1/public/status')->assertJsonPath('data.incidents.0.title', 'Wallet processing delay');
    }

    public function test_subscriptions_require_consent_and_verification_and_support_unsubscribe(): void
    {
        Mail::fake();
        $this->postJson('/api/v1/public/status/subscriptions', ['email' => 'alerts@example.org', 'consent' => false])->assertUnprocessable();
        $this->postJson('/api/v1/public/status/subscriptions', ['email' => 'alerts@example.org', 'consent' => true])->assertAccepted();
        $subscriber = PublicStatusSubscriber::query()->firstOrFail();
        $this->assertNull($subscriber->verified_at);
        $unsubscribe = Crypt::decryptString($subscriber->unsubscribe_token_encrypted);
        $verify = null;
        Mail::assertQueued(\App\Mail\StatusSubscriptionMail::class, function ($mail) use (&$verify) {
            parse_str((string) parse_url($mail->link, PHP_URL_QUERY), $query);
            $verify = $query['verify'] ?? null;
            return $verify !== null;
        });
        $this->postJson('/api/v1/public/status/subscriptions/verify', ['token' => $verify])->assertOk()->assertJsonPath('data.verified', true);
        $this->assertNotNull($subscriber->fresh()->verified_at);
        $this->postJson('/api/v1/public/status/subscriptions/unsubscribe', ['token' => $unsubscribe])->assertOk();
        $this->assertNotNull($subscriber->fresh()->unsubscribed_at);
    }
}

