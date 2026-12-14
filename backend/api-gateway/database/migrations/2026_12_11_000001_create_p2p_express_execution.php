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
        Schema::table('p2p_ads', function (Blueprint $table): void {
            if (! Schema::hasColumn('p2p_ads', 'express_enabled')) {
                $table->boolean('express_enabled')->default(false)->index();
            }
        });

        Schema::create('p2p_express_merchant_settings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->boolean('is_enabled')->default(false)->index();
            $table->json('supported_assets')->nullable();
            $table->json('supported_fiat_currencies')->nullable();
            $table->json('supported_payment_methods')->nullable();
            $table->json('supported_regions')->nullable();
            $table->decimal('min_order_amount', 36, 18)->nullable();
            $table->decimal('max_order_amount', 36, 18)->nullable();
            $table->unsignedSmallInteger('max_concurrent_orders')->default(1);
            $table->json('operating_hours')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
        });

        Schema::create('p2p_express_matching_decisions', function (Blueprint $table): void {
            $table->id();
            $table->uuid('decision_uuid')->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('direction', 8);
            $table->string('asset', 16);
            $table->string('fiat_currency', 16);
            $table->string('amount_type', 8);
            $table->decimal('requested_amount', 36, 18);
            $table->string('policy', 24)->default('BALANCED');
            $table->string('score_version', 40);
            $table->json('weights');
            $table->string('outcome', 32)->index();
            $table->unsignedInteger('candidate_count')->default(0);
            $table->foreignId('selected_ad_id')->nullable()->constrained('p2p_ads')->nullOnDelete();
            $table->foreignId('selected_merchant_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'created_at']);
        });

        Schema::create('p2p_express_matching_candidates', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('matching_decision_id')->constrained('p2p_express_matching_decisions')->cascadeOnDelete();
            $table->foreignId('ad_id')->nullable()->constrained('p2p_ads')->nullOnDelete();
            $table->foreignId('merchant_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->boolean('eligible')->default(false);
            $table->string('reason_code', 48)->nullable()->index();
            $table->unsignedSmallInteger('rank')->nullable();
            $table->decimal('score', 10, 4)->nullable();
            $table->json('score_breakdown')->nullable();
            $table->json('snapshot')->nullable();
            $table->timestamps();

            $table->unique(['matching_decision_id', 'ad_id']);
            $table->index(['matching_decision_id', 'rank']);
        });

        Schema::create('p2p_express_quotes', function (Blueprint $table): void {
            $table->id();
            $table->uuid('quote_uuid')->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('ad_id')->constrained('p2p_ads')->restrictOnDelete();
            $table->foreignId('merchant_user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('matching_decision_id')->constrained('p2p_express_matching_decisions')->restrictOnDelete();
            $table->uuid('reservation_id')->nullable()->index();
            $table->foreignId('accepted_trade_id')->nullable()->constrained('p2p_trades')->nullOnDelete();
            $table->string('direction', 8);
            $table->string('asset', 16);
            $table->string('fiat_currency', 16);
            $table->string('amount_type', 8);
            $table->decimal('requested_amount', 36, 18);
            $table->decimal('crypto_amount', 36, 18);
            $table->decimal('fiat_amount', 36, 18);
            $table->decimal('price', 36, 18);
            $table->decimal('effective_rate', 36, 18);
            $table->string('fee_asset', 16);
            $table->decimal('fee_amount', 36, 18);
            $table->decimal('net_amount', 36, 18);
            $table->decimal('total_payable_fiat', 36, 18);
            $table->string('payment_method', 64);
            $table->foreignId('seller_payment_method_id')->nullable()->constrained('p2p_payment_methods')->nullOnDelete();
            $table->string('pricing_version', 64);
            $table->string('status', 20)->default('ACTIVE')->index();
            $table->timestamp('expires_at')->index();
            $table->timestamp('accepted_at')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status', 'expires_at']);
            $table->index(['merchant_user_id', 'status', 'created_at']);
        });

        Schema::create('p2p_express_liquidity_reservations', function (Blueprint $table): void {
            $table->id();
            $table->uuid('reservation_uuid')->unique();
            $table->foreignId('quote_id')->unique()->constrained('p2p_express_quotes')->cascadeOnDelete();
            $table->foreignId('ad_id')->constrained('p2p_ads')->restrictOnDelete();
            $table->foreignId('merchant_user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('customer_user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('financial_reservation_id')->unique();
            $table->decimal('crypto_amount', 36, 18);
            $table->string('asset', 16);
            $table->string('status', 20)->default('ACTIVE')->index();
            $table->timestamp('expires_at')->index();
            $table->timestamp('converted_at')->nullable();
            $table->timestamp('released_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['ad_id', 'status', 'expires_at']);
            $table->index(['customer_user_id', 'status', 'expires_at']);
        });

        Schema::create('p2p_express_idempotency_keys', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('idempotency_key', 160);
            $table->string('operation', 32);
            $table->string('request_hash', 64);
            $table->string('status', 20)->default('PROCESSING');
            $table->uuid('quote_uuid')->nullable();
            $table->uuid('trade_uuid')->nullable();
            $table->json('response_snapshot')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'idempotency_key']);
        });

        Schema::create('p2p_express_execution_events', function (Blueprint $table): void {
            $table->id();
            $table->uuid('event_uuid')->unique();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('quote_id')->nullable()->constrained('p2p_express_quotes')->nullOnDelete();
            $table->foreignId('trade_id')->nullable()->constrained('p2p_trades')->nullOnDelete();
            $table->string('event_type', 64)->index();
            $table->string('delivery_status', 20)->default('PENDING')->index();
            $table->json('payload')->nullable();
            $table->timestamp('occurred_at')->index();
            $table->timestamps();

            $table->index(['delivery_status', 'occurred_at']);
        });

        Schema::create('p2p_express_control_state', function (Blueprint $table): void {
            $table->id();
            $table->string('control_key', 64)->unique();
            $table->boolean('is_enabled')->default(false);
            $table->foreignId('updated_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });

        DB::table('p2p_express_control_state')->insert([
            'control_key' => 'global_pause',
            'is_enabled' => false,
            'updated_by' => null,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        Schema::table('p2p_trades', function (Blueprint $table): void {
            if (! Schema::hasColumn('p2p_trades', 'execution_mode')) {
                $table->string('execution_mode', 16)->default('P2P')->index();
            }
            if (! Schema::hasColumn('p2p_trades', 'express_quote_uuid')) {
                $table->uuid('express_quote_uuid')->nullable()->index();
            }
            if (! Schema::hasColumn('p2p_trades', 'express_matching_decision_uuid')) {
                $table->uuid('express_matching_decision_uuid')->nullable()->index();
            }
        });
    }

    public function down(): void
    {
        Schema::table('p2p_trades', function (Blueprint $table): void {
            $table->dropColumn(['execution_mode', 'express_quote_uuid', 'express_matching_decision_uuid']);
        });
        Schema::dropIfExists('p2p_express_control_state');
        Schema::dropIfExists('p2p_express_execution_events');
        Schema::dropIfExists('p2p_express_idempotency_keys');
        Schema::dropIfExists('p2p_express_liquidity_reservations');
        Schema::dropIfExists('p2p_express_quotes');
        Schema::dropIfExists('p2p_express_matching_candidates');
        Schema::dropIfExists('p2p_express_matching_decisions');
        Schema::dropIfExists('p2p_express_merchant_settings');
        Schema::table('p2p_ads', function (Blueprint $table): void {
            $table->dropColumn('express_enabled');
        });
    }
};
