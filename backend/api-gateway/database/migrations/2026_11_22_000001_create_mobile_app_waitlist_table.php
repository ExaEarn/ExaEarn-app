<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('mobile_app_waitlist', function (Blueprint $table): void {
            $table->id();
            $table->string('full_name', 120);
            $table->string('email', 254);
            $table->string('email_normalized', 254);
            $table->string('platform', 16);
            $table->string('country', 80)->nullable();
            $table->string('phone', 32)->nullable();
            $table->timestamp('consented_at');
            $table->string('consent_version', 24);
            $table->string('status', 20)->default('active');
            $table->char('email_verification_token_hash', 64)->nullable()->unique();
            $table->char('unsubscribe_token_hash', 64)->unique();
            $table->timestamp('email_verified_at')->nullable();
            $table->timestamps();

            $table->unique(['email_normalized', 'platform'], 'mobile_app_waitlist_email_platform_unique');
            $table->index(['platform', 'status', 'created_at'], 'mobile_app_waitlist_platform_status_created_index');
            $table->index(['status', 'email_verified_at'], 'mobile_app_waitlist_status_verified_index');
            $table->index('country');
        });

        if (Schema::hasTable('permissions') && Schema::hasTable('roles') && Schema::hasTable('role_permissions')) {
            foreach (['app_waitlist.view', 'app_waitlist.export', 'app_waitlist.manage'] as $name) {
                DB::table('permissions')->insertOrIgnore([
                    'name' => $name,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            $superAdminRoleId = DB::table('roles')->where('name', 'super_admin')->value('id');
            if ($superAdminRoleId) {
                $permissionIds = DB::table('permissions')
                    ->whereIn('name', ['app_waitlist.view', 'app_waitlist.export', 'app_waitlist.manage'])
                    ->pluck('id');
                foreach ($permissionIds as $permissionId) {
                    DB::table('role_permissions')->insertOrIgnore([
                        'role_id' => $superAdminRoleId,
                        'permission_id' => $permissionId,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('mobile_app_waitlist');
        if (Schema::hasTable('permissions') && Schema::hasTable('role_permissions')) {
            $permissionIds = DB::table('permissions')
                ->whereIn('name', ['app_waitlist.view', 'app_waitlist.export', 'app_waitlist.manage'])
                ->pluck('id');
            DB::table('role_permissions')->whereIn('permission_id', $permissionIds)->delete();
            DB::table('permissions')->whereIn('id', $permissionIds)->delete();
        }
    }
};
