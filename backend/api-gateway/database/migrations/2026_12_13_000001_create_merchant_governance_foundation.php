<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('merchant_governance_policies', function (Blueprint $table): void {
            $table->id();
            $table->uuid('policy_uuid')->unique();
            $table->string('category', 32)->index();
            $table->unsignedInteger('version');
            $table->string('status', 24)->default('DRAFT')->index();
            $table->timestamp('effective_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->json('requirements');
            $table->json('initial_limits')->nullable();
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->timestamps();

            $table->unique(['category', 'version']);
        });

        Schema::create('merchant_governance_identities', function (Blueprint $table): void {
            $table->id();
            $table->uuid('merchant_uuid')->unique();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->foreignId('institution_id')->nullable()->constrained('institutional_accounts')->nullOnDelete();
            $table->string('display_name', 120);
            $table->string('classification', 32)->index();
            $table->string('verification_status', 32)->default('PENDING')->index();
            $table->string('risk_classification', 32)->default('UNASSESSED')->index();
            $table->string('financial_status', 32)->default('NOT_VERIFIED')->index();
            $table->string('collateral_status', 32)->default('NOT_REQUIRED')->index();
            $table->string('lifecycle_status', 32)->default('APPLIED')->index();
            $table->timestamp('approved_at')->nullable();
            $table->timestamp('last_review_at')->nullable();
            $table->timestamp('next_review_at')->nullable();
            $table->json('supported_jurisdictions')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['classification', 'lifecycle_status']);
        });

        Schema::create('merchant_governance_applications', function (Blueprint $table): void {
            $table->id();
            $table->uuid('application_uuid')->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('identity_id')->nullable()->constrained('merchant_governance_identities')->nullOnDelete();
            $table->foreignId('policy_id')->nullable()->constrained('merchant_governance_policies')->nullOnDelete();
            $table->string('category', 32)->index();
            $table->string('application_type', 16)->default('INDIVIDUAL')->index();
            $table->string('state', 32)->default('DRAFT')->index();
            $table->json('payload');
            $table->json('eligibility_snapshot')->nullable();
            $table->json('document_status')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('review_started_at')->nullable();
            $table->timestamp('approved_at')->nullable();
            $table->timestamp('rejected_at')->nullable();
            $table->timestamp('activated_at')->nullable();
            $table->foreignId('recommended_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'state', 'category']);
        });

        Schema::create('merchant_governance_documents', function (Blueprint $table): void {
            $table->id();
            $table->uuid('document_uuid')->unique();
            $table->foreignId('application_id')->constrained('merchant_governance_applications')->cascadeOnDelete();
            $table->foreignId('uploaded_by')->constrained('users')->cascadeOnDelete();
            $table->string('document_type', 64);
            $table->string('storage_disk', 32)->default('local');
            $table->string('storage_path');
            $table->string('original_name', 255);
            $table->string('mime_type', 120);
            $table->unsignedBigInteger('size_bytes');
            $table->char('sha256', 64)->index();
            $table->string('review_status', 24)->default('PENDING')->index();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('reviewed_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['application_id', 'review_status']);
        });

        Schema::create('merchant_governance_capabilities', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('identity_id')->constrained('merchant_governance_identities')->cascadeOnDelete();
            $table->string('capability', 64);
            $table->string('status', 24)->default('APPROVED')->index();
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->json('limits')->nullable();
            $table->timestamps();

            $table->unique(['identity_id', 'capability']);
            $table->index(['status', 'capability']);
        });

        Schema::create('merchant_governance_audit_events', function (Blueprint $table): void {
            $table->id();
            $table->uuid('event_uuid')->unique();
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('application_id')->nullable()->constrained('merchant_governance_applications')->nullOnDelete();
            $table->foreignId('identity_id')->nullable()->constrained('merchant_governance_identities')->nullOnDelete();
            $table->string('action', 64)->index();
            $table->string('entity_type', 64);
            $table->unsignedBigInteger('entity_id')->nullable();
            $table->json('previous_state')->nullable();
            $table->json('new_state')->nullable();
            $table->string('correlation_reference', 160)->nullable()->index();
            $table->json('metadata')->nullable();
            $table->timestamp('occurred_at')->index();
            $table->timestamps();
        });

        Schema::create('merchant_governance_idempotency', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('idempotency_key', 160);
            $table->string('operation', 32);
            $table->char('request_hash', 64);
            $table->string('status', 20)->default('PROCESSING');
            $table->json('response_snapshot')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'idempotency_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('merchant_governance_idempotency');
        Schema::dropIfExists('merchant_governance_audit_events');
        Schema::dropIfExists('merchant_governance_capabilities');
        Schema::dropIfExists('merchant_governance_documents');
        Schema::dropIfExists('merchant_governance_applications');
        Schema::dropIfExists('merchant_governance_identities');
        Schema::dropIfExists('merchant_governance_policies');
    }
};
