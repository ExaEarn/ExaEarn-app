<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('custody_withdrawal_approvals', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('custody_withdrawal_id')->constrained('custody_withdrawals')->cascadeOnDelete();
            $table->foreignId('admin_id')->constrained('users')->restrictOnDelete();
            $table->string('decision')->default('APPROVED');
            $table->timestamp('expires_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->unique(['custody_withdrawal_id', 'admin_id'], 'custody_withdrawal_admin_approval');
            $table->index(['custody_withdrawal_id', 'decision']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('custody_withdrawal_approvals');
    }
};
