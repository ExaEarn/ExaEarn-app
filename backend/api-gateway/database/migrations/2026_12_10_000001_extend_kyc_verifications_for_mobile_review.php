<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('kyc_verifications', function (Blueprint $table): void {
            $table->string('document_back')->nullable();
            $table->text('personal_info')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('kyc_verifications', function (Blueprint $table): void {
            $table->dropColumn(['document_back', 'personal_info']);
        });
    }
};
