<?php

namespace App\Http\Controllers;

use App\Models\CrowdfundingCampaign;
use App\Models\CrowdfundingComment;
use App\Models\CrowdfundingDocument;
use App\Models\CrowdfundingMilestone;
use App\Services\CrowdfundingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class CrowdfundingController extends Controller
{
    public function publicIndex(Request $request): JsonResponse
    {
        if (!(bool) config('crowdfunding.public_enabled', true)) {
            return response()->json(['data' => ['data' => []]], 503);
        }

        $allowed = collect((array) config('crowdfunding.classifications.non_investment', []))
            ->map(fn ($value) => strtoupper((string) $value))
            ->all();
        $perPage = max(1, min(50, (int) $request->query('per_page', 20)));
        $campaigns = CrowdfundingCampaign::query()
            ->with('creator:id,display_name,country,verification_state')
            ->whereIn('status', ['LIVE', 'GOAL_REACHED', 'FUNDING_ENDED', 'MILESTONE_EXECUTION', 'COMPLETED'])
            ->whereIn('classification', $allowed)
            ->when($request->filled('category'), fn ($query) => $query->where('category', (string) $request->query('category')))
            ->when($request->filled('country'), fn ($query) => $query->where('country', strtoupper((string) $request->query('country'))))
            ->when($request->filled('status'), fn ($query) => $query->where('status', strtoupper((string) $request->query('status'))))
            ->latest('published_at')
            ->paginate($perPage);

        $campaigns->getCollection()->transform(function (CrowdfundingCampaign $campaign): array {
            return [
                'public_id' => $campaign->public_id,
                'title' => $campaign->title,
                'slug' => $campaign->slug,
                'summary' => $campaign->summary,
                'description' => $campaign->description,
                'category' => $campaign->category,
                'country' => $campaign->country,
                'classification' => $campaign->classification,
                'funding_model' => $campaign->funding_model,
                'asset' => $campaign->asset,
                'funding_goal' => $campaign->funding_goal,
                'raised_amount' => $campaign->raised_amount,
                'minimum_pledge' => $campaign->minimum_pledge,
                'maximum_pledge' => $campaign->maximum_pledge,
                'ends_at' => $campaign->ends_at,
                'starts_at' => $campaign->starts_at,
                'status' => $campaign->status,
                'published_at' => $campaign->published_at,
                'creator' => [
                    'display_name' => $campaign->creator?->display_name,
                    'country' => $campaign->creator?->country,
                    'verification_state' => $campaign->creator?->verification_state,
                ],
            ];
        });

        return response()->json(['data' => $campaigns]);
    }

    public function publicShow(string $campaign): JsonResponse
    {
        if (!(bool) config('crowdfunding.public_enabled', true)) {
            return response()->json(['message' => 'Public crowdfunding is temporarily unavailable.'], 503);
        }

        $record = CrowdfundingCampaign::query()
            ->with([
                'creator:id,display_name,country,verification_state',
                'milestones:id,campaign_id,title,description,status,created_at',
                'updates:id,campaign_id,title,body,published_at',
                'documents' => fn ($query) => $query->where('visibility', 'PUBLIC')->where('status', 'APPROVED')
                    ->select('id', 'campaign_id', 'document_type', 'visibility', 'status', 'created_at'),
            ])
            ->whereIn('status', ['LIVE', 'GOAL_REACHED', 'FUNDING_ENDED', 'MILESTONE_EXECUTION', 'COMPLETED'])
            ->where(fn ($query) => $query->where('public_id', $campaign)->orWhere('slug', $campaign))
            ->first();

        if (!$record) {
            return response()->json(['message' => 'Campaign not found.'], 404);
        }
        $allowed = collect((array) config('crowdfunding.classifications.non_investment', []))
            ->map(fn ($value) => strtoupper((string) $value));
        if (!$allowed->contains(strtoupper((string) $record->classification))) {
            return response()->json(['message' => 'This campaign is not publicly available.'], 404);
        }

        return response()->json(['data' => [
            'public_id' => $record->public_id,
            'title' => $record->title,
            'slug' => $record->slug,
            'summary' => $record->summary,
            'description' => $record->description,
            'category' => $record->category,
            'country' => $record->country,
            'classification' => $record->classification,
            'funding_model' => $record->funding_model,
            'asset' => $record->asset,
            'funding_goal' => $record->funding_goal,
            'raised_amount' => $record->raised_amount,
            'minimum_pledge' => $record->minimum_pledge,
            'maximum_pledge' => $record->maximum_pledge,
            'ends_at' => $record->ends_at,
            'starts_at' => $record->starts_at,
            'status' => $record->status,
            'published_at' => $record->published_at,
            'creator' => [
                'display_name' => $record->creator?->display_name,
                'country' => $record->creator?->country,
                'verification_state' => $record->creator?->verification_state,
            ],
            'milestones' => $record->milestones,
            'updates' => $record->updates,
            'documents' => $record->documents,
        ]]);
    }

    public function index(Request $request, CrowdfundingService $crowdfunding): JsonResponse
    {
        return response()->json(['data' => $crowdfunding->list($request->query())]);
    }

    public function show(CrowdfundingCampaign $campaign): JsonResponse
    {
        return response()->json(['data' => $campaign->load(['creator.user:id,name', 'milestones', 'updates', 'documents' => fn ($query) => $query->where('visibility', 'PUBLIC')->where('status', 'APPROVED')])]);
    }

    public function creatorDashboard(Request $request, CrowdfundingService $crowdfunding): JsonResponse
    {
        return response()->json(['data' => $crowdfunding->creatorDashboard($request->user())]);
    }

    public function backerDashboard(Request $request, CrowdfundingService $crowdfunding): JsonResponse
    {
        return response()->json(['data' => $crowdfunding->backerDashboard($request->user())]);
    }

    public function store(Request $request, CrowdfundingService $crowdfunding): JsonResponse
    {
        $payload = $request->validate([
            'creator_display_name' => ['nullable', 'string', 'max:120'],
            'classification' => ['nullable', 'string'],
            'title' => ['required', 'string', 'max:180'],
            'summary' => ['nullable', 'string', 'max:500'],
            'description' => ['nullable', 'string'],
            'category' => ['nullable', 'string', 'max:80'],
            'asset' => ['nullable', 'string', 'max:24'],
            'funding_goal' => ['required', 'numeric', 'gt:0'],
            'minimum_goal' => ['nullable', 'numeric', 'gte:0'],
            'maximum_goal' => ['nullable', 'numeric', 'gte:0'],
            'minimum_pledge' => ['nullable', 'numeric', 'gt:0'],
            'maximum_pledge' => ['nullable', 'numeric', 'gt:0'],
            'funding_model' => ['nullable', 'string'],
            'country' => ['nullable', 'string', 'max:8'],
            'documents' => ['nullable', 'array'],
            'public_media' => ['nullable', 'array'],
        ]);
        try {
            return response()->json(['data' => $crowdfunding->createCampaign($request->user(), $payload)], 201);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function submit(CrowdfundingCampaign $campaign, CrowdfundingService $crowdfunding): JsonResponse
    {
        abort_unless((int) $campaign->creator->user_id === (int) request()->user()->id, 404);
        return response()->json(['data' => $crowdfunding->transition($campaign, 'SUBMITTED')]);
    }

    public function pledge(Request $request, CrowdfundingCampaign $campaign, CrowdfundingService $crowdfunding): JsonResponse
    {
        $payload = $request->validate(['amount' => ['required', 'numeric', 'gt:0'], 'anonymous_display' => ['nullable', 'boolean']]);
        try {
            return response()->json(['data' => $crowdfunding->pledge($request->user(), $campaign, $payload, $request->header('Idempotency-Key'))], 201);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function milestoneSubmit(Request $request, CrowdfundingMilestone $milestone, CrowdfundingService $crowdfunding): JsonResponse
    {
        return response()->json(['data' => $crowdfunding->submitMilestone($milestone, $request->user(), $request->validate(['evidence' => ['nullable', 'array']]))]);
    }

    public function update(Request $request, CrowdfundingCampaign $campaign, CrowdfundingService $crowdfunding): JsonResponse
    {
        $payload = $request->validate(['title' => ['required', 'string', 'max:180'], 'body' => ['required', 'string']]);
        return response()->json(['data' => $crowdfunding->publishUpdate($campaign, $request->user(), $payload)], 201);
    }

    public function history(Request $request): JsonResponse
    {
        return response()->json(['data' => $request->user()->crowdfundingPledges()->with('campaign:id,public_id,title,status,asset')->latest()->paginate(20)]);
    }

    public function logs(CrowdfundingCampaign $campaign): JsonResponse
    {
        return response()->json(['data' => $campaign->updates()->latest('published_at')->get()]);
    }

    public function comments(Request $request, CrowdfundingCampaign $campaign, CrowdfundingService $crowdfunding): JsonResponse
    {
        return response()->json(['data' => $crowdfunding->comments($campaign, (int) $request->query('per_page', 20))]);
    }

    public function comment(Request $request, CrowdfundingCampaign $campaign, CrowdfundingService $crowdfunding): JsonResponse
    {
        $payload = $request->validate([
            'parent_id' => ['nullable', 'integer', 'exists:crowdfunding_comments,id'],
            'type' => ['nullable', 'string'],
            'body' => ['required', 'string', 'min:2', 'max:2000'],
        ]);

        return response()->json(['data' => $crowdfunding->createComment($request->user(), $campaign, $payload)], 201);
    }

    public function reportComment(Request $request, CrowdfundingComment $comment, CrowdfundingService $crowdfunding): JsonResponse
    {
        return response()->json(['data' => $crowdfunding->reportComment($request->user(), $comment, $request->validate(['reason' => ['required', 'string']])['reason'])]);
    }

    public function uploadDocument(Request $request, CrowdfundingCampaign $campaign, CrowdfundingService $crowdfunding): JsonResponse
    {
        $payload = $request->validate([
            'document' => ['required', 'file', 'max:20480'],
            'document_type' => ['required', 'string'],
            'visibility' => ['required', 'string'],
        ]);

        try {
            return response()->json(['data' => $crowdfunding->uploadDocument($request->user(), $campaign, $payload['document'], $payload['document_type'], $payload['visibility'])], 201);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function document(Request $request, CrowdfundingDocument $document, CrowdfundingService $crowdfunding): \Symfony\Component\HttpFoundation\BinaryFileResponse
    {
        return response()->file($crowdfunding->documentAccess($request->user(), $document));
    }
}
