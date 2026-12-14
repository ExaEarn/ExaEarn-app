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
        Schema::create('smart_access_device_credentials', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('public_key_digest', 64)->unique();
            $table->text('public_key_pem');
            $table->string('security_level', 64)->default('UNKNOWN');
            $table->timestamp('enrolled_at');
            $table->timestamp('last_used_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'revoked_at']);
        });

        Schema::create('smart_access_login_challenges', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->char('challenge_digest', 64)->unique();
            $table->string('purpose', 32)->default('login');
            $table->timestamp('expires_at');
            $table->timestamp('consumed_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'expires_at']);
        });
    }

    public function down(): void
    {
        if (Schema::hasTable('smart_access_device_credentials')
            && DB::table('smart_access_device_credentials')->whereNull('revoked_at')->exists()) {
            throw new RuntimeException('Active Smart Access device credentials exist; revoke them before rolling back.');
        }
        Schema::dropIfExists('smart_access_login_challenges');
        Schema::dropIfExists('smart_access_device_credentials');
    }
};
