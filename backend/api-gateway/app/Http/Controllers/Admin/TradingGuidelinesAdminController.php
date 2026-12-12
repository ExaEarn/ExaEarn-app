<?php

declare(strict_types=1);

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use App\Models\TradingGuidelineRecord;
use App\Services\AdminAuditService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TradingGuidelinesAdminController extends Controller
{
    private const RESOURCE_TYPES = ['article', 'faq', 'announcement', 'fee_schedule', 'merchant_requirements'];
    private const CATEGORY_IDS = [
        'getting-started', 'p2p-trading', 'express', 'block-trade', 'payments', 'escrow',
        'merchants', 'security', 'trading-rules', 'fees-limits', 'appeals', 'prohibited',
        'restrictions', 'faqs',
    ];
    private const MODES = ['p2p', 'express', 'blockTrade'];

    public function __construct(private readonly AdminAuditService $audit)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'resourceType' => ['nullable', Rule::in(self::RESOURCE_TYPES)],
            'publicationStatus' => ['nullable', Rule::in(['DRAFT', 'PUBLISHED', 'ARCHIVED'])],
            'language' => ['nullable', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $records = TradingGuidelineRecord::query()
            ->when(isset($filters['resourceType']), fn (Builder $query) => $query->where('resource_type', $filters['resourceType']))
            ->when(isset($filters['publicationStatus']), fn (Builder $query) => $query->where('publication_status', $filters['publicationStatus']))
            ->when(isset($filters['language']), fn (Builder $query) => $query->where('language', $filters['language']))
            ->latest('updated_at')
            ->paginate($filters['per_page'] ?? 50);

        return response()->json(['data' => $records->through(fn (TradingGuidelineRecord $record) => $this->recordData($record))]);
    }

    public function show(TradingGuidelineRecord $record): JsonResponse
    {
        return response()->json(['data' => $this->recordData($record)]);
    }

    public function store(Request $request): JsonResponse
    {
        $payload = $this->validatedRecord($request);
        $admin = $this->admin($request);
        $record = TradingGuidelineRecord::query()->create($payload + [
            'publication_status' => 'DRAFT',
            'created_by_admin_id' => $admin->id,
            'authorized_by_admin_id' => null,
            'authorized_at' => null,
        ]);

        $this->audit->log($admin, 'trading_guidelines.draft_created', [
            'record_id' => $record->id,
            'resource_type' => $record->resource_type,
            'slug' => $record->slug,
            'version' => $record->version,
        ], $request);

        return response()->json(['data' => $this->recordData($record)], 201);
    }

    public function update(Request $request, TradingGuidelineRecord $record): JsonResponse
    {
        abort_unless($record->publication_status === 'DRAFT', 409, 'Published guideline records are immutable. Create a new version instead.');

        $payload = $this->validatedRecord($request, $record);
        $admin = $this->admin($request);
        $record->fill($payload)->save();

        $this->audit->log($admin, 'trading_guidelines.draft_updated', [
            'record_id' => $record->id,
            'resource_type' => $record->resource_type,
            'slug' => $record->slug,
            'version' => $record->version,
        ], $request);

        return response()->json(['data' => $this->recordData($record->fresh())]);
    }

    public function authorizeAndPublish(Request $request, int $recordId): JsonResponse
    {
        $payload = $request->validate([
            'approved' => ['required', 'accepted'],
            'reviewReference' => ['required', 'string', 'min:3', 'max:120'],
        ]);
        $admin = $this->admin($request);

        $record = DB::transaction(function () use ($admin, $payload, $recordId, $request): TradingGuidelineRecord {
            $record = TradingGuidelineRecord::query()->lockForUpdate()->findOrFail($recordId);
            abort_unless($record->publication_status === 'DRAFT', 409, 'Only draft records can be approved.');
            abort_unless((int) $record->created_by_admin_id !== (int) $admin->id, 403, 'The author cannot authorize their own guideline content.');

            $record->update([
                'publication_status' => 'PUBLISHED',
                'authorized_by_admin_id' => $admin->id,
                'authorized_at' => now(),
            ]);
            $this->audit->log($admin, 'trading_guidelines.authorized_and_published', [
                'record_id' => $record->id,
                'resource_type' => $record->resource_type,
                'slug' => $record->slug,
                'version' => $record->version,
                'review_reference' => $payload['reviewReference'],
                'author_admin_id' => $record->created_by_admin_id,
            ], $request);

            return $record->fresh();
        });

        return response()->json(['data' => $this->recordData($record)]);
    }

    public function archive(Request $request, TradingGuidelineRecord $record): JsonResponse
    {
        abort_unless($record->publication_status === 'PUBLISHED', 409, 'Only published records can be archived.');
        $admin = $this->admin($request);
        $record->update(['publication_status' => 'ARCHIVED']);
        $this->audit->log($admin, 'trading_guidelines.archived', [
            'record_id' => $record->id,
            'resource_type' => $record->resource_type,
            'slug' => $record->slug,
            'version' => $record->version,
        ], $request);

        return response()->json(['data' => $this->recordData($record->fresh())]);
    }

    private function validatedRecord(Request $request, ?TradingGuidelineRecord $record = null): array
    {
        $payload = $request->validate([
            'resourceType' => ['required', Rule::in(self::RESOURCE_TYPES)],
            'slug' => ['required', 'string', 'max:140', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'categoryId' => ['nullable', Rule::in(self::CATEGORY_IDS)],
            'language' => ['required', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
            'title' => ['nullable', 'string', 'max:255'],
            'summary' => ['nullable', 'string', 'max:2000'],
            'payload' => ['required', 'array'],
            'version' => ['required', 'string', 'max:40', 'regex:/^[A-Za-z0-9][A-Za-z0-9._-]*$/'],
            'effectiveAt' => ['nullable', 'date'],
            'applicableModes' => ['nullable', 'array'],
            'applicableModes.*' => ['string', Rule::in(self::MODES)],
            'merchantCategories' => ['nullable', 'array'],
            'merchantCategories.*' => ['string', 'max:64'],
            'jurisdictions' => ['nullable', 'array'],
            'jurisdictions.*' => ['string', 'max:16'],
            'acknowledgmentRequired' => ['sometimes', 'boolean'],
        ]);

        $this->validateResourcePayload($payload);
        $type = $payload['resourceType'];
        $slug = $payload['slug'];
        $language = $payload['language'];
        $version = $payload['version'];
        $duplicate = TradingGuidelineRecord::query()
            ->where('resource_type', $type)
            ->where('slug', $slug)
            ->where('language', $language)
            ->where('version', $version)
            ->when($record, fn (Builder $query) => $query->whereKeyNot($record->id))
            ->exists();
        if ($duplicate) {
            throw ValidationException::withMessages(['version' => 'This resource version already exists. Create a new version value.']);
        }

        if ($type === 'article' && empty($payload['categoryId'])) {
            throw ValidationException::withMessages(['categoryId' => 'Guideline articles require an approved category.']);
        }
        if ($type !== 'article' && !empty($payload['acknowledgmentRequired'])) {
            throw ValidationException::withMessages(['acknowledgmentRequired' => 'Only guideline articles can require acknowledgment.']);
        }

        return [
            'resource_type' => $type,
            'slug' => $slug,
            'category_id' => $payload['categoryId'] ?? null,
            'language' => $language,
            'title' => $payload['title'] ?? null,
            'summary' => $payload['summary'] ?? null,
            'payload' => $payload['payload'],
            'version' => $version,
            'effective_at' => $payload['effectiveAt'] ?? null,
            'applicable_modes' => $payload['applicableModes'] ?? null,
            'merchant_categories' => $payload['merchantCategories'] ?? null,
            'jurisdictions' => isset($payload['jurisdictions'])
                ? array_map('strtoupper', $payload['jurisdictions'])
                : null,
            'acknowledgment_required' => (bool) ($payload['acknowledgmentRequired'] ?? false),
        ];
    }

    private function validateResourcePayload(array $record): void
    {
        $type = $record['resourceType'];
        $payload = $record['payload'];
        $rules = match ($type) {
            'article' => [
                'sections' => ['required', 'array', 'min:1'],
                'sections.*.heading' => ['required', 'string', 'max:180'],
                'sections.*.paragraphs' => ['sometimes', 'array'],
                'sections.*.paragraphs.*' => ['string', 'max:5000'],
                'sections.*.steps' => ['sometimes', 'array'],
                'sections.*.steps.*' => ['string', 'max:2000'],
                'sections.*.warning' => ['sometimes', 'string', 'max:3000'],
                'relatedArticleIds' => ['sometimes', 'array'],
                'relatedArticleIds.*' => ['string', 'max:140'],
                'categoryTitle' => ['sometimes', 'string', 'max:120'],
                'categoryDescription' => ['sometimes', 'string', 'max:300'],
                'categorySortOrder' => ['sometimes', 'integer', 'min:0', 'max:1000'],
            ],
            'faq' => [
                'question' => ['required', 'string', 'max:300'],
                'answer' => ['required', 'string', 'max:5000'],
            ],
            'announcement' => [
                'body' => ['required', 'string', 'max:3000'],
                'relatedArticleId' => ['nullable', 'string', 'max:140'],
                'expiresAt' => ['nullable', 'date'],
            ],
            'fee_schedule' => [
                'fees' => ['sometimes', 'array'],
                'fees.*.name' => ['required_with:fees', 'string', 'max:120'],
                'fees.*.amount' => ['required_with:fees', 'string', 'max:80'],
                'fees.*.currency' => ['required_with:fees', 'string', 'max:16'],
                'fees.*.basis' => ['required_with:fees', 'string', 'max:120'],
                'limits' => ['sometimes', 'array'],
                'limits.*.name' => ['required_with:limits', 'string', 'max:120'],
                'limits.*.minimum' => ['nullable', 'string', 'max:80'],
                'limits.*.maximum' => ['nullable', 'string', 'max:80'],
                'limits.*.currency' => ['required_with:limits', 'string', 'max:16'],
            ],
            'merchant_requirements' => [
                'requirements' => ['required', 'array', 'min:1'],
                'requirements.*.title' => ['required', 'string', 'max:180'],
                'requirements.*.description' => ['required', 'string', 'max:2000'],
            ],
            default => [],
        };

        Validator::make($payload, $rules)->validate();
        if ($type === 'fee_schedule' && empty($payload['fees']) && empty($payload['limits'])) {
            throw ValidationException::withMessages(['payload' => 'A fee schedule must contain at least one approved fee or limit.']);
        }
        if (in_array($type, ['article', 'faq', 'announcement', 'fee_schedule', 'merchant_requirements'], true)
            && empty($record['title'])) {
            throw ValidationException::withMessages(['title' => 'A title is required for this resource type.']);
        }
    }

    private function recordData(TradingGuidelineRecord $record): array
    {
        return [
            'id' => (string) $record->id,
            'resourceType' => $record->resource_type,
            'slug' => $record->slug,
            'categoryId' => $record->category_id,
            'language' => $record->language,
            'title' => $record->title,
            'summary' => $record->summary,
            'payload' => $record->payload,
            'version' => $record->version,
            'publicationStatus' => strtolower($record->publication_status),
            'effectiveDate' => $record->effective_at?->toISOString(),
            'lastUpdated' => $record->updated_at?->toISOString(),
            'applicableModes' => $record->applicable_modes ?? [],
            'merchantCategories' => $record->merchant_categories ?? [],
            'jurisdictions' => $record->jurisdictions ?? [],
            'acknowledgmentRequired' => $record->acknowledgment_required,
            'createdByAdminId' => $record->created_by_admin_id,
            'authorizedByAdminId' => $record->authorized_by_admin_id,
            'authorizedAt' => $record->authorized_at?->toISOString(),
        ];
    }

    private function admin(Request $request): Admin
    {
        $admin = $request->user();
        abort_unless($admin instanceof Admin, 403, 'Admin credentials required.');

        return $admin;
    }
}
