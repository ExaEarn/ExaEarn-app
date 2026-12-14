<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('p2p_ads', function (Blueprint $table): void {
            if (! Schema::hasColumn('p2p_ads', 'block_trade_enabled')) {
                $table->boolean('block_trade_enabled')->default(false)->index();
            }
        });

        Schema::table('p2p_trades', function (Blueprint $table): void {
            if (! Schema::hasColumn('p2p_trades', 'block_trade_rfq_uuid')) {
                $table->uuid('block_trade_rfq_uuid')->nullable()->index();
            }
            if (! Schema::hasColumn('p2p_trades', 'block_trade_quote_uuid')) {
                $table->uuid('block_trade_quote_uuid')->nullable()->index();
            }
        });

        Schema::create('block_trade_merchant_profiles', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('classification', 32)->default('BLOCK_TRADE_MERCHANT');
            $table->string('status', 24)->default('PENDING_REVIEW')->index();
            $table->string('kyb_status', 24)->default('NOT_VERIFIED')->index();
            $table->string('risk_status', 24)->default('REVIEW')->index();
            $table->boolean('is_enabled')->default(false)->index();
            $table->json('supported_assets')->nullable();
            $table->json('supported_fiat_currencies')->nullable();
            $table->json('supported_payment_methods')->nullable();
            $table->json('supported_regions')->nullable();
            $table->decimal('min_order_amount', 36, 18)->nullable();
            $table->decimal('max_order_amount', 36, 18)->nullable();
            $table->unsignedSmallInteger('max_concurrent_orders')->default(1);
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('kyb_verified_at')->nullable();
            $table->timestamp('approved_at')->nullable();
            $table->timestamp('reassessed_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['status', 'kyb_status', 'is_enabled']);
        });

        Schema::create('block_trade_rfqs', function (Blueprint $table): void {
            $table->id();
            $table->uuid('rfq_uuid')->unique();
            $table->foreignId('customer_user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('target_ad_id')->nullable()->constrained('p2p_ads')->nullOnDelete();
            $table->string('direction', 8);
            $table->string('asset', 16);
            $table->string('fiat_currency', 16);
            $table->string('amount_type', 8);
            $table->decimal('requested_amount', 36, 18);
            $table->foreignId('seller_payment_method_id')->nullable()->constrained('p2p_payment_methods')->nullOnDelete();
            $table->string('payment_method', 64);
            $table->string('settlement_preference', 32)->default('STANDARD');
            $table->string('status', 24)->default('SUBMITTED')->index();
            $table->uuid('accepted_quote_uuid')->nullable()->index();
            $table->string('risk_assessment_reference', 64)->nullable();
            $table->timestamp('expires_at')->index();
            $table->timestamp('accepted_at')->nullable();
            $table->timestamp('cancelled_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->index(['customer_user_id', 'status', 'expires_at']);
            $table->index(['asset', 'fiat_currency', 'direction', 'status', 'expires_at']);
        });

        Schema::create('block_trade_rfq_recipients', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('rfq_id')->constrained('block_trade_rfqs')->cascadeOnDelete();
            $table->foreignId('provider_user_id')->constrained('users')->cascadeOnDelete();
            $table->unsignedSmallInteger('distribution_rank');
            $table->decimal('selection_score', 10, 4)->default(0);
            $table->string('status', 20)->default('INVITED')->index();
            $table->timestamp('invited_at');
            $table->timestamps();

            $table->unique(['rfq_id', 'provider_user_id']);
            $table->index(['provider_user_id', 'status', 'invited_at']);
        });

        Schema::create('block_trade_quotes', function (Blueprint $table): void {
            $table->id();
            $table->uuid('quote_uuid')->unique();
            $table->foreignId('rfq_id')->constrained('block_trade_rfqs')->cascadeOnDelete();
            $table->foreignId('provider_user_id')->constrained('users')->restrictOnDelete();
            $table->foreignId('ad_id')->constrained('p2p_ads')->restrictOnDelete();
            $table->unsignedSmallInteger('quote_version')->default(1);
            $table->string('asset', 16);
            $table->string('fiat_currency', 16);
            $table->decimal('crypto_amount', 36, 18);
            $table->decimal('fiat_amount', 36, 18);
            $table->decimal('price', 36, 18);
            $table->decimal('effective_rate', 36, 18);
            $table->string('fee_asset', 16);
            $table->decimal('platform_fee', 36, 18);
            $table->decimal('net_crypto_amount', 36, 18);
            $table->decimal('total_payable_fiat', 36, 18);
            $table->string('payment_method', 64);
            $table->foreignId('seller_payment_method_id')->nullable()->constrained('p2p_payment_methods')->nullOnDelete();
            $table->uuid('reservation_id')->nullable()->index();
            $table->string('pricing_version', 64);
            $table->string('status', 20)->default('ACTIVE')->index();
            $table->timestamp('expires_at')->index();
            $table->timestamp('accepted_at')->nullable();
            $table->timestamp('rejected_at')->nullable();
            $table->foreignId('accepted_trade_id')->nullable()->constrained('p2p_trades')->nullOnDelete();
            $table->json('fee_snapshot');
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->unique(['rfq_id', 'provider_user_id', 'quote_version']);
            $table->index(['provider_user_id', 'status', 'expires_at']);
        });

        Schema::create('block_trade_reservations', function (Blueprint $table): void {
            $table->id();
            $table->uuid('reservation_uuid')->unique();
            $table->foreignId('quote_id')->unique()->constrained('block_trade_quotes')->cascadeOnDelete();
            $table->foreignId('ad_id')->constrained('p2p_ads')->restrictOnDelete();
            $table->foreignId('provider_user_id')->constrained('users')->restrictOnDelete();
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

        Schema::create('block_trade_idempotency_keys', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('idempotency_key', 160);
            $table->string('operation', 32);
            $table->string('request_hash', 64);
            $table->string('status', 20)->default('PROCESSING');
            $table->json('response_snapshot')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'idempotency_key']);
        });

        Schema::create('block_trade_audit_events', function (Blueprint $table): void {
            $table->id();
            $table->uuid('event_uuid')->unique();
            $table->foreignId('actor_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('rfq_id')->nullable()->constrained('block_trade_rfqs')->nullOnDelete();
            $table->foreignId('quote_id')->nullable()->constrained('block_trade_quotes')->nullOnDelete();
            $table->foreignId('trade_id')->nullable()->constrained('p2p_trades')->nullOnDelete();
            $table->string('event_type', 64)->index();
            $table->json('payload')->nullable();
            $table->timestamp('occurred_at')->index();
            $table->timestamps();

            $table->index(['rfq_id', 'occurred_at']);
            $table->index(['quote_id', 'occurred_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('block_trade_audit_events');
        Schema::dropIfExists('block_trade_idempotency_keys');
        Schema::dropIfExists('block_trade_reservations');
        Schema::dropIfExists('block_trade_quotes');
        Schema::dropIfExists('block_trade_rfq_recipients');
        Schema::dropIfExists('block_trade_rfqs');
        Schema::dropIfExists('block_trade_merchant_profiles');

        Schema::table('p2p_trades', function (Blueprint $table): void {
            $table->dropColumn(['block_trade_rfq_uuid', 'block_trade_quote_uuid']);
        });
        Schema::table('p2p_ads', function (Blueprint $table): void {
            $table->dropColumn('block_trade_enabled');
        });
    }
};
