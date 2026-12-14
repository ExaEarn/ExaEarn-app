<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('trading_guideline_records', function (Blueprint $table): void {
            $table->id();
            $table->string('resource_type', 32);
            $table->string('slug', 140);
            $table->string('category_id', 64)->nullable();
            $table->string('language', 12)->default('en');
            $table->string('title')->nullable();
            $table->text('summary')->nullable();
            $table->json('payload');
            $table->string('version', 40);
            $table->string('publication_status', 16)->default('DRAFT');
            $table->timestamp('effective_at')->nullable();
            $table->json('applicable_modes')->nullable();
            $table->json('merchant_categories')->nullable();
            $table->json('jurisdictions')->nullable();
            $table->boolean('acknowledgment_required')->default(false);
            $table->foreignId('created_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->foreignId('authorized_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->timestamp('authorized_at')->nullable();
            $table->timestamps();

            $table->unique(['resource_type', 'slug', 'language', 'version'], 'trading_guideline_records_version_unique');
            $table->index(['resource_type', 'language', 'publication_status', 'effective_at'], 'trading_guideline_records_public_index');
            $table->index(['category_id', 'language', 'publication_status'], 'trading_guideline_records_category_index');
        });

        Schema::create('trading_guideline_acknowledgments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('guideline_record_id')->constrained('trading_guideline_records')->cascadeOnDelete();
            $table->timestamp('accepted_at');
            $table->timestamps();
            $table->unique(['user_id', 'guideline_record_id'], 'trading_guideline_ack_user_record_unique');
        });

        Schema::create('trading_guideline_feedback', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('guideline_record_id')->constrained('trading_guideline_records')->cascadeOnDelete();
            $table->boolean('helpful');
            $table->timestamps();
            $table->unique(['user_id', 'guideline_record_id'], 'trading_guideline_feedback_user_record_unique');
        });

        if (Schema::hasTable('permissions')) {
            foreach (['trading_guidelines.manage', 'trading_guidelines.authorize'] as $permission) {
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
                ->whereIn('name', ['trading_guidelines.manage', 'trading_guidelines.authorize'])
                ->pluck('id');
            DB::table('role_permissions')->whereIn('permission_id', $permissionIds)->delete();
            DB::table('permissions')->whereIn('id', $permissionIds)->delete();
        }

        Schema::dropIfExists('trading_guideline_feedback');
        Schema::dropIfExists('trading_guideline_acknowledgments');
        Schema::dropIfExists('trading_guideline_records');
    }
};
