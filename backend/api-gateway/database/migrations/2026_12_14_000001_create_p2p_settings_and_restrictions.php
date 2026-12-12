<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('p2p_user_settings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->json('preferences');
            $table->unsignedInteger('version')->default(1);
            $table->timestamps();
        });

        Schema::create('p2p_counterparty_pair_locks', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('lower_user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('higher_user_id')->constrained('users')->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['lower_user_id', 'higher_user_id'], 'p2p_counterparty_pair_lock_unique');
        });

        Schema::create('p2p_blocked_counterparties', function (Blueprint $table): void {
            $table->id();
            $table->uuid('block_uuid')->unique();
            $table->foreignId('blocker_user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('blocked_user_id')->constrained('users')->cascadeOnDelete();
            $table->string('reason_category', 40)->nullable();
            $table->text('reason_description')->nullable();
            $table->string('status', 16)->default('ACTIVE')->index();
            $table->uuid('audit_reference');
            $table->timestamp('blocked_at');
            $table->timestamp('removed_at')->nullable();
            $table->timestamps();

            $table->index(['blocked_user_id', 'status', 'blocker_user_id'], 'p2p_blocked_reverse_lookup');
        });
        DB::statement('CREATE UNIQUE INDEX p2p_blocked_counterparty_active_unique ON p2p_blocked_counterparties (blocker_user_id, blocked_user_id) WHERE status = \'ACTIVE\'');

        Schema::create('p2p_settings_audit_events', function (Blueprint $table): void {
            $table->id();
            $table->uuid('event_uuid')->unique();
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('subject_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('event_type', 64)->index();
            $table->json('metadata')->nullable();
            $table->timestamp('occurred_at')->index();
            $table->timestamps();

            $table->index(['actor_user_id', 'occurred_at']);
            $table->index(['subject_user_id', 'occurred_at']);
        });

        Schema::create('p2p_merchant_availability_settings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('merchant_user_id')->unique()->constrained('users')->cascadeOnDelete();
            $table->string('availability', 24)->default('OFFLINE');
            $table->boolean('accept_p2p_orders')->default(false);
            $table->boolean('accept_express_orders')->default(false);
            $table->boolean('accept_block_trade_orders')->default(false);
            $table->boolean('accept_rfq_requests')->default(false);
            $table->unsignedInteger('maximum_concurrent_orders')->nullable();
            $table->string('time_zone', 64)->default('Africa/Lagos');
            $table->timestamp('paused_until')->nullable();
            $table->timestamps();
        });

        Schema::create('p2p_merchant_operating_hours', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('merchant_user_id')->constrained('users')->cascadeOnDelete();
            $table->unsignedTinyInteger('weekday');
            $table->time('opens_at')->nullable();
            $table->time('closes_at')->nullable();
            $table->boolean('overnight')->default(false);
            $table->boolean('enabled')->default(true);
            $table->timestamps();
            $table->unique(['merchant_user_id', 'weekday'], 'p2p_merchant_hours_unique');
        });

        Schema::create('p2p_merchant_availability_overrides', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('merchant_user_id')->constrained('users')->cascadeOnDelete();
            $table->string('override_type', 24);
            $table->timestamp('starts_at');
            $table->timestamp('ends_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['merchant_user_id', 'starts_at', 'ends_at']);
        });

        Schema::create('p2p_merchant_automation_settings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('merchant_user_id')->unique()->constrained('users')->cascadeOnDelete();
            $table->boolean('express_participation')->default(false);
            $table->boolean('rfq_participation')->default(false);
            $table->boolean('automatic_ad_pause')->default(false);
            $table->boolean('low_liquidity_notifications')->default(true);
            $table->boolean('dynamic_pricing')->default(false);
            $table->json('approved_dynamic_pricing_policy')->nullable();
            $table->timestamps();
        });

        Schema::create('p2p_merchant_auto_reply_templates', function (Blueprint $table): void {
            $table->id();
            $table->uuid('template_uuid')->unique();
            $table->foreignId('merchant_user_id')->constrained('users')->cascadeOnDelete();
            $table->boolean('enabled')->default(false);
            $table->string('trigger_type', 32);
            $table->string('title', 80);
            $table->text('message');
            $table->timestamps();
            $table->unique(['merchant_user_id', 'trigger_type', 'title'], 'p2p_auto_reply_unique');
            $table->index(['merchant_user_id', 'enabled', 'trigger_type']);
        });

        Schema::create('p2p_preferred_merchants', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('merchant_user_id')->constrained('users')->cascadeOnDelete();
            $table->string('status', 16)->default('ACTIVE')->index();
            $table->timestamps();

            $table->unique(['user_id', 'merchant_user_id'], 'p2p_preferred_merchant_unique');
            $table->index(['merchant_user_id', 'status']);
        });

        Schema::create('p2p_user_reports', function (Blueprint $table): void {
            $table->id();
            $table->uuid('report_uuid')->unique();
            $table->foreignId('reporter_user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('reported_user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('trade_id')->nullable()->constrained('p2p_trades')->nullOnDelete();
            $table->string('category', 48);
            $table->text('description')->nullable();
            $table->json('evidence_references')->nullable();
            $table->char('dedupe_hash', 64);
            $table->string('status', 24)->default('SUBMITTED')->index();
            $table->timestamp('submitted_at')->index();
            $table->timestamps();

            $table->unique(['reporter_user_id', 'dedupe_hash'], 'p2p_user_report_dedupe_unique');
            $table->index(['reported_user_id', 'status', 'submitted_at']);
            $table->index(['reporter_user_id', 'submitted_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('p2p_user_reports');
        Schema::dropIfExists('p2p_preferred_merchants');
        Schema::dropIfExists('p2p_merchant_auto_reply_templates');
        Schema::dropIfExists('p2p_merchant_automation_settings');
        Schema::dropIfExists('p2p_merchant_availability_overrides');
        Schema::dropIfExists('p2p_merchant_operating_hours');
        Schema::dropIfExists('p2p_merchant_availability_settings');
        Schema::dropIfExists('p2p_settings_audit_events');
        DB::statement('DROP INDEX IF EXISTS p2p_blocked_counterparty_active_unique');
        Schema::dropIfExists('p2p_blocked_counterparties');
        Schema::dropIfExists('p2p_counterparty_pair_locks');
        Schema::dropIfExists('p2p_user_settings');
    }
};
