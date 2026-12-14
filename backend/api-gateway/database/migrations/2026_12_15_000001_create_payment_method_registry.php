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
        Schema::create('payment_method_registry', function (Blueprint $table): void {
            $table->id();
            $table->string('method_type', 64)->unique();
            $table->string('provider_name', 120);
            $table->string('display_name', 120);
            $table->text('logo_url')->nullable();
            $table->jsonb('countries')->nullable();
            $table->jsonb('currencies')->nullable();
            $table->jsonb('supported_modes')->nullable();
            $table->jsonb('capabilities')->nullable();
            $table->jsonb('requirements')->nullable();
            $table->jsonb('limits')->nullable();
            $table->jsonb('fees')->nullable();
            $table->string('status', 32)->default('PENDING_APPROVAL');
            $table->string('provider_approval_status', 32)->default('PENDING');
            $table->string('provider_approval_reference', 160)->nullable();
            $table->foreignId('created_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->foreignId('last_modified_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->foreignId('approved_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->foreignId('reviewed_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->foreignId('activated_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->timestamps();

            $table->index(['status', 'provider_approval_status'], 'payment_method_registry_availability_index');
        });

        foreach ([
            ['Bank Transfer', 'Bank Transfer'],
            ['Opay', 'OPay'],
            ['Airtel Money', 'Airtel Money'],
            ['PalmPay', 'PalmPay'],
            ['Smartcash PSB', 'Smartcash PSB'],
            ['ExaPay', 'ExaPay'],
            ['Moniepoint', 'Moniepoint'],
            ['Kuda', 'Kuda'],
            ['Regional Mobile Money', 'Regional Mobile Money'],
        ] as [$methodType, $providerName]) {
            DB::table('payment_method_registry')->insert([
                'method_type' => $methodType,
                'provider_name' => $providerName,
                'display_name' => $providerName,
                'status' => 'PENDING_APPROVAL',
                'provider_approval_status' => 'PENDING',
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        if (Schema::hasTable('permissions')) {
            foreach (['payment_methods.manage', 'payment_methods.approve', 'payment_methods.activate'] as $permission) {
                DB::table('permissions')->insertOrIgnore([
                    'name' => $permission,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('permissions') && Schema::hasTable('role_permissions')) {
            $permissionIds = DB::table('permissions')
                ->whereIn('name', ['payment_methods.manage', 'payment_methods.approve', 'payment_methods.activate'])
                ->pluck('id');
            DB::table('role_permissions')->whereIn('permission_id', $permissionIds)->delete();
            DB::table('permissions')->whereIn('id', $permissionIds)->delete();
        }

        Schema::dropIfExists('payment_method_registry');
    }
};
