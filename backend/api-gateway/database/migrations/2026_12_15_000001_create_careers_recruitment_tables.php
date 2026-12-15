<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('career_departments', function (Blueprint $table): void {
            $table->id(); $table->string('name', 100)->unique(); $table->string('slug', 120)->unique(); $table->text('description')->nullable(); $table->boolean('is_active')->default(true); $table->unsignedInteger('sort_order')->default(0); $table->timestamps();
        });
        Schema::create('career_jobs', function (Blueprint $table): void {
            $table->id(); $table->uuid('job_uuid')->unique(); $table->foreignId('department_id')->constrained('career_departments')->restrictOnDelete(); $table->string('slug', 160)->unique(); $table->string('title', 180); $table->string('location', 160); $table->string('work_type', 40); $table->string('employment_type', 40); $table->text('summary'); $table->longText('description'); $table->json('requirements')->nullable(); $table->json('screening_questions')->nullable(); $table->string('status', 20)->default('draft'); $table->timestamp('published_at')->nullable(); $table->timestamp('closes_at')->nullable(); $table->foreignId('created_by')->nullable()->constrained('admins')->nullOnDelete(); $table->foreignId('updated_by')->nullable()->constrained('admins')->nullOnDelete(); $table->timestamps(); $table->index(['status', 'published_at']);
        });
        Schema::create('career_applications', function (Blueprint $table): void {
            $table->id(); $table->uuid('application_uuid')->unique(); $table->string('reference', 24)->unique(); $table->char('withdrawal_token_hash', 64)->unique(); $table->text('withdrawal_token_encrypted')->nullable(); $table->foreignId('job_id')->constrained('career_jobs')->restrictOnDelete(); $table->text('full_name_encrypted'); $table->string('name_hash', 64)->index(); $table->string('email_hash', 64)->index(); $table->text('email_encrypted'); $table->text('phone_encrypted')->nullable(); $table->text('cover_letter_encrypted')->nullable(); $table->text('experience_encrypted')->nullable(); $table->text('linkedin_encrypted')->nullable(); $table->text('github_encrypted')->nullable(); $table->text('portfolio_encrypted')->nullable(); $table->text('screening_answers_encrypted')->nullable(); $table->boolean('privacy_consent')->default(false); $table->string('privacy_version', 32); $table->timestamp('consented_at'); $table->string('status', 24)->default('submitted'); $table->timestamp('status_changed_at')->nullable(); $table->foreignId('assigned_to')->nullable()->constrained('admins')->nullOnDelete(); $table->timestamp('withdrawn_at')->nullable(); $table->timestamp('deleted_at')->nullable(); $table->timestamps(); $table->index(['job_id', 'status']);
        });
        Schema::create('career_documents', function (Blueprint $table): void {
            $table->id(); $table->uuid('document_uuid')->unique(); $table->foreignId('application_id')->nullable()->constrained('career_applications')->cascadeOnDelete(); $table->foreignId('talent_profile_id')->nullable()->constrained('career_talent_profiles')->cascadeOnDelete(); $table->string('original_name', 255); $table->string('storage_disk', 40)->default('careers_quarantine'); $table->string('storage_path', 500); $table->string('mime_type', 100); $table->unsignedBigInteger('size_bytes'); $table->char('checksum_sha256', 64); $table->string('scan_status', 24)->default('quarantined'); $table->string('scan_reference', 160)->nullable(); $table->timestamp('scanned_at')->nullable(); $table->timestamp('delete_after')->nullable(); $table->timestamps(); $table->index(['scan_status', 'created_at']);
        });
        Schema::create('career_interviews', function (Blueprint $table): void { $table->id(); $table->foreignId('application_id')->constrained('career_applications')->cascadeOnDelete(); $table->timestamp('starts_at'); $table->unsignedSmallInteger('duration_minutes')->default(45); $table->string('format', 40); $table->text('location_encrypted')->nullable(); $table->json('interviewer_admin_ids')->nullable(); $table->text('candidate_message_encrypted')->nullable(); $table->string('status', 20)->default('scheduled'); $table->foreignId('created_by')->nullable()->constrained('admins')->nullOnDelete(); $table->timestamps(); });
        Schema::create('career_evaluations', function (Blueprint $table): void { $table->id(); $table->foreignId('application_id')->constrained('career_applications')->cascadeOnDelete(); $table->foreignId('admin_id')->constrained('admins')->cascadeOnDelete(); $table->string('stage', 24); $table->unsignedTinyInteger('rating')->nullable(); $table->text('feedback_encrypted'); $table->timestamps(); $table->index(['application_id', 'stage']); });
        Schema::create('career_internal_notes', function (Blueprint $table): void { $table->id(); $table->foreignId('application_id')->constrained('career_applications')->cascadeOnDelete(); $table->foreignId('admin_id')->constrained('admins')->cascadeOnDelete(); $table->text('body_encrypted'); $table->timestamps(); });
        Schema::create('career_email_templates', function (Blueprint $table): void { $table->id(); $table->string('event_key', 60)->unique(); $table->string('subject', 200); $table->longText('body'); $table->boolean('is_active')->default(true); $table->foreignId('updated_by')->nullable()->constrained('admins')->nullOnDelete(); $table->timestamps(); });
        $now=now();
        $permissions=['careers.view','careers.jobs.manage','careers.candidates.view','careers.candidates.manage','careers.candidates.delete','careers.documents.view','careers.talent.view','careers.analytics.view','careers.templates.manage'];
        foreach($permissions as $name)DB::table('permissions')->updateOrInsert(['name'=>$name],['created_at'=>$now,'updated_at'=>$now]);
        foreach(['super_admin','admin'] as $roleName){$roleId=DB::table('roles')->where('name',$roleName)->value('id');if(!$roleId)continue;foreach(DB::table('permissions')->whereIn('name',$permissions)->pluck('id') as $permissionId)DB::table('role_permissions')->updateOrInsert(['role_id'=>$roleId,'permission_id'=>$permissionId],['created_at'=>$now,'updated_at'=>$now]);}
        foreach(['application_confirmation'=>'Application received — ExaEarn Careers','review'=>'Your ExaEarn application update','shortlisted'=>'Next steps for your ExaEarn application','interview'=>'Interview invitation — ExaEarn','assessment'=>'Next step for your ExaEarn application','offer'=>'An update on your ExaEarn application','hired'=>'An update on your ExaEarn application','rejected'=>'An update on your ExaEarn application','withdrawn'=>'Your ExaEarn application update'] as $event=>$subject){DB::table('career_email_templates')->updateOrInsert(['event_key'=>$event],['subject'=>$subject,'body'=>"Hello {{name}},\n\nWe have an update regarding {{job}}. Your application reference is {{reference}}. Please contact ExaEarn Support if you need assistance.\n\nExaEarn Talent Team",'is_active'=>true,'created_at'=>$now,'updated_at'=>$now]);}
    }

    public function down(): void
    {
        Schema::dropIfExists('career_email_templates'); Schema::dropIfExists('career_internal_notes'); Schema::dropIfExists('career_evaluations'); Schema::dropIfExists('career_interviews'); Schema::dropIfExists('career_documents'); Schema::dropIfExists('career_applications'); Schema::dropIfExists('career_jobs'); Schema::dropIfExists('career_departments');
        $permissionNames=['careers.view','careers.jobs.manage','careers.candidates.view','careers.candidates.manage','careers.candidates.delete','careers.documents.view','careers.talent.view','careers.analytics.view','careers.templates.manage'];$ids=DB::table('permissions')->whereIn('name',$permissionNames)->pluck('id');DB::table('role_permissions')->whereIn('permission_id',$ids)->delete();DB::table('permissions')->whereIn('id',$ids)->delete();
    }
};
