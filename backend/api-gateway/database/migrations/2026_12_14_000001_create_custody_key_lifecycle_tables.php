<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('custody_wallet_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('custody_wallet_id')->constrained('custody_wallets')->cascadeOnDelete();
            $table->string('event_type');
            $table->json('before_state')->nullable();
            $table->json('after_state')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['event_type', 'created_at']);
        });

        Schema::create('custody_key_enrollments', function (Blueprint $table): void {
            $table->id();
            $table->string('key_reference')->unique();
            $table->string('provider');
            $table->string('network');
            $table->string('public_key');
            $table->string('key_spec')->nullable();
            $table->string('status')->default('PENDING');
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['provider', 'network', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('custody_key_enrollments');
        Schema::dropIfExists('custody_wallet_events');
    }
};
