<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bill_payment_providers', function (Blueprint $table): void {
            $table->id();
            $table->string('provider_code', 64);
            $table->string('display_name', 120);
            $table->char('country_code', 2);
            $table->string('currency', 8);
            $table->string('status', 32)->default('CONFIGURATION_REQUIRED');
            $table->json('categories')->nullable();
            $table->json('capabilities')->nullable();
            $table->string('credential_reference', 160)->nullable();
            $table->boolean('execution_enabled')->default(false);
            $table->foreignId('created_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->timestamp('last_health_checked_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->unique(['provider_code', 'country_code', 'currency'], 'bill_payment_provider_scope_unique');
            $table->index(['status', 'execution_enabled']);
        });

        Schema::create('bill_payment_beneficiaries', function (Blueprint $table): void {
            $table->id();
            $table->uuid('beneficiary_uuid')->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('category_code', 40);
            $table->string('provider_code', 64)->nullable();
            $table->string('label', 80);
            $table->text('recipient_details');
            $table->char('recipient_fingerprint', 64);
            $table->char('country_code', 2)->default('NG');
            $table->string('currency', 8)->default('NGN');
            $table->boolean('active')->default(true);
            $table->timestamps();

            $table->index(['user_id', 'active', 'category_code']);
        });

        Schema::create('bill_payment_transactions', function (Blueprint $table): void {
            $table->id();
            $table->uuid('transaction_uuid')->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('bill_payment_provider_id')->nullable()->constrained('bill_payment_providers')->nullOnDelete();
            $table->string('idempotency_key', 120);
            $table->string('category_code', 40);
            $table->string('provider_code', 64);
            $table->char('country_code', 2);
            $table->string('currency', 8);
            $table->string('funding_asset', 16)->default('NGN');
            $table->decimal('amount', 36, 18);
            $table->decimal('provider_fee', 36, 18)->default('0');
            $table->decimal('user_fee', 36, 18)->default('0');
            $table->decimal('total_amount', 36, 18);
            $table->text('recipient_details');
            $table->char('recipient_fingerprint', 64);
            $table->string('status', 32)->default('AUTHORIZATION_REQUIRED');
            $table->string('authorization_status', 32)->default('REQUIRED');
            $table->string('provider_reference', 160)->nullable();
            $table->string('provider_transaction_id', 160)->nullable();
            $table->string('ledger_reference', 120)->nullable()->unique();
            $table->timestamp('quote_expires_at')->nullable();
            $table->timestamp('authorized_at')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('reversed_at')->nullable();
            $table->string('failure_code', 80)->nullable();
            $table->text('failure_message')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'idempotency_key'], 'bill_payment_user_idempotency_unique');
            $table->unique(['provider_code', 'provider_transaction_id'], 'bill_payment_provider_transaction_unique');
            $table->index(['user_id', 'created_at']);
            $table->index(['provider_code', 'status', 'created_at']);
            $table->index(['status', 'submitted_at']);
        });

        Schema::create('bill_payment_webhook_events', function (Blueprint $table): void {
            $table->id();
            $table->uuid('event_uuid')->unique();
            $table->string('provider_code', 64);
            $table->string('event_id', 160);
            $table->string('event_type', 80);
            $table->string('signature_status', 24)->default('UNVERIFIED');
            $table->string('status', 40)->default('RECEIVED');
            $table->string('payload_hash', 64);
            $table->string('provider_reference', 160)->nullable();
            $table->json('normalized_payload')->nullable();
            $table->timestamp('processed_at')->nullable();
            $table->timestamps();

            $table->unique(['provider_code', 'event_id'], 'bill_payment_provider_event_unique');
            $table->index(['status', 'created_at']);
        });

        Schema::create('bill_payment_reconciliation_runs', function (Blueprint $table): void {
            $table->id();
            $table->uuid('run_uuid')->unique();
            $table->string('status', 24)->default('QUEUED');
            $table->string('initiated_by_type', 24)->nullable();
            $table->unsignedBigInteger('initiated_by_id')->nullable();
            $table->unsignedInteger('transactions_checked')->default(0);
            $table->unsignedInteger('discrepancies_found')->default(0);
            $table->json('summary')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('finished_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'created_at']);
        });

        Schema::create('bill_payment_reconciliation_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('bill_payment_reconciliation_run_id')
                ->constrained('bill_payment_reconciliation_runs')
                ->cascadeOnDelete();
            $table->foreignId('bill_payment_transaction_id')
                ->nullable()
                ->constrained('bill_payment_transactions')
                ->nullOnDelete();
            $table->string('severity', 16)->default('HIGH');
            $table->string('code', 80);
            $table->string('status', 24)->default('OPEN');
            $table->text('message');
            $table->json('metadata')->nullable();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'severity']);
        });

        Schema::create('bill_payment_audit_logs', function (Blueprint $table): void {
            $table->id();
            $table->string('actor_type', 24);
            $table->unsignedBigInteger('actor_id')->nullable();
            $table->string('action', 80);
            $table->string('entity_type', 64);
            $table->string('entity_id', 120)->nullable();
            $table->json('before_state')->nullable();
            $table->json('after_state')->nullable();
            $table->string('request_id', 120)->nullable();
            $table->timestamps();

            $table->index(['entity_type', 'entity_id']);
            $table->index(['actor_type', 'actor_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bill_payment_audit_logs');
        Schema::dropIfExists('bill_payment_reconciliation_items');
        Schema::dropIfExists('bill_payment_reconciliation_runs');
        Schema::dropIfExists('bill_payment_webhook_events');
        Schema::dropIfExists('bill_payment_transactions');
        Schema::dropIfExists('bill_payment_beneficiaries');
        Schema::dropIfExists('bill_payment_providers');
    }
};
