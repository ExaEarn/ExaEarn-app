<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('exalaunch_distribution_providers', function (Blueprint $table): void {
            $table->id();
            $table->string('code', 80)->unique();
            $table->string('name', 120);
            $table->string('category', 80);
            $table->string('network', 32)->default('SOLANA');
            $table->string('integration_status', 32)->default('UNVERIFIED');
            $table->string('verification_mode', 32)->default('MANUAL');
            $table->jsonb('capabilities')->nullable();
            $table->jsonb('metadata')->nullable();
            $table->timestamps();
        });

        Schema::create('exalaunch_distribution_records', function (Blueprint $table): void {
            $table->id();
            $table->uuid('public_id')->unique();
            $table->foreignId('project_id')->constrained('exalaunch_projects')->cascadeOnDelete();
            $table->foreignId('provider_id')->constrained('exalaunch_distribution_providers')->cascadeOnDelete();
            $table->string('status', 32)->default('UNKNOWN');
            $table->string('market_pair')->nullable();
            $table->string('external_url')->nullable();
            $table->timestamp('last_verified_at')->nullable();
            $table->jsonb('verification_evidence')->nullable();
            $table->jsonb('metadata')->nullable();
            $table->timestamps();
            $table->unique(['project_id', 'provider_id']);
        });

        Schema::create('exalaunch_distribution_verifications', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('record_id')->constrained('exalaunch_distribution_records')->cascadeOnDelete();
            $table->foreignId('requested_by')->constrained('users')->cascadeOnDelete();
            $table->string('status', 32)->default('PENDING');
            $table->string('requested_status', 32);
            $table->string('external_url')->nullable();
            $table->jsonb('evidence')->nullable();
            $table->string('review_reason')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('exalaunch_distribution_verifications');
        Schema::dropIfExists('exalaunch_distribution_records');
        Schema::dropIfExists('exalaunch_distribution_providers');
    }
};
