<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::getDriverName();
        if (!in_array($driver, ['pgsql', 'sqlite'], true)) {
            return;
        }

        $duplicate = DB::table('custody_addresses')
            ->select('network', 'address')
            ->whereNull('memo_tag')
            ->groupBy('network', 'address')
            ->havingRaw('COUNT(*) > 1')
            ->first();
        if ($duplicate) {
            throw new RuntimeException(
                'Duplicate untagged custody addresses exist; manually reconcile assignments before applying this migration.'
            );
        }

        DB::statement(
            'CREATE UNIQUE INDEX custody_address_untagged_identity ON custody_addresses (network, address) WHERE memo_tag IS NULL'
        );
    }

    public function down(): void
    {
        if (in_array(DB::getDriverName(), ['pgsql', 'sqlite'], true)) {
            DB::statement('DROP INDEX IF EXISTS custody_address_untagged_identity');
        }
    }
};
