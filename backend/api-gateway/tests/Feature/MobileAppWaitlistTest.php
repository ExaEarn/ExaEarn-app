<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Jobs\SendMobileAppWaitlistConfirmation;
use App\Mail\MobileAppWaitlistConfirmation;
use App\Models\Admin;
use App\Models\MobileAppWaitlistEntry;
use App\Models\Permission;
use App\Models\Role;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class MobileAppWaitlistTest extends TestCase
{
    use RefreshDatabase;

    public function test_registration_normalizes_and_deduplicates_by_email_and_platform(): void
    {
        $payload = [
            'full_name' => '  Alice <b>Tester</b> ',
            'email' => 'ALICE@Example.Test',
            'platform' => 'android',
            'country' => 'United States',
            'phone' => '+1 555 010 1234',
            'consent' => true,
        ];

        $this->postJson('/api/public/mobile-app/waitlist', $payload)
            ->assertStatus(202)
            ->assertJsonPath('status', 'success')
            ->assertJsonPath('message', "You're on the list!");

        $this->assertDatabaseHas('mobile_app_waitlist', [
            'full_name' => 'Alice Tester',
            'email' => 'alice@example.test',
            'email_normalized' => 'alice@example.test',
            'phone' => '+15550101234',
            'platform' => 'android',
        ]);

        $this->postJson('/api/public/mobile-app/waitlist', $payload)
            ->assertStatus(202)
            ->assertJsonPath('message', "You're on the list!");
        $this->assertSame(1, MobileAppWaitlistEntry::query()->count());

        $this->postJson('/api/public/mobile-app/waitlist', array_replace($payload, ['platform' => 'iphone']))
            ->assertStatus(202);
        $this->assertSame(2, MobileAppWaitlistEntry::query()->count());
    }

    public function test_registration_requires_explicit_consent_and_e164_phone(): void
    {
        $this->postJson('/api/public/mobile-app/waitlist', [
            'full_name' => 'A User',
            'email' => 'a@example.test',
            'platform' => 'iphone',
            'consent' => false,
            'phone' => '555-0100',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors(['consent', 'phone']);

        $this->assertSame(0, MobileAppWaitlistEntry::query()->count());
    }

    public function test_registration_queues_confirmation_only_after_the_database_commit(): void
    {
        Queue::fake();
        $this->postJson('/api/public/mobile-app/waitlist', [
            'full_name' => 'Queued User',
            'email' => 'queued@example.test',
            'platform' => 'android',
            'consent' => true,
        ])->assertStatus(202);

        $entry = MobileAppWaitlistEntry::query()->where('email_normalized', 'queued@example.test')->firstOrFail();
        $connection = DB::connection();
        $connection->commit();
        try {
            Queue::assertPushed(
                SendMobileAppWaitlistConfirmation::class,
                fn (SendMobileAppWaitlistConfirmation $job): bool => $job->waitlistEntryId === (int) $entry->id,
            );
        } finally {
            $connection->beginTransaction();
        }
    }

    public function test_platform_availability_fails_closed_and_only_exposes_valid_store_listings(): void
    {
        config([
            'mobile_app.platforms.android.status' => 'live',
            'mobile_app.platforms.android.store_url' => 'https://play.google.com/store/apps/details?id=com.exaearn.app',
            'mobile_app.platforms.iphone.status' => 'live',
            'mobile_app.platforms.iphone.store_url' => 'https://example.test/download',
        ]);

        $this->getJson('/api/public/mobile-app')
            ->assertOk()
            ->assertJsonPath('data.platforms.android.status', 'live')
            ->assertJsonPath('data.platforms.android.store_url', 'https://play.google.com/store/apps/details?id=com.exaearn.app')
            ->assertJsonPath('data.platforms.iphone.status', 'waitlist')
            ->assertJsonPath('data.platforms.iphone.store_url', null);
    }

    public function test_confirmation_and_unsubscribe_tokens_only_change_the_matching_entry(): void
    {
        $verificationToken = str_repeat('v', 64);
        $unsubscribeToken = str_repeat('u', 64);
        $entry = $this->entry([
            'email_verification_token_hash' => hash('sha256', $verificationToken),
            'unsubscribe_token_hash' => hash('sha256', $unsubscribeToken),
        ]);
        $other = $this->entry(['email' => 'other@example.test', 'email_normalized' => 'other@example.test']);

        $this->postJson('/api/public/mobile-app/waitlist/verify', ['token' => $verificationToken])
            ->assertOk()
            ->assertJsonPath('status', 'success');
        $this->assertNotNull($entry->fresh()->email_verified_at);
        $this->assertNotNull($entry->fresh()->email_verification_token_hash);
        $this->postJson('/api/public/mobile-app/waitlist/verify', ['token' => $verificationToken])
            ->assertOk()
            ->assertJsonPath('status', 'success');

        $this->postJson('/api/public/mobile-app/waitlist/unsubscribe', ['token' => str_repeat('x', 64)])
            ->assertStatus(410);
        $this->assertSame('active', $other->fresh()->status);

        $this->postJson('/api/public/mobile-app/waitlist/unsubscribe', ['token' => $unsubscribeToken])
            ->assertOk();
        $this->assertSame('unsubscribed', $entry->fresh()->status);
        $this->assertSame('active', $other->fresh()->status);
    }

    public function test_confirmation_email_contains_verification_and_preference_links(): void
    {
        Mail::fake();
        $entry = $this->entry(['platform' => 'iphone']);
        $verificationToken = str_repeat('v', 64);
        $unsubscribeToken = str_repeat('u', 64);
        $job = new SendMobileAppWaitlistConfirmation(
            (int) $entry->id,
            Crypt::encryptString($verificationToken),
            Crypt::encryptString($unsubscribeToken),
        );

        $this->assertStringNotContainsString($verificationToken, serialize($job));
        $this->assertStringNotContainsString($unsubscribeToken, serialize($job));
        $job->handle();

        Mail::assertSent(MobileAppWaitlistConfirmation::class, function (MobileAppWaitlistConfirmation $mail) use ($entry, $verificationToken, $unsubscribeToken): bool {
            $html = $mail->render();

            return $mail->hasTo($entry->email)
                && str_contains($html, 'iPhone')
                && str_contains($html, 'Confirm email')
                && str_contains($html, 'unsubscribe from these updates')
                && str_contains($html, 'verify='.$verificationToken)
                && str_contains($html, 'unsubscribe='.$unsubscribeToken)
                && str_contains($html, 'does not guarantee early access');
        });
    }

    public function test_waitlist_personal_data_and_changes_are_protected_by_separate_admin_permissions(): void
    {
        $entry = $this->entry();
        $viewer = $this->adminWithPermissions(['app_waitlist.view']);

        $this->getJson('/api/admin/v1/mobile-app-waitlist')
            ->assertUnauthorized();

        $this->actingAs($viewer, 'sanctum')
            ->getJson('/api/admin/v1/mobile-app-waitlist')
            ->assertOk()
            ->assertJsonPath('data.entries.data.0.email', $entry->email);

        $this->actingAs($viewer, 'sanctum')
            ->patchJson("/api/admin/v1/mobile-app-waitlist/{$entry->id}/status", ['status' => 'suppressed'])
            ->assertForbidden();
        $this->assertSame('active', $entry->fresh()->status);

        $this->actingAs($viewer, 'sanctum')
            ->getJson('/api/admin/v1/mobile-app-waitlist/export')
            ->assertForbidden();

        $manager = $this->adminWithPermissions(['app_waitlist.manage']);
        $this->actingAs($manager, 'sanctum')
            ->patchJson("/api/admin/v1/mobile-app-waitlist/{$entry->id}/status", ['status' => 'suppressed'])
            ->assertOk()
            ->assertJsonPath('data.status', 'suppressed');
        $this->assertSame('suppressed', $entry->fresh()->status);

        $this->actingAs($manager, 'sanctum')
            ->patchJson("/api/admin/v1/mobile-app-waitlist/{$entry->id}/status", ['status' => 'active'])
            ->assertUnprocessable();
        $this->assertSame('suppressed', $entry->fresh()->status);
    }

    private function entry(array $attributes = []): MobileAppWaitlistEntry
    {
        static $sequence = 0;
        $sequence++;
        $email = $attributes['email'] ?? "waitlist{$sequence}@example.test";

        return MobileAppWaitlistEntry::query()->create(array_merge([
            'full_name' => 'Waitlist User',
            'email' => $email,
            'email_normalized' => strtolower($email),
            'platform' => 'android',
            'country' => null,
            'phone' => null,
            'consented_at' => now(),
            'consent_version' => '2026-11',
            'status' => 'active',
            'email_verification_token_hash' => null,
            'unsubscribe_token_hash' => hash('sha256', "unsubscribe-{$sequence}"),
            'email_verified_at' => null,
        ], $attributes));
    }

    private function adminWithPermissions(array $permissionNames): Admin
    {
        $role = Role::query()->create(['name' => 'waitlist-role-'.uniqid()]);
        foreach ($permissionNames as $permissionName) {
            $permission = Permission::query()->firstOrCreate(['name' => $permissionName]);
            $role->permissions()->attach($permission->id);
        }

        return Admin::query()->create([
            'name' => 'Waitlist Admin',
            'email' => uniqid('waitlist-admin-').'@example.test',
            'password' => 'StrongPassword123!',
            'role_id' => $role->id,
            'status' => 'active',
            'two_factor_enabled' => true,
        ]);
    }
}
