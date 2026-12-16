<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\Admin;
use App\Models\LegalDocument;
use App\Models\LegalDocumentVersion;
use App\Models\User;
use App\Models\UserLegalConsent;
use App\Services\AdminAuditService;
use App\Services\LegalDocumentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class LegalDocumentController extends Controller
{
    public function __construct(private readonly LegalDocumentService $legal, private readonly AdminAuditService $audit) {}

    public function publicIndex(Request $request): JsonResponse
    {
        $region = strtoupper((string) $request->query('region', 'GLOBAL'));
        $documents = LegalDocument::query()->where('is_active', true)->orderBy('category')->orderBy('title')->get();
        return response()->json(['data' => $documents->map(fn (LegalDocument $document) => $this->publicView($document, $region))->values()]);
    }

    public function publicShow(Request $request, string $slug): JsonResponse
    {
        $document = LegalDocument::query()->where('slug', $slug)->where('is_active', true)->firstOrFail();
        $region = strtoupper((string) $request->query('region', 'GLOBAL'));
        $version = $request->integer('version_id')
            ? $document->versions()->whereKey($request->integer('version_id'))->whereIn('region_code', array_values(array_unique([$region, 'GLOBAL'])))->whereIn('status', ['PUBLISHED', 'ARCHIVED', 'REVIEW_DRAFT', 'PENDING_LEGAL_REVIEW', 'LEGALLY_REVIEWED', 'APPROVED_FOR_PUBLICATION', 'SCHEDULED'])->first()
            : null;
        return response()->json(['data' => $this->publicView($document, $region, true, $version)]);
    }

    public function requiredForRegistration(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->legal->requiredForRegistration(strtoupper((string) $request->query('region', 'GLOBAL')))]);
    }

    public function requiredForLogin(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_unless($user instanceof User, 403, 'User account required.');
        return response()->json(['data' => $this->legal->requiredForLogin($user, strtoupper((string) ($user->residence_country ?: 'GLOBAL')))]);
    }

    public function accept(Request $request): JsonResponse
    {
        $data = $request->validate([
            'accept' => ['required', 'accepted'],
            'versions' => ['required', 'array', 'min:1', 'max:30'],
            'versions.*' => ['required', 'integer', 'distinct', 'exists:legal_document_versions,id'],
        ]);
        $user = $request->user();
        abort_unless($user instanceof User, 403, 'User account required.');
        $region = strtoupper((string) ($user->residence_country ?: 'GLOBAL'));
        $required = $this->legal->requiredForLogin($user, $region);
        $requiredIds = collect($required)->pluck('id')->map(fn ($id) => (int) $id)->sort()->values()->all();
        $acceptedIds = collect($data['versions'])->map(fn ($id) => (int) $id)->sort()->values()->all();
        abort_unless($requiredIds !== [] && $requiredIds === $acceptedIds, 409, 'The required legal document set changed. Reload and review the current versions.');
        $versions = LegalDocumentVersion::query()->with('document')->whereIn('id', $requiredIds)->where('status', 'PUBLISHED')->get();
        $this->legal->recordAcceptances($user, $versions->all(), $region, 'login', $request->ip(), $request->userAgent());
        return response()->json(['message' => 'Current required document versions have been recorded.']);
    }

    public function adminIndex(Request $request): JsonResponse
    {
        $documents = LegalDocument::query()->with(['versions' => fn ($q) => $q->orderByDesc('created_at')])->orderBy('category')->orderBy('title')->get();
        return response()->json(['data' => $documents->map(fn ($document) => [
            'id' => $document->id, 'slug' => $document->slug, 'title' => $document->title,
            'category' => $document->category, 'description' => $document->description,
            'is_active' => $document->is_active,
            'versions' => $document->versions->map(fn ($version) => $this->adminVersion($version)),
        ])]);
    }

    public function saveDraft(Request $request, string $slug): JsonResponse
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:180'], 'category' => ['required', 'string', 'max:80'],
            'description' => ['nullable', 'string', 'max:500'], 'region_code' => ['nullable', 'string', 'max:12'],
            'content.sections' => ['required', 'array', 'min:1', 'max:80'],
            'content.sections.*.title' => ['required', 'string', 'max:180'],
            'content.sections.*.body' => ['required', 'string', 'max:20000'],
            'required_for_registration' => ['sometimes', 'boolean'], 'requires_login_acceptance' => ['sometimes', 'boolean'],
            'material_change' => ['sometimes', 'boolean'],
        ]);
        $admin = $this->admin($request);
        $slug = Str::slug($slug);
        $document = LegalDocument::query()->firstOrNew(['slug' => $slug]);
        $document->fill(['title' => $data['title'], 'category' => $data['category'], 'description' => $data['description'] ?? null, 'is_active' => true]);
        $document->save();
        $region = strtoupper($data['region_code'] ?? 'GLOBAL');
        $version = $document->versions()->where('region_code', $region)->where('status', 'REVIEW_DRAFT')->latest('id')->first();
        if (!$version) {
            $number = $document->versions()->where('region_code', $region)->count() + 1;
            $version = new LegalDocumentVersion(['version' => 'v'.$number, 'region_code' => $region, 'status' => 'REVIEW_DRAFT', 'created_by_admin_id' => $admin->id]);
        }
        $version->fill([
            'content' => $data['content'], 'required_for_registration' => (bool) ($data['required_for_registration'] ?? false),
            'requires_login_acceptance' => (bool) ($data['requires_login_acceptance'] ?? false), 'material_change' => (bool) ($data['material_change'] ?? false),
        ]);
        $document->versions()->save($version);
        $this->recordAudit($request, $version, 'legal.draft.saved', ['slug' => $slug, 'region_code' => $region]);
        return response()->json(['data' => ['document_id' => $document->id, 'version' => $this->adminVersion($version->fresh())]], 201);
    }

    public function submitForReview(Request $request, LegalDocumentVersion $version): JsonResponse
    {
        abort_unless($version->status === 'REVIEW_DRAFT', 409, 'Only review drafts can be submitted.');
        $version->update(['status' => 'PENDING_LEGAL_REVIEW']);
        $this->recordAudit($request, $version, 'legal.draft.submitted');
        return response()->json(['data' => $this->adminVersion($version->fresh())]);
    }

    public function legalReview(Request $request, LegalDocumentVersion $version): JsonResponse
    {
        abort_unless($version->status === 'PENDING_LEGAL_REVIEW', 409, 'This document is not awaiting legal review.');
        $data = $request->validate([
            'decision' => ['required', Rule::in(['approved', 'returned'])], 'reviewer_name' => ['required_if:decision,approved', 'nullable', 'string', 'max:180'],
            'reviewer_qualification' => ['required_if:decision,approved', 'nullable', 'string', 'max:180'],
            'review_reference' => ['required_if:decision,approved', 'nullable', 'string', 'max:255'],
            'notes' => ['required', 'string', 'min:8', 'max:4000'],
        ]);
        $admin = $this->admin($request);
        abort_if((int) $version->created_by_admin_id === (int) $admin->id, 403, 'The draft author cannot complete its legal review.');
        $version->update([
            'status' => $data['decision'] === 'approved' ? 'LEGALLY_REVIEWED' : 'REVIEW_DRAFT',
            'legal_reviewer_admin_id' => $admin->id, 'legal_reviewer_name' => $data['reviewer_name'] ?? null,
            'legal_reviewer_qualification' => $data['reviewer_qualification'] ?? null,
            'legal_review_reference' => $data['review_reference'] ?? null,
            'legal_reviewed_at' => $data['decision'] === 'approved' ? now() : null, 'review_notes' => $data['notes'],
        ]);
        $this->recordAudit($request, $version, 'legal.legal_review.'.$data['decision']);
        return response()->json(['data' => $this->adminVersion($version->fresh())]);
    }

    public function approve(Request $request, LegalDocumentVersion $version): JsonResponse
    {
        abort_unless($version->status === 'LEGALLY_REVIEWED' && $version->legal_reviewed_at, 409, 'Qualified legal review is required before publication approval.');
        $admin = $this->admin($request);
        abort_if(in_array((int) $admin->id, [(int) $version->created_by_admin_id, (int) $version->legal_reviewer_admin_id], true), 403, 'A separate approver is required.');
        $version->update(['status' => 'APPROVED_FOR_PUBLICATION', 'approved_by_admin_id' => $admin->id, 'approved_at' => now()]);
        $this->recordAudit($request, $version, 'legal.publication.approved');
        return response()->json(['data' => $this->adminVersion($version->fresh())]);
    }

    public function publish(Request $request, LegalDocumentVersion $version): JsonResponse
    {
        abort_unless($version->status === 'APPROVED_FOR_PUBLICATION' && $version->approved_at, 409, 'Legal review and independent publication approval are required.');
        $admin = $this->admin($request);
        abort_if(in_array((int) $admin->id, [(int) $version->created_by_admin_id, (int) $version->legal_reviewer_admin_id, (int) $version->approved_by_admin_id], true), 403, 'Publication requires a separate operator.');
        $data = $request->validate(['effective_at' => ['required', 'date'], 'review_notes' => ['nullable', 'string', 'max:4000']]);
        $effective = now()->parse($data['effective_at']);
        $version->update(['effective_at' => $effective, 'status' => $effective->isFuture() ? 'SCHEDULED' : 'PUBLISHED', 'published_at' => $effective->isPast() || $effective->equalTo(now()) ? now() : null]);
        if ($version->status === 'PUBLISHED') {
            LegalDocumentVersion::query()->where('document_id', $version->document_id)->where('region_code', $version->region_code)->where('status', 'PUBLISHED')->where('id', '<>', $version->id)->update(['status' => 'ARCHIVED', 'updated_at' => now()]);
        }
        $this->recordAudit($request, $version, $version->status === 'SCHEDULED' ? 'legal.publication.scheduled' : 'legal.publication.published');
        return response()->json(['data' => $this->adminVersion($version->fresh())]);
    }

    public function archive(Request $request, LegalDocumentVersion $version): JsonResponse
    {
        abort_unless(in_array($version->status, ['PUBLISHED', 'SCHEDULED', 'APPROVED_FOR_PUBLICATION', 'REVIEW_DRAFT'], true), 409, 'This version cannot be archived from its current state.');
        $version->update(['status' => 'ARCHIVED']);
        $this->recordAudit($request, $version, 'legal.version.archived');
        return response()->json(['data' => $this->adminVersion($version->fresh())]);
    }

    public function audit(Request $request): JsonResponse
    {
        return response()->json(['data' => DB::table('legal_audit_events')->orderByDesc('created_at')->paginate(100)]);
    }

    private function publicView(LegalDocument $document, string $region, bool $withHistory = false, ?LegalDocumentVersion $selectedVersion = null): array
    {
        $version = $selectedVersion ?? $this->legal->latestForDisplay($document, $region);
        $history = $withHistory ? $document->versions()->whereIn('status', ['PUBLISHED', 'ARCHIVED', 'REVIEW_DRAFT', 'PENDING_LEGAL_REVIEW', 'LEGALLY_REVIEWED', 'APPROVED_FOR_PUBLICATION', 'SCHEDULED'])->whereIn('region_code', array_values(array_unique([$region, 'GLOBAL'])))->orderByDesc('created_at')->get()->map(fn ($item) => ['id' => $item->id, 'version' => $item->version, 'region_code' => $item->region_code, 'status' => $item->status, 'effective_at' => $item->effective_at?->toIso8601String()]) : [];
        return [
            'id' => $document->id, 'slug' => $document->slug, 'title' => $document->title,
            'category' => $document->category, 'description' => $document->description,
            'version' => $version?->version, 'region_code' => $version?->region_code ?? strtoupper($region),
            'status' => $version?->status ?? 'REVIEW_DRAFT', 'effective_at' => $version?->effective_at?->toIso8601String(),
            'published_at' => $version?->published_at?->toIso8601String(),
            'is_review_draft' => !$version || $version->status !== 'PUBLISHED',
            'review_notice' => 'Review draft only. This content has not received qualified legal approval and is not published as an operative policy.',
            'content' => $version?->content ?? ['sections' => []], 'history' => $history,
        ];
    }

    private function adminVersion(LegalDocumentVersion $version): array
    {
        $version->loadMissing('document');
        return [
            'id' => $version->id, 'document_id' => $version->document_id, 'slug' => $version->document?->slug,
            'title' => $version->document?->title, 'version' => $version->version, 'region_code' => $version->region_code,
            'status' => $version->status, 'content' => $version->content,
            'required_for_registration' => $version->required_for_registration,
            'requires_login_acceptance' => $version->requires_login_acceptance, 'material_change' => $version->material_change,
            'effective_at' => $version->effective_at?->toIso8601String(), 'published_at' => $version->published_at?->toIso8601String(),
            'legal_reviewer_name' => $version->legal_reviewer_name, 'legal_reviewer_qualification' => $version->legal_reviewer_qualification,
            'legal_review_reference' => $version->legal_review_reference, 'legal_reviewed_at' => $version->legal_reviewed_at?->toIso8601String(),
            'review_notes' => $version->review_notes,
        ];
    }

    private function admin(Request $request): Admin
    {
        abort_unless($request->user() instanceof Admin, 403, 'Admin account required.');
        return $request->user();
    }

    private function recordAudit(Request $request, LegalDocumentVersion $version, string $event, array $metadata = []): void
    {
        DB::table('legal_audit_events')->insert([
            'legal_document_version_id' => $version->id, 'admin_id' => $request->user()?->id,
            'event' => $event, 'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR),
            'ip_address' => $request->ip(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        if ($request->user() instanceof Admin) $this->audit->log($request->user(), $event, $metadata + ['version_id' => $version->id], $request);
    }
}
