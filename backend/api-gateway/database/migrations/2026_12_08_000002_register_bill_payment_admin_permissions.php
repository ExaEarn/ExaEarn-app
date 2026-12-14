<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const PERMISSIONS = [
        'bill_payments.view',
        'bill_payments.manage',
        'bill_payments.reconcile',
    ];

    public function up(): void
    {
        if (! Schema::hasTable('permissions') || ! Schema::hasTable('roles') || ! Schema::hasTable('role_permissions')) {
            throw new RuntimeException('Admin RBAC tables must exist before Bill Payments permissions are registered.');
        }

        $now = now();
        foreach (self::PERMISSIONS as $name) {
            DB::table('permissions')->updateOrInsert(['name' => $name], ['created_at' => $now, 'updated_at' => $now]);
        }

        $adminRoleIds = DB::table('roles')->whereIn('name', ['admin', 'moderator'])->pluck('id');
        $viewId = DB::table('permissions')->where('name', 'bill_payments.view')->value('id');
        foreach ($adminRoleIds as $roleId) {
            DB::table('role_permissions')->updateOrInsert(
                ['role_id' => $roleId, 'permission_id' => $viewId],
                ['created_at' => $now, 'updated_at' => $now],
            );
        }

        $adminRoleId = DB::table('roles')->where('name', 'admin')->value('id');
        if ($adminRoleId) {
            foreach (['bill_payments.manage', 'bill_payments.reconcile'] as $name) {
                $permissionId = DB::table('permissions')->where('name', $name)->value('id');
                DB::table('role_permissions')->updateOrInsert(
                    ['role_id' => $adminRoleId, 'permission_id' => $permissionId],
                    ['created_at' => $now, 'updated_at' => $now],
                );
            }
        }
    }

    public function down(): void
    {
        if (! Schema::hasTable('permissions')) {
            return;
        }

        $permissionIds = DB::table('permissions')->whereIn('name', self::PERMISSIONS)->pluck('id');
        if (Schema::hasTable('role_permissions')) {
            DB::table('role_permissions')->whereIn('permission_id', $permissionIds)->delete();
        }
        DB::table('permissions')->whereIn('id', $permissionIds)->delete();
    }
};
