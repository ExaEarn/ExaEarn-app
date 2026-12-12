<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\TradingGuidelineRecord;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Carbon;
use Illuminate\Validation\Rule;

class TradingGuidelinesController extends Controller
{
    private const MODES = ['p2p', 'express', 'blockTrade'];

    public function categories(Request $request): JsonResponse
    {
        $language = $this->validatedLanguage($request);
        $rows = $this->publishedQuery('article', $language)
            ->whereNotNull('category_id')
            ->orderBy('category_id')
            ->get(['category_id', 'payload']);

        $categories = $rows
            ->unique('category_id')
            ->map(fn (TradingGuidelineRecord $record): array => [
                'id' => $record->category_id,
                'title' => (string) ($record->payload['categoryTitle'] ?? $this->categoryTitle($record->category_id)),
                'description' => (string) ($record->payload['categoryDescription'] ?? ''),
                'language' => $language,
                'publicationStatus' => 'published',
                'authorized' => true,
                'sortOrder' => (int) ($record->payload['categorySortOrder'] ?? 0),
            ])
            ->values();

        return response()->json(['data' => $categories]);
    }

    public function articles(Request $request): JsonResponse
    {
        $query = $request->validate([
            'language' => ['nullable', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
            'category' => ['nullable', 'string', 'max:64'],
            'mode' => ['nullable', Rule::in(self::MODES)],
            'jurisdiction' => ['nullable', 'string', 'max:16'],
        ]);
        $language = $query['language'] ?? 'en';
        $records = $this->publishedQuery('article', $language)
            ->when(isset($query['category']), fn (Builder $builder) => $builder->where('category_id', $query['category']))
            ->orderByRaw('COALESCE(effective_at, authorized_at, created_at) DESC')
            ->orderByDesc('id')
            ->limit(100)
            ->get();

        $records = $this->filterApplicability($records, $query['mode'] ?? null, $query['jurisdiction'] ?? null)
            ->unique('slug');

        return response()->json(['data' => $records->map(fn (TradingGuidelineRecord $record) => $this->articleData($record))->values()]);
    }

    public function search(Request $request): JsonResponse
    {
        $query = $request->validate([
            'q' => ['required', 'string', 'min:2', 'max:120'],
            'language' => ['nullable', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
            'category' => ['nullable', 'string', 'max:64'],
            'mode' => ['nullable', Rule::in(self::MODES)],
        ]);
        $language = $query['language'] ?? 'en';
        $builder = $this->publishedQuery('article', $language)
            ->when(isset($query['category']), fn (Builder $inner) => $inner->where('category_id', $query['category']));

        foreach (preg_split('/\s+/', trim($query['q'])) ?: [] as $term) {
            $pattern = '%'.mb_strtolower($term).'%';
            $builder->where(function (Builder $inner) use ($pattern): void {
                $inner->whereRaw('LOWER(title) LIKE ?', [$pattern])
                    ->orWhereRaw('LOWER(COALESCE(summary, \'\')) LIKE ?', [$pattern])
                    ->orWhereRaw('LOWER(slug) LIKE ?', [$pattern])
                    ->orWhereRaw('LOWER(CAST(payload AS TEXT)) LIKE ?', [$pattern]);
            });
        }

        $records = $builder
            ->orderByRaw('COALESCE(effective_at, authorized_at, created_at) DESC')
            ->orderByDesc('id')
            ->limit(50)
            ->get();
        $records = $this->filterApplicability($records, $query['mode'] ?? null, null)
            ->unique('slug');

        return response()->json(['data' => $records->map(fn (TradingGuidelineRecord $record) => $this->articleData($record))->values()]);
    }

    public function article(Request $request, string $slug): JsonResponse
    {
        $query = $request->validate([
            'language' => ['nullable', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
        ]);
        $record = $this->publishedQuery('article', $query['language'] ?? 'en')
            ->where('slug', $slug)
            ->orderByRaw('COALESCE(effective_at, authorized_at, created_at) DESC')
            ->orderByDesc('id')
            ->firstOrFail();

        return response()->json(['data' => $this->articleData($record)]);
    }

    public function faqs(Request $request): JsonResponse
    {
        $query = $request->validate([
            'language' => ['nullable', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
        ]);

        return response()->json(['data' => $this->publishedQuery('faq', $query['language'] ?? 'en')
            ->orderBy('title')
            ->limit(100)
            ->get()
            ->unique('slug')
            ->map(fn (TradingGuidelineRecord $record): array => $this->resourceData($record))
            ->values()]);
    }

    public function announcements(Request $request): JsonResponse
    {
        $query = $request->validate([
            'language' => ['nullable', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
        ]);

        $records = $this->publishedQuery('announcement', $query['language'] ?? 'en')
            ->orderByRaw('COALESCE(effective_at, authorized_at, created_at) DESC')
            ->orderByDesc('id')
            ->get()
            ->filter(function (TradingGuidelineRecord $record): bool {
                $expiresAt = $record->payload['expiresAt'] ?? null;

                return !$expiresAt || Carbon::parse($expiresAt)->isFuture();
            })
            ->unique('slug')
            ->take(20)
            ->map(fn (TradingGuidelineRecord $record): array => $this->resourceData($record))
            ->values();

        return response()->json(['data' => $records]);
    }

    public function feeSchedules(Request $request): JsonResponse
    {
        $query = $request->validate([
            'language' => ['nullable', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
            'mode' => ['nullable', Rule::in(self::MODES)],
            'jurisdiction' => ['nullable', 'string', 'max:16'],
        ]);
        $records = $this->publishedQuery('fee_schedule', $query['language'] ?? 'en')
            ->orderByRaw('COALESCE(effective_at, authorized_at, created_at) DESC')
            ->orderByDesc('id')
            ->limit(100)
            ->get();
        $records = $this->filterApplicability($records, $query['mode'] ?? null, $query['jurisdiction'] ?? null);

        return response()->json(['data' => $records->unique('slug')->map(fn (TradingGuidelineRecord $record) => $this->resourceData($record))->values()]);
    }

    public function merchantRequirements(Request $request): JsonResponse
    {
        $query = $request->validate([
            'language' => ['nullable', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
            'category' => ['nullable', 'string', 'max:64'],
            'jurisdiction' => ['nullable', 'string', 'max:16'],
        ]);
        $records = $this->publishedQuery('merchant_requirements', $query['language'] ?? 'en')
            ->when(isset($query['category']), fn (Builder $builder) => $builder->whereJsonContains('merchant_categories', $query['category']))
            ->orderByRaw('COALESCE(effective_at, authorized_at, created_at) DESC')
            ->orderByDesc('id')
            ->limit(100)
            ->get();
        $records = $this->filterApplicability($records, null, $query['jurisdiction'] ?? null);

        return response()->json(['data' => $records->unique('slug')->map(fn (TradingGuidelineRecord $record) => $this->resourceData($record))->values()]);
    }

    public function acknowledge(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'slug' => ['required', 'string', 'max:140'],
            'language' => ['required', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
            'version' => ['required', 'string', 'max:40'],
            'accepted' => ['required', 'accepted'],
        ]);
        $record = $this->publishedQuery('article', $payload['language'])
            ->where('slug', $payload['slug'])
            ->orderByRaw('COALESCE(effective_at, authorized_at, created_at) DESC')
            ->orderByDesc('id')
            ->firstOrFail();
        abort_unless($record->version === $payload['version'] && $record->acknowledgment_required, 404);
        $existing = DB::table('trading_guideline_acknowledgments')
            ->where('user_id', $request->user()->getAuthIdentifier())
            ->where('guideline_record_id', $record->id)
            ->first();

        if (!$existing) {
            $now = now();
            DB::table('trading_guideline_acknowledgments')->insertOrIgnore([
                'user_id' => $request->user()->getAuthIdentifier(),
                'guideline_record_id' => $record->id,
                'accepted_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            $existing = DB::table('trading_guideline_acknowledgments')
                ->where('user_id', $request->user()->getAuthIdentifier())
                ->where('guideline_record_id', $record->id)
                ->first();
        }

        return response()->json(['data' => [
            'acknowledgmentId' => (string) $existing->id,
            'slug' => $record->slug,
            'version' => $record->version,
            'acceptedAt' => Carbon::parse($existing->accepted_at)->toISOString(),
            'status' => 'accepted',
        ]]);
    }

    public function feedback(Request $request, string $slug): JsonResponse
    {
        $payload = $request->validate([
            'language' => ['required', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
            'version' => ['required', 'string', 'max:40'],
            'helpful' => ['required', 'boolean'],
        ]);
        $record = $this->publishedQuery('article', $payload['language'])
            ->where('slug', $slug)
            ->orderByRaw('COALESCE(effective_at, authorized_at, created_at) DESC')
            ->orderByDesc('id')
            ->firstOrFail();
        abort_unless($record->version === $payload['version'], 404);

        $now = now();
        DB::table('trading_guideline_feedback')->upsert(
            [[
                'user_id' => $request->user()->getAuthIdentifier(),
                'guideline_record_id' => $record->id,
                'helpful' => $payload['helpful'],
                'created_at' => $now,
                'updated_at' => $now,
            ]],
            ['user_id', 'guideline_record_id'],
            ['helpful', 'updated_at']
        );

        return response()->json(['data' => ['recorded' => true, 'status' => 'accepted']]);
    }

    private function publishedQuery(string $resourceType, string $language): Builder
    {
        return TradingGuidelineRecord::query()
            ->where('resource_type', $resourceType)
            ->where('language', $language)
            ->where('publication_status', 'PUBLISHED')
            ->whereNotNull('authorized_by_admin_id')
            ->whereNotNull('authorized_at')
            ->where(function (Builder $query): void {
                $query->whereNull('effective_at')->orWhere('effective_at', '<=', now());
            })
            ->whereNotExists(function (QueryBuilder $newer): void {
                $newer->selectRaw('1')
                    ->from('trading_guideline_records as newer')
                    ->whereColumn('newer.resource_type', 'trading_guideline_records.resource_type')
                    ->whereColumn('newer.slug', 'trading_guideline_records.slug')
                    ->whereColumn('newer.language', 'trading_guideline_records.language')
                    ->whereIn('newer.publication_status', ['PUBLISHED', 'ARCHIVED'])
                    ->whereNotNull('newer.authorized_by_admin_id')
                    ->whereNotNull('newer.authorized_at')
                    ->where(function (QueryBuilder $query): void {
                        $query->whereNull('newer.effective_at')->orWhere('newer.effective_at', '<=', now());
                    })
                    ->where(function (QueryBuilder $query): void {
                        $query->whereRaw(
                            'COALESCE(newer.effective_at, newer.authorized_at, newer.created_at) > COALESCE(trading_guideline_records.effective_at, trading_guideline_records.authorized_at, trading_guideline_records.created_at)'
                        )->orWhere(function (QueryBuilder $tie): void {
                            $tie->whereRaw(
                                'COALESCE(newer.effective_at, newer.authorized_at, newer.created_at) = COALESCE(trading_guideline_records.effective_at, trading_guideline_records.authorized_at, trading_guideline_records.created_at)'
                            )->whereColumn('newer.id', '>', 'trading_guideline_records.id');
                        });
                    });
            });
    }

    private function validatedLanguage(Request $request): string
    {
        return (string) $request->validate([
            'language' => ['nullable', 'string', 'regex:/^[A-Za-z]{2,3}(?:-[A-Za-z]{2})?$/', 'max:12'],
        ])['language'] ?? 'en';
    }

    private function articleData(TradingGuidelineRecord $record): array
    {
        return [
            'id' => (string) $record->id,
            'slug' => $record->slug,
            'categoryId' => $record->category_id,
            'title' => $record->title,
            'summary' => $record->summary,
            'sections' => $record->payload['sections'] ?? [],
            'language' => $record->language,
            'publicationStatus' => 'published',
            'authorized' => true,
            'version' => $record->version,
            'effectiveDate' => $record->effective_at?->toISOString(),
            'lastUpdated' => $record->updated_at?->toISOString(),
            'applicableModes' => $record->applicable_modes ?? [],
            'merchantCategories' => $record->merchant_categories ?? [],
            'jurisdictions' => $record->jurisdictions ?? [],
            'relatedArticleIds' => $record->payload['relatedArticleIds'] ?? [],
            'acknowledgmentRequired' => $record->acknowledgment_required,
        ];
    }

    private function resourceData(TradingGuidelineRecord $record): array
    {
        return [
            'id' => (string) $record->id,
            'slug' => $record->slug,
            'type' => $record->resource_type,
            'categoryId' => $record->category_id,
            'title' => $record->title,
            'summary' => $record->summary,
            'payload' => $record->payload,
            'language' => $record->language,
            'publicationStatus' => 'published',
            'authorized' => true,
            'version' => $record->version,
            'effectiveDate' => $record->effective_at?->toISOString(),
            'lastUpdated' => $record->updated_at?->toISOString(),
            'applicableModes' => $record->applicable_modes ?? [],
            'merchantCategories' => $record->merchant_categories ?? [],
            'jurisdictions' => $record->jurisdictions ?? [],
        ];
    }

    private function filterApplicability($records, ?string $mode, ?string $jurisdiction)
    {
        return $records->filter(function (TradingGuidelineRecord $record) use ($mode, $jurisdiction): bool {
            if ($mode !== null && $record->applicable_modes && !in_array($mode, $record->applicable_modes, true)) {
                return false;
            }
            if ($jurisdiction !== null && $record->jurisdictions && !in_array(strtoupper($jurisdiction), array_map('strtoupper', $record->jurisdictions), true)) {
                return false;
            }

            return true;
        });
    }

    private function categoryTitle(?string $category): string
    {
        return str($category ?? 'general')->replace('-', ' ')->headline()->toString();
    }
}
