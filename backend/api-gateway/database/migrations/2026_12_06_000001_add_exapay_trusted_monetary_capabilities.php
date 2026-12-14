<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('exapay_offline_devices', function (Blueprint $table): void {
            $table->string('monetary_device_kind', 32)->default('UNSUPPORTED')->index();
            $table->boolean('protected_monetary_state')->default(false);
            $table->boolean('atomic_debit_credit')->default(false);
            $table->boolean('monotonic_counter')->default(false);
            $table->boolean('anti_rollback')->default(false);
            $table->boolean('real_money_eligible')->default(false);
            $table->json('monetary_capability_evidence')->nullable();
            $table->timestamp('monetary_capability_verified_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('exapay_offline_devices', function (Blueprint $table): void {
            $table->dropColumn([
                'monetary_device_kind', 'protected_monetary_state', 'atomic_debit_credit',
                'monotonic_counter', 'anti_rollback', 'real_money_eligible',
                'monetary_capability_evidence', 'monetary_capability_verified_at',
            ]);
        });
    }
};
