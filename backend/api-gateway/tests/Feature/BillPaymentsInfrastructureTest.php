<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Account;
use App\Models\Admin;
use App\Models\BillPaymentReconciliationRun;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use App\Services\BillPayments\BillPaymentReconciliationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class BillPaymentsInfrastructureTest extends TestCase
{
    use RefreshDatabase;

    public function test_catalog_exposes_all_frontend_categories_as_unavailable_without_provider_data(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/bill-payments/catalog')
            ->assertOk()
            ->assertJsonPath('data.readiness.status', 'BLOCKED')
            ->assertJsonPath('data.readiness.execution_enabled', false)
            ->assertJsonPath('data.readiness.rewards_enabled', false)
            ->assertJsonCount(14, 'data.categories')
            ->assertJsonPath('data.categories.0.code', 'airtime')
            ->assertJsonPath('data.categories.0.available', false)
            ->assertJsonPath('data.categories.0.providers', []);
    }

    public function test_public_catalog_exposes_only_safe_service_availability_fields(): void
    {
        $this->getJson('/api/v1/public/bill-payments/catalog')
            ->assertOk()
            ->assertJsonCount(14, 'data.categories')
            ->assertJsonPath('data.categories.0.code', 'airtime')
            ->assertJsonPath('data.categories.0.available', false)
            ->assertJsonPath('data.categories.0.providers', [])
            ->assertJsonMissingPath('data.readiness')
            ->assertJsonMissingPath('data.categories.0.credential_reference');
    }

    public function test_payment_creation_is_fail_closed_and_never_touches_the_wallet_ledger(): void
    {
        $user = User::factory()->create();
        Account::query()->create([
            'owner_type' => 'user',
            'owner_id' => $user->id,
            'user_id' => $user->id,
            'account_type' => 'funding',
            'asset' => 'NGN',
            'balance' => '12500',
            'status' => 'active',
        ]);
        Sanctum::actingAs($user);

        $this->postJson('/api/bill-payments/quotes', [
            'category_code' => 'airtime',
            'provider_code' => 'mtn-ng',
            'country_code' => 'NG',
            'currency' => 'NGN',
            'amount' => '100',
            'recipient' => '08012345678',
        ])->assertStatus(503)
            ->assertJsonPath('code', 'BILL_PAYMENT_NOT_AVAILABLE');

        $this->postJson('/api/bill-payments/recipients/verify', [
            'category_code' => 'electricity',
            'provider_code' => 'example-distributor',
            'country_code' => 'NG',
            'currency' => 'NGN',
            'recipient' => '1234567890',
            'meter_type' => 'PREPAID',
        ])->assertStatus(503)
            ->assertJsonPath('code', 'BILL_PAYMENT_NOT_AVAILABLE');

        $this->postJson('/api/bill-payments/transactions', [
            'category_code' => 'airtime',
            'provider_code' => 'mtn-ng',
            'country_code' => 'NG',
            'currency' => 'NGN',
            'funding_asset' => 'NGN',
            'amount' => '100',
            'recipient' => '08012345678',
            'idempotency_key' => 'billpay-disabled-1',
        ])
            ->assertStatus(503)
            ->assertJsonPath('status', 'UNAVAILABLE')
            ->assertJsonPath('code', 'BILL_PAYMENT_NOT_AVAILABLE');

        $this->assertDatabaseCount('bill_payment_transactions', 0);
        $this->assertDatabaseCount('ledger_transactions', 0);
        $this->assertDatabaseCount('ledger_entries', 0);
        $this->assertSame(
            '12500.000000000000000000',
            (string) Account::query()->where('user_id', $user->id)->where('asset', 'NGN')->value('balance'),
        );
    }

    public function test_beneficiary_recipients_are_encrypted_and_only_returned_masked(): void
    {
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $response = $this->postJson('/api/bill-payments/beneficiaries', [
            'category_code' => 'electricity',
            'provider_code' => 'example-distributor',
            'label' => 'Home meter',
            'recipient' => '123456789012',
        ]);

        $response->assertCreated()
            ->assertJsonPath('data.label', 'Home meter')
            ->assertJsonPath('data.recipient_masked', '********9012');

        $stored = (string) DB::table('bill_payment_beneficiaries')->value('recipient_details');
        $this->assertStringNotContainsString('123456789012', $stored);

        $this->getJson('/api/bill-payments/beneficiaries')
            ->assertOk()
            ->assertJsonPath('data.0.recipient_masked', '********9012');
    }

    public function test_beneficiaries_are_owner_scoped_for_rename_and_delete(): void
    {
        $owner = User::factory()->create();
        Sanctum::actingAs($owner);
        $created = $this->postJson('/api/bill-payments/beneficiaries', [
            'category_code' => 'airtime',
            'label' => 'Work phone',
            'recipient' => '08012345678',
        ])->assertCreated();

        $beneficiaryUuid = $created->json('data.beneficiary_uuid');
        Sanctum::actingAs(User::factory()->create());

        $this->patchJson('/api/bill-payments/beneficiaries/'.$beneficiaryUuid, ['label' => 'Stolen'])
            ->assertNotFound();
        $this->deleteJson('/api/bill-payments/beneficiaries/'.$beneficiaryUuid)
            ->assertNotFound();
    }

    public function test_webhook_is_rejected_until_a_provider_adapter_is_registered(): void
    {
        $this->postJson('/api/webhooks/bill-payments/mtn-ng', [
            'event_id' => 'event-1',
            'event_type' => 'payment.completed',
            'provider_reference' => 'ref-1',
            'status' => 'COMPLETED',
        ])
            ->assertStatus(503)
            ->assertJsonPath('status', 'UNAVAILABLE');

        $this->assertDatabaseCount('bill_payment_webhook_events', 0);
    }

    public function test_reconciliation_is_blocked_without_provider_evidence_and_does_not_change_ledger(): void
    {
        $run = BillPaymentReconciliationRun::query()->create([
            'run_uuid' => (string) Str::uuid(),
            'status' => 'QUEUED',
        ]);

        app(BillPaymentReconciliationService::class)->run($run->run_uuid);
        app(BillPaymentReconciliationService::class)->run($run->run_uuid);

        $this->assertDatabaseHas('bill_payment_reconciliation_runs', [
            'id' => $run->id,
            'status' => 'BLOCKED',
            'transactions_checked' => 0,
            'discrepancies_found' => 0,
        ]);
        $this->assertDatabaseHas('bill_payment_reconciliation_items', [
            'bill_payment_reconciliation_run_id' => $run->id,
            'code' => 'NO_PROVIDER_ADAPTER_CONFIGURED',
            'status' => 'OPEN',
        ]);
        $this->assertDatabaseCount('bill_payment_reconciliation_items', 1);
        $this->assertDatabaseCount('ledger_entries', 0);
    }

    public function test_admin_can_register_only_disabled_provider_configuration(): void
    {
        $role = Role::query()->create(['name' => 'admin']);
        foreach (['bill_payments.view', 'bill_payments.manage'] as $permissionName) {
            $permission = Permission::query()->firstOrCreate(['name' => $permissionName]);
            $role->permissions()->attach($permission->id);
        }

        $admin = Admin::query()->create([
            'name' => 'Bill Payments Admin',
            'email' => 'bill-payments-admin@example.com',
            'password' => 'StrongPassword123!',
            'role_id' => $role->id,
            'status' => 'active',
            'two_factor_enabled' => true,
        ]);

        $this->actingAs($admin)
            ->postJson('/api/admin/v1/bill-payments/providers', [
                'provider_code' => 'mtn-ng',
                'display_name' => 'MTN Nigeria',
                'country_code' => 'NG',
                'currency' => 'NGN',
                'categories' => ['airtime', 'mobile-data'],
                'credential_reference' => 'env://BILLPAY_MTN_KEY',
            ])
            ->assertCreated()
            ->assertJsonPath('data.status', 'CONFIGURATION_REQUIRED')
            ->assertJsonPath('data.execution_enabled', false)
            ->assertJsonPath('data.credential_configured', true)
            ->assertJsonMissingPath('data.credential_reference');

        $this->patchJson('/api/admin/v1/bill-payments/providers/1', [
            'status' => 'ACTIVE',
            'execution_enabled' => true,
        ])->assertUnprocessable();

        $this->assertDatabaseHas('bill_payment_providers', [
            'provider_code' => 'mtn-ng',
            'status' => 'CONFIGURATION_REQUIRED',
            'execution_enabled' => false,
        ]);
        $this->assertDatabaseHas('bill_payment_audit_logs', [
            'action' => 'provider.registered',
            'entity_type' => 'provider',
        ]);
    }
}
