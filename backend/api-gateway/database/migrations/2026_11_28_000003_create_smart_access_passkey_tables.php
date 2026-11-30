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
        Schema::create('smart_access_passkey_credentials', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->char('credential_id_hash', 64);
            $table->text('credential_id');
            $table->text('credential_public_key');
            $table->string('aaguid', 36)->nullable();
            $table->json('transports')->nullable();
            $table->unsignedBigInteger('sign_count')->default(0);
            $table->timestamp('enrolled_at');
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();
            $table->unique(['user_id', 'credential_id_hash']);
        });

        Schema::create('smart_access_passkey_challenges', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->char('challenge_digest', 64)->unique();
            $table->string('purpose', 16);
            $table->timestamp('expires_at');
            $table->timestamp('consumed_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        if (Schema::hasTable('smart_access_passkey_credentials')
            && DB::table('smart_access_passkey_credentials')->whereNull('revoked_at')->exists()) {
            throw new RuntimeException('Active passkey credentials exist; revoke them before rolling back.');
        }
        Schema::dropIfExists('smart_access_passkey_challenges');
        Schema::dropIfExists('smart_access_passkey_credentials');
    }
};
