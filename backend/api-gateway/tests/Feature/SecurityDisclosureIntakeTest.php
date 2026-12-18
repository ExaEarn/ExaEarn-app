<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Admin;
use App\Models\SecurityDisclosureReport;
use App\Models\Role;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class SecurityDisclosureIntakeTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_report_is_validated_stored_encrypted_and_returned_with_reference(): void
    {
        $response = $this->postJson('/api/v1/security/disclosures', [
            'name' => 'Researcher', 'email' => 'researcher@example.org',
            'affected_url' => 'https://exaearn.com/security', 'severity' => 'MEDIUM',
            'description' => str_repeat('A safe description of the observed issue. ', 2),
        ])->assertCreated()->assertJsonPath('data.received', true);

        $report = SecurityDisclosureReport::query()->firstOrFail();
        $this->assertSame('researcher@example.org', $report->contact_email);
        $this->assertSame('Researcher', $report->contact_name);
        $this->assertSame($report->reference, $response->json('data.reference'));
        $this->assertNotSame('researcher@example.org', $report->getRawOriginal('contact_email'));
        $this->assertNotNull($report->reporter_ip_hash);
    }

    public function test_public_report_requires_safe_target_and_description(): void
    {
        $this->postJson('/api/v1/security/disclosures', [
            'email' => 'researcher@example.org', 'severity' => 'HIGH', 'description' => 'Too short',
        ])->assertUnprocessable();

        $this->assertDatabaseCount('security_disclosure_reports', 0);
    }

    public function test_honeypot_is_acknowledged_without_storing_report(): void
    {
        $this->postJson('/api/v1/security/disclosures', [
            'email' => 'bot@example.org', 'component' => 'Sign-in page', 'severity' => 'UNSURE',
            'description' => str_repeat('Automated submission. ', 3), 'website' => 'https://spam.invalid',
        ])->assertAccepted()->assertJsonPath('data.reference', null);

        $this->assertDatabaseCount('security_disclosure_reports', 0);
    }

    public function test_disclosure_queue_requires_security_operations_permission(): void
    {
        $this->getJson('/api/admin/v1/security-operations/disclosures')->assertUnauthorized();

        $role = Role::query()->firstOrCreate(['name' => 'security-test']);
        $admin = Admin::query()->create([
            'name' => 'Security reviewer', 'email' => 'security-reviewer@example.org',
            'password' => Hash::make('test-password'), 'role_id' => $role->id,
            'status' => 'active', 'two_factor_enabled' => true,
        ]);

        $this->actingAs($admin)->getJson('/api/admin/v1/security-operations/disclosures')->assertForbidden();
    }
}

