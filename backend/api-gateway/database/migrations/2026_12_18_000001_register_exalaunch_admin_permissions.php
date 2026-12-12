<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const PERMISSIONS = [
        'exalaunch.view',
        'exalaunch.operations',
        'exalaunch.distribution.review',
        'exalaunch.governance.approve',
    ];

    public function up(): void
    {
        if (Schema::hasTable('exalaunch_distribution_verifications')) {
            Schema::table('exalaunch_distribution_verifications', function (Blueprint $table): void {
                if (!Schema::hasColumn('exalaunch_distribution_verifications', 'reviewed_by')) {
                    $table->foreignId('reviewed_by')->nullable()->after('review_reason')->constrained('admins')->nullOnDelete();
                }
                if (!Schema::hasColumn('exalaunch_distribution_verifications', 'reviewed_at')) {
                    $table->timestamp('reviewed_at')->nullable()->after('reviewed_by');
                }
            });
        }

        if (!Schema::hasTable('permissions') || !Schema::hasTable('roles') || !Schema::hasTable('role_permissions')) {
            throw new RuntimeException('Admin RBAC tables must exist before ExaLaunch permissions are registered.');
        }

        $now = now();
        foreach (self::PERMISSIONS as $name) {
            DB::table('permissions')->updateOrInsert(['name' => $name], ['created_at' => $now, 'updated_at' => $now]);
        }

        $viewId = DB::table('permissions')->where('name', 'exalaunch.view')->value('id');
        $operationsId = DB::table('permissions')->where('name', 'exalaunch.operations')->value('id');
        $distributionId = DB::table('permissions')->where('name', 'exalaunch.distribution.review')->value('id');
        $governanceId = DB::table('permissions')->where('name', 'exalaunch.governance.approve')->value('id');

        foreach (['super_admin', 'admin'] as $roleName) {
            $roleId = DB::table('roles')->where('name', $roleName)->value('id');
            if (!$roleId) {
                continue;
            }
            foreach ([$viewId, $operationsId, $distributionId, $governanceId] as $permissionId) {
                DB::table('role_permissions')->updateOrInsert(
                    ['role_id' => $roleId, 'permission_id' => $permissionId],
                    ['created_at' => $now, 'updated_at' => $now],
                );
            }
        }

        $auditorRoleId = DB::table('roles')->where('name', 'auditor')->value('id');
        if ($auditorRoleId) {
            DB::table('role_permissions')->updateOrInsert(
                ['role_id' => $auditorRoleId, 'permission_id' => $viewId],
                ['created_at' => $now, 'updated_at' => $now],
            );
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('exalaunch_distribution_verifications')) {
            Schema::table('exalaunch_distribution_verifications', function (Blueprint $table): void {
                if (Schema::hasColumn('exalaunch_distribution_verifications', 'reviewed_by')) {
                    $table->dropConstrainedForeignId('reviewed_by');
                }
                if (Schema::hasColumn('exalaunch_distribution_verifications', 'reviewed_at')) {
                    $table->dropColumn('reviewed_at');
                }
            });
        }

        if (!Schema::hasTable('permissions')) {
            return;
        }
        $ids = DB::table('permissions')->whereIn('name', self::PERMISSIONS)->pluck('id');
        if (Schema::hasTable('role_permissions')) {
            DB::table('role_permissions')->whereIn('permission_id', $ids)->delete();
        }
        DB::table('permissions')->whereIn('id', $ids)->delete();
    }
};
