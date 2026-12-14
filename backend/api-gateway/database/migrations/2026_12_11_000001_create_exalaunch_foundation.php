<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('exalaunch_projects', function (Blueprint $table): void {
            $table->id();
            $table->uuid('public_id')->unique();
            $table->foreignId('owner_user_id')->constrained('users')->cascadeOnDelete();
            $table->string('name', 180);
            $table->string('slug', 200)->unique();
            $table->string('status', 32)->default('DRAFT');
            $table->string('network', 32)->default('SOLANA');
            $table->string('launch_mode', 32)->default('SANDBOX');
            $table->jsonb('project_metadata')->nullable();
            $table->jsonb('risk_flags')->nullable();
            $table->timestamps();
        });

        Schema::create('exalaunch_tokens', function (Blueprint $table): void {
            $table->id();
            $table->uuid('public_id')->unique();
            $table->foreignId('project_id')->constrained('exalaunch_projects')->cascadeOnDelete();
            $table->string('name', 80);
            $table->string('symbol', 12);
            $table->string('standard', 32)->default('SPL');
            $table->decimal('total_supply', 36, 18);
            $table->unsignedTinyInteger('decimals')->default(9);
            $table->string('mint_address')->nullable();
            $table->string('status', 32)->default('CONFIGURATION_DRAFT');
            $table->jsonb('authorities')->nullable();
            $table->jsonb('metadata')->nullable();
            $table->timestamps();
            $table->unique(['project_id', 'symbol']);
        });

        Schema::create('exalaunch_allocations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('token_id')->constrained('exalaunch_tokens')->cascadeOnDelete();
            $table->string('name', 80);
            $table->decimal('percentage', 8, 4);
            $table->decimal('quantity', 36, 18);
            $table->jsonb('vesting')->nullable();
            $table->timestamps();
        });

        Schema::create('exalaunch_launches', function (Blueprint $table): void {
            $table->id();
            $table->uuid('public_id')->unique();
            $table->foreignId('project_id')->constrained('exalaunch_projects')->cascadeOnDelete();
            $table->foreignId('token_id')->constrained('exalaunch_tokens')->cascadeOnDelete();
            $table->string('provider', 80);
            $table->string('status', 32)->default('PREVIEW');
            $table->jsonb('configuration')->nullable();
            $table->jsonb('provider_response')->nullable();
            $table->string('idempotency_key', 160)->unique();
            $table->timestamps();
        });

        Schema::create('exalaunch_audit_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('project_id')->constrained('exalaunch_projects')->cascadeOnDelete();
            $table->foreignId('actor_user_id')->constrained('users')->cascadeOnDelete();
            $table->string('action', 120);
            $table->jsonb('metadata')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('exalaunch_audit_events');
        Schema::dropIfExists('exalaunch_launches');
        Schema::dropIfExists('exalaunch_allocations');
        Schema::dropIfExists('exalaunch_tokens');
        Schema::dropIfExists('exalaunch_projects');
    }
};
