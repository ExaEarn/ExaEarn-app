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
            $table->string('attestation_format', 32)->nullable();
            $table->string('attestation_status', 32)->default('NOT_VERIFIED');
            $table->string('trust_class', 32)->default('SOFTWARE_ONLY');
            $table->char('attestation_digest', 64)->nullable();
            $table->timestamp('attestation_verified_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('smart_access_device_credentials', function (Blueprint $table): void {
            $table->dropColumn([
                'attestation_format',
                'attestation_status',
                'trust_class',
                'attestation_digest',
                'attestation_verified_at',
            ]);
        });
    }
};
