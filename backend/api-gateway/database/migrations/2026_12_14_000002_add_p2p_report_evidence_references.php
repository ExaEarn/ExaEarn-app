<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (!Schema::hasColumn('p2p_user_reports', 'evidence_references')) {
            Schema::table('p2p_user_reports', function (Blueprint $table): void {
                $table->json('evidence_references')->nullable();
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('p2p_user_reports', 'evidence_references')) {
            Schema::table('p2p_user_reports', function (Blueprint $table): void {
                $table->dropColumn('evidence_references');
            });
        }
    }
};
