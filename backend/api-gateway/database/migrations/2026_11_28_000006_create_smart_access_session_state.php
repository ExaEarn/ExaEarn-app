<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('smart_access_account_sessions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->char('device_key_digest', 64);
            $table->string('preferred_method', 32)->default('password');
            $table->timestamp('online_session_expires_at')->nullable();
            $table->timestamp('offline_authorized_until')->nullable();
            $table->timestamp('local_locked_at')->nullable();
            $table->timestamp('revoked_at')->nullable();
            $table->timestamps();
            $table->unique(['user_id', 'device_key_digest']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('smart_access_account_sessions');
    }
};
