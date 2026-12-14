<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('smart_access_device_credentials', function (Blueprint $table): void {
            $table->string('app_attest_key_id', 256)->nullable()->index();
            $table->unsignedBigInteger('app_attest_counter')->nullable();
            $table->char('app_attest_binding_digest', 64)->nullable();
            $table->timestamp('app_attest_verified_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('smart_access_device_credentials', function (Blueprint $table): void {
            $table->dropColumn([
                'app_attest_key_id',
                'app_attest_counter',
                'app_attest_binding_digest',
                'app_attest_verified_at',
            ]);
        });
    }
};
