<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('exapay_regulated_issuers', function (Blueprint $table): void {
            $table->id();
            $table->uuid('issuer_uuid')->unique();
            $table->string('legal_name', 160);
            $table->string('jurisdiction', 8);
            $table->string('license_reference', 160)->nullable();
            $table->string('authorization_status', 32)->default('NOT_STARTED');
            $table->json('approved_assets')->default('["SIMUSDT"]');
            $table->json('issuance_permissions')->default('[]');
            $table->string('safeguarding_arrangement', 160)->nullable();
            $table->timestamp('authorization_expires_at')->nullable();
            $table->string('adapter_type', 32)->default('MOCK');
            $table->string('status', 32)->default('BLOCKED');
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['authorization_status', 'status']);
        });

        Schema::create('exapay_reserve_accounts', function (Blueprint $table): void {
            $table->id();
            $table->uuid('reserve_account_uuid')->unique();
            $table->string('account_type', 32);
            $table->string('asset', 16);
            $table->string('currency', 8);
            $table->string('custodian', 160);
            $table->string('segregation_status', 32)->default('NOT_VERIFIED');
            $table->unsignedBigInteger('backing_minor')->default(0);
            $table->unsignedBigInteger('liability_minor')->default(0);
            $table->string('status', 32)->default('BLOCKED');
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->unique(['asset', 'currency', 'custodian']);
        });

        Schema::create('exapay_hardware_eligibility', function (Blueprint $table): void {
            $table->id();
            $table->uuid('eligibility_uuid')->unique();
            $table->string('device_family', 80);
            $table->string('hardware_version', 80);
            $table->string('state', 32)->default('SIMULATION_ONLY');
            $table->json('evidence')->nullable();
            $table->timestamp('evidence_expires_at')->nullable();
            $table->string('assessment_reference', 160)->nullable();
            $table->timestamps();
            $table->unique(['device_family', 'hardware_version']);
        });

        Schema::create('exapay_pilot_approvals', function (Blueprint $table): void {
            $table->id();
            $table->uuid('pilot_uuid')->unique();
            $table->string('scope', 160);
            $table->foreignId('issuer_id')->nullable()->constrained('exapay_regulated_issuers')->nullOnDelete();
            $table->json('approved_device_models')->nullable();
            $table->json('eligible_customer_cohorts')->nullable();
            $table->json('approved_merchants')->nullable();
            $table->unsignedBigInteger('maximum_exposure_minor')->default(0);
            $table->unsignedBigInteger('transaction_limit_minor')->default(0);
            $table->unsignedInteger('pilot_duration_days')->default(0);
            $table->timestamp('approved_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->string('status', 32)->default('NOT_STARTED');
            $table->json('evidence_references')->nullable();
            $table->foreignId('requested_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->foreignId('approved_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->timestamps();
            $table->index(['status', 'expires_at']);
        });

        Schema::create('exapay_compliance_evidence', function (Blueprint $table): void {
            $table->id();
            $table->uuid('evidence_uuid')->unique();
            $table->string('requirement_key', 120);
            $table->string('jurisdiction', 8)->nullable();
            $table->string('status', 32)->default('NOT_STARTED');
            $table->string('document_reference', 160);
            $table->string('responsible_party', 160)->nullable();
            $table->timestamp('verified_at')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->unique(['requirement_key', 'jurisdiction', 'document_reference']);
            $table->index(['status', 'expires_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('exapay_compliance_evidence');
        Schema::dropIfExists('exapay_pilot_approvals');
        Schema::dropIfExists('exapay_hardware_eligibility');
        Schema::dropIfExists('exapay_reserve_accounts');
        Schema::dropIfExists('exapay_regulated_issuers');
    }
};
