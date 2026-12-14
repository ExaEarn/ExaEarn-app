<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('exalaunch_distribution_providers', function (Blueprint $table): void {
            $table->string('integration_status', 40)->default('UNCONFIGURED')->change();
            $table->timestamp('last_checked_at')->nullable();
            $table->text('last_error')->nullable();
            $table->boolean('credentials_required')->default(false);
        });

        Schema::table('exalaunch_distribution_records', function (Blueprint $table): void {
            $table->string('token_visibility_status', 40)->default('NOT_CHECKED');
            $table->decimal('price_usd', 36, 18)->nullable();
            $table->decimal('liquidity_usd', 36, 18)->nullable();
            $table->decimal('volume_24h_usd', 36, 18)->nullable();
            $table->decimal('market_cap_usd', 36, 18)->nullable();
            $table->decimal('fdv_usd', 36, 18)->nullable();
            $table->unsignedBigInteger('txns_24h')->nullable();
            $table->timestamp('pair_created_at')->nullable();
            $table->timestamp('last_checked_at')->nullable();
            $table->jsonb('provider_payload')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('exalaunch_distribution_records', function (Blueprint $table): void {
            $table->dropColumn([
                'token_visibility_status',
                'price_usd',
                'liquidity_usd',
                'volume_24h_usd',
                'market_cap_usd',
                'fdv_usd',
                'txns_24h',
                'pair_created_at',
                'last_checked_at',
                'provider_payload',
            ]);
        });
        Schema::table('exalaunch_distribution_providers', function (Blueprint $table): void {
            $table->dropColumn(['last_checked_at', 'last_error', 'credentials_required']);
            $table->string('integration_status', 32)->default('UNVERIFIED')->change();
        });
    }
};
