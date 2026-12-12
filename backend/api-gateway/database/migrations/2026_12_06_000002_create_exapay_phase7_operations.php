<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('exapay_offline_merchants', function (Blueprint $table): void {
            $table->id();
            $table->uuid('offline_merchant_uuid')->unique();
            $table->foreignId('merchant_record_id')->nullable()->constrained('merchants')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('device_uuid', 36)->nullable()->index();
            $table->string('kyb_status', 32)->default('APPLIED');
            $table->string('acceptance_status', 32)->default('DISABLED');
            $table->string('asset', 16)->default('SIMUSDT');
            $table->unsignedBigInteger('max_transaction_minor')->default(10000);
            $table->unsignedBigInteger('max_unredeemed_exposure_minor')->default(50000);
            $table->unsignedBigInteger('unredeemed_exposure_minor')->default(0);
            $table->unsignedInteger('reconciliation_deadline_hours')->default(24);
            $table->json('metadata')->nullable();
            $table->timestamp('accepted_at')->nullable();
            $table->timestamp('suspended_at')->nullable();
            $table->string('suspension_reason', 160)->nullable();
            $table->timestamps();
            $table->index(['acceptance_status', 'kyb_status']);
        });

        Schema::create('exapay_offline_disputes', function (Blueprint $table): void {
            $table->id();
            $table->uuid('dispute_uuid')->unique();
            $table->foreignId('offline_merchant_id')->nullable()->constrained('exapay_offline_merchants')->nullOnDelete();
            $table->foreignId('reconciliation_claim_id')->nullable()->constrained('exapay_offline_reconciliation_claims')->nullOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('transfer_uuid', 36)->nullable()->index();
            $table->string('dispute_type', 48);
            $table->string('severity', 16)->default('MEDIUM');
            $table->string('status', 32)->default('OPEN');
            $table->unsignedBigInteger('exposure_minor')->default(0);
            $table->json('evidence')->nullable();
            $table->foreignId('assigned_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->foreignId('created_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->string('resolution_code', 64)->nullable();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamps();
            $table->index(['status', 'severity', 'created_at']);
        });

        Schema::table('exapay_offline_fraud_cases', function (Blueprint $table): void {
            $table->string('instrument_uuid', 36)->nullable()->index();
            $table->foreignId('assigned_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->unsignedBigInteger('exposure_minor')->default(0);
            $table->text('recommended_action')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('exapay_offline_fraud_cases', function (Blueprint $table): void {
            $table->dropForeign(['assigned_admin_id']);
            $table->dropColumn(['instrument_uuid', 'assigned_admin_id', 'exposure_minor', 'recommended_action']);
        });
        Schema::dropIfExists('exapay_offline_disputes');
        Schema::dropIfExists('exapay_offline_merchants');
    }
};
