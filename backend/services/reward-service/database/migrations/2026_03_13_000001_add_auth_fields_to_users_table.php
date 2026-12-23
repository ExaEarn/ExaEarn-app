<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (config('auth.shared_identity')) {
            return;
        }

        Schema::table('users', function (Blueprint $table) {
            $table->string('referral_code', 32)->unique()->nullable()->after('email');
            $table->text('two_factor_secret')->nullable()->after('password');
            $table->boolean('two_factor_enabled')->default(false)->after('two_factor_secret');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (config('auth.shared_identity')) {
            return;
        }

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['referral_code', 'two_factor_secret', 'two_factor_enabled']);
        });
    }
};
