<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('p2p_payment_methods', function (Blueprint $table): void {
            $table->text('account_number')->nullable()->change();
        });

        DB::table('p2p_payment_methods')
            ->whereNotNull('account_number')
            ->orderBy('id')
            ->chunkById(500, function ($rows): void {
                foreach ($rows as $row) {
                    DB::table('p2p_payment_methods')
                        ->where('id', $row->id)
                        ->update(['account_number' => Crypt::encryptString((string) $row->account_number)]);
                }
            });

        Schema::table('user_bank_accounts', function (Blueprint $table): void {
            $table->dropUnique('user_bank_account_unique');
            $table->text('account_number')->change();
            $table->string('account_number_hash', 64)->nullable();
        });

        DB::table('user_bank_accounts')
            ->orderBy('id')
            ->chunkById(500, function ($rows): void {
                foreach ($rows as $row) {
                    $accountNumber = (string) $row->account_number;
                    DB::table('user_bank_accounts')
                        ->where('id', $row->id)
                        ->update([
                            'account_number' => Crypt::encryptString($accountNumber),
                            'account_number_hash' => hash_hmac('sha256', $accountNumber, (string) config('app.key')),
                        ]);
                }
            });

        Schema::table('user_bank_accounts', function (Blueprint $table): void {
            $table->string('account_number_hash', 64)->nullable(false)->change();
            $table->unique(
                ['user_id', 'country', 'currency', 'bank_code', 'account_number_hash'],
                'user_bank_account_identity_hash_unique'
            );
        });
    }

    public function down(): void
    {
        Schema::table('user_bank_accounts', function (Blueprint $table): void {
            $table->dropUnique('user_bank_account_identity_hash_unique');
        });

        DB::table('user_bank_accounts')
            ->orderBy('id')
            ->chunkById(500, function ($rows): void {
                foreach ($rows as $row) {
                    DB::table('user_bank_accounts')
                        ->where('id', $row->id)
                        ->update(['account_number' => Crypt::decryptString((string) $row->account_number)]);
                }
            });

        Schema::table('user_bank_accounts', function (Blueprint $table): void {
            $table->dropColumn('account_number_hash');
            $table->string('account_number', 64)->change();
            $table->unique(
                ['user_id', 'country', 'currency', 'bank_code', 'account_number'],
                'user_bank_account_unique'
            );
        });

        DB::table('p2p_payment_methods')
            ->whereNotNull('account_number')
            ->orderBy('id')
            ->chunkById(500, function ($rows): void {
                foreach ($rows as $row) {
                    DB::table('p2p_payment_methods')
                        ->where('id', $row->id)
                        ->update(['account_number' => Crypt::decryptString((string) $row->account_number)]);
                }
            });

        Schema::table('p2p_payment_methods', function (Blueprint $table): void {
            $table->string('account_number', 64)->nullable()->change();
        });
    }
};
