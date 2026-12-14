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
        Schema::create('smart_access_offline_authorizations', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('device_credential_id')->nullable()->constrained('smart_access_device_credentials')->nullOnDelete();
            $table->uuid('authorization_uuid')->unique();
            $table->char('device_key_digest', 64);
            $table->char('environment_digest', 64);
            $table->json('capabilities');
            $table->unsignedBigInteger('trust_epoch');
            $table->text('authorization_payload');
            $table->text('signature');
            $table->timestamp('issued_at');
            $table->timestamp('expires_at');
            $table->timestamp('renewed_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'device_key_digest', 'revoked_at']);
        });
    }

    public function down(): void
    {
        if (Schema::hasTable('smart_access_offline_authorizations')
            && DB::table('smart_access_offline_authorizations')->whereNull('revoked_at')->where('expires_at', '>', now())->exists()) {
            throw new RuntimeException('Active offline authorizations exist; revoke them before rolling back.');
        }
        Schema::dropIfExists('smart_access_offline_authorizations');
    }
};
