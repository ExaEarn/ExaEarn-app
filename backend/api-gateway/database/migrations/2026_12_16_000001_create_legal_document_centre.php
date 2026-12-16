<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private array $documents = [
        'terms' => ['Terms of Service', 'Core terms', 'Account eligibility|Account security|Service availability|Fees and transactions|Third-party services|Changes and complaints'],
        'privacy' => ['Privacy Notice', 'Privacy', 'Information collected|How information is used|Sharing and service providers|Security and retention|Your choices and requests|Contact and complaints'],
        'risk-disclosure' => ['Risk Disclosure', 'Risk', 'Digital-asset price risk|Trading and leverage risk|Custody and access risk|Payment and settlement risk|Third-party and technology risk|No guarantee of outcome'],
        'trading-rules' => ['Trading Rules', 'Trading', 'Market access and eligibility|Orders and execution|Market integrity|Fees and disclosures|Liquidation and settlement|Disputes and support'],
        'acceptable-use' => ['Acceptable Use Policy', 'Conduct', 'Account security|Prohibited conduct|Abuse and circumvention|Investigation and restrictions|Reporting concerns'],
        'aml-kyc' => ['AML & Identity Verification Notice', 'Compliance', 'Identity and business verification|Screening and monitoring|Source of funds information|Information sharing and retention|Review and escalation'],
        'fees' => ['Fees & Charges Disclosure', 'Financial services', 'Trading charges|Payment and provider charges|Conversion and settlement|Where charges are shown|Fee changes and support'],
        'custody' => ['Custody & Asset Safeguards Notice', 'Custody', 'Asset control and records|Custody arrangements|Access safeguards|Third-party dependencies|Limits and risks'],
        'withdrawals' => ['Withdrawals Policy', 'Financial services', 'Eligibility and verification|Processing and network fees|Address and network accuracy|Review and delays|Requests for assistance'],
        'p2p-disputes' => ['P2P Trading & Disputes Policy', 'P2P', 'Counterparty responsibilities|Payment evidence|Escrow and release controls|Dispute review|Fraud and safety'],
        'exapay' => ['ExaPay Service Terms', 'Payments', 'Supported payment features|Availability and providers|Payment authorization|Reversals and disputes|Offline payment limitations'],
        'exacard' => ['ExaCard Service Terms', 'Cards', 'Issuing provider and eligibility|Card use and restrictions|Fees and limits|Lost cards and disputes|Availability and closure'],
        'token-creation' => ['Token Creation & Distribution Policy', 'Digital assets', 'Project eligibility|Token information and accuracy|Review and risk controls|Distribution restrictions|Suspension and complaints'],
        'rewards' => ['Rewards & Earn Product Disclosure', 'Rewards', 'Product eligibility|Rates and calculations|Lockups and withdrawals|Provider and protocol risks|No guaranteed return'],
        'ai-tools' => ['AI Tools Disclosure', 'Technology', 'Tool capabilities and limitations|Human review and user control|Data handling|Trading and financial risk|Availability and reporting'],
        'third-party-providers' => ['Third-Party Providers Notice', 'Providers', 'Provider roles|Information shared|Provider availability|Separate terms and complaints|Service changes'],
        'complaints' => ['Complaints & Support Procedure', 'Support', 'How to submit a complaint|Information to include|Review and updates|Escalation and external processes|Privacy and record keeping'],
    ];

    public function up(): void
    {
        Schema::create('legal_documents', function (Blueprint $table): void {
            $table->id();
            $table->string('slug', 80)->unique();
            $table->string('title', 180);
            $table->string('category', 80);
            $table->string('description', 500)->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('legal_document_versions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('document_id')->constrained('legal_documents')->cascadeOnDelete();
            $table->string('version', 40);
            $table->string('region_code', 12)->default('GLOBAL');
            $table->json('content');
            $table->string('status', 32)->default('REVIEW_DRAFT');
            $table->boolean('required_for_registration')->default(false);
            $table->boolean('requires_login_acceptance')->default(false);
            $table->boolean('material_change')->default(false);
            $table->timestamp('effective_at')->nullable();
            $table->timestamp('published_at')->nullable();
            $table->foreignId('created_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->foreignId('legal_reviewer_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->string('legal_reviewer_name', 180)->nullable();
            $table->string('legal_reviewer_qualification', 180)->nullable();
            $table->string('legal_review_reference', 255)->nullable();
            $table->timestamp('legal_reviewed_at')->nullable();
            $table->foreignId('approved_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->text('review_notes')->nullable();
            $table->timestamps();
            $table->unique(['document_id', 'version', 'region_code'], 'legal_version_region_unique');
            $table->index(['document_id', 'region_code', 'status', 'effective_at'], 'legal_published_lookup');
        });

        Schema::create('legal_audit_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('legal_document_version_id')->nullable()->constrained('legal_document_versions')->nullOnDelete();
            $table->foreignId('admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->string('event', 80);
            $table->json('metadata')->nullable();
            $table->string('ip_address', 64)->nullable();
            $table->timestamps();
            $table->index(['legal_document_version_id', 'created_at']);
        });

        if (Schema::hasTable('user_legal_consents')) {
            Schema::table('user_legal_consents', function (Blueprint $table): void {
                $table->foreignId('legal_document_version_id')->nullable()->after('document_version')->constrained('legal_document_versions')->nullOnDelete();
                $table->string('region_code', 12)->nullable()->after('legal_document_version_id');
                $table->index(['user_id', 'legal_document_version_id'], 'user_legal_version_acceptance_idx');
            });
        }

        $now = now();
        foreach ($this->documents as $slug => [$title, $category, $sectionNames]) {
            $id = DB::table('legal_documents')->insertGetId([
                'slug' => $slug, 'title' => $title, 'category' => $category,
                'description' => 'Review draft requiring qualified legal approval before publication.',
                'is_active' => true, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $sections = array_map(static fn (string $name): array => [
                'title' => $name,
                'body' => 'REVIEW DRAFT — This section is an editorial outline only. Qualified counsel must confirm the applicable policy, product operation, provider roles, jurisdictional requirements and final wording before publication.',
            ], explode('|', $sectionNames));
            DB::table('legal_document_versions')->insert([
                'document_id' => $id, 'version' => '0.1-review-draft', 'region_code' => 'GLOBAL',
                'content' => json_encode(['sections' => $sections], JSON_THROW_ON_ERROR),
                'status' => 'REVIEW_DRAFT', 'required_for_registration' => false,
                'requires_login_acceptance' => false, 'material_change' => false,
                'created_at' => $now, 'updated_at' => $now,
            ]);
        }

        $permissions = ['legal.documents.view', 'legal.documents.manage', 'legal.documents.legal_review', 'legal.documents.approve', 'legal.documents.audit'];
        foreach ($permissions as $name) DB::table('permissions')->updateOrInsert(['name' => $name], ['created_at' => $now, 'updated_at' => $now]);
        $adminRole = DB::table('roles')->where('name', 'admin')->value('id');
        $superRole = DB::table('roles')->where('name', 'super_admin')->value('id');
        $assignments = [
            $adminRole => ['legal.documents.view', 'legal.documents.manage'],
            $superRole => $permissions,
        ];
        foreach ($assignments as $roleId => $rolePermissions) {
            if (!$roleId) continue;
            foreach (DB::table('permissions')->whereIn('name', $rolePermissions)->pluck('id') as $permissionId) {
                DB::table('role_permissions')->updateOrInsert(['role_id' => $roleId, 'permission_id' => $permissionId], ['created_at' => $now, 'updated_at' => $now]);
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('user_legal_consents') && Schema::hasColumn('user_legal_consents', 'legal_document_version_id')) {
            Schema::table('user_legal_consents', function (Blueprint $table): void {
                $table->dropIndex('user_legal_version_acceptance_idx');
                $table->dropConstrainedForeignId('legal_document_version_id');
                $table->dropColumn('region_code');
            });
        }
        Schema::dropIfExists('legal_audit_events');
        Schema::dropIfExists('legal_document_versions');
        Schema::dropIfExists('legal_documents');
        $names = ['legal.documents.view', 'legal.documents.manage', 'legal.documents.legal_review', 'legal.documents.approve', 'legal.documents.audit'];
        $ids = DB::table('permissions')->whereIn('name', $names)->pluck('id');
        DB::table('role_permissions')->whereIn('permission_id', $ids)->delete();
        DB::table('permissions')->whereIn('id', $ids)->delete();
    }
};
