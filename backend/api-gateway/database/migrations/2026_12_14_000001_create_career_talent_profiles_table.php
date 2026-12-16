<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('career_talent_profiles', function (Blueprint $table): void {
            $table->id(); $table->uuid('profile_uuid')->unique(); $table->string('reference', 24)->unique(); $table->text('full_name_encrypted'); $table->string('email_hash', 64)->unique(); $table->text('email_encrypted'); $table->text('department_encrypted')->nullable(); $table->text('linkedin_encrypted')->nullable(); $table->text('portfolio_encrypted')->nullable(); $table->boolean('communication_consent')->default(false); $table->string('consent_version', 32); $table->timestamp('consented_at')->nullable(); $table->timestamp('consent_withdrawn_at')->nullable(); $table->string('consent_token_hash', 64)->unique(); $table->text('consent_token_encrypted')->nullable(); $table->string('status', 20)->default('active'); $table->timestamp('delete_after')->nullable(); $table->timestamps();
        });
    }

    public function down(): void { Schema::dropIfExists('career_talent_profiles'); }
};
