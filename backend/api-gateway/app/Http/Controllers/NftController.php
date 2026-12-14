<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Services\NftService;
use App\Services\NftMediaService;
use App\Models\NftMediaAsset;
use App\Models\NftReport;
use App\Models\Nft;
use App\Models\NftCollection;
use App\Models\NftListing;
use App\Models\NftSale;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class NftController extends Controller
{
    public function __construct(private readonly NftService $nftService)
    {
    }

    public function publicCollections(Request $request): JsonResponse
    {
        $collections = NftCollection::query()
            ->withCount(['nfts as item_count' => fn ($query) => $query->where('status', 'active')->where('mint_status', 'CONFIRMED')->where('moderation_status', 'APPROVED')])
            ->where('status', 'ACTIVE')
            ->when($request->filled('chain'), fn ($query) => $query->where('chain', strtolower((string) $request->query('chain'))))
            ->latest()
            ->limit(50)
            ->get()
            ->map(fn (NftCollection $collection): array => [
                'slug' => $collection->slug,
                'name' => $collection->name,
                'chain' => $collection->chain,
                'contract_address' => $collection->contract_address,
                'verification_status' => $collection->verification_status,
                'royalty_percentage' => $collection->royalty_percentage,
                'utility_type' => $collection->utility_type,
                'item_count' => (int) $collection->item_count,
                'metadata' => $collection->metadata,
            ]);

        return response()->json(['data' => $collections]);
    }

    public function publicMarketplace(Request $request): JsonResponse
    {
        $listings = NftListing::query()
            ->with(['nft.collection'])
            ->where('status', 'active')
            ->whereHas('nft', fn ($query) => $query
                ->where('status', 'active')
                ->where('mint_status', 'CONFIRMED')
                ->where('moderation_status', 'APPROVED'))
            ->latest()
            ->limit(100)
            ->get()
            ->filter(fn (NftListing $listing) => $listing->nft !== null)
            ->map(fn (NftListing $listing): array => [
                'listing_uuid' => $listing->listing_uuid,
                'listing_type' => $listing->listing_type,
                'price_exa' => $listing->price_exa,
                'settlement_asset' => $listing->settlement_asset,
                'expires_at' => $listing->expires_at,
                'nft' => [
                    'nft_uuid' => $listing->nft->nft_uuid,
                    'token_id' => $listing->nft->token_id,
                    'contract_address' => $listing->nft->contract_address,
                    'name' => $listing->nft->name,
                    'chain' => $listing->nft->chain,
                    'token_standard' => $listing->nft->token_standard,
                    'utility_type' => $listing->nft->utility_type,
                    'tier' => $listing->nft->tier,
                    'media_url' => $listing->nft->media_url,
                    'metadata_url' => $listing->nft->metadata_url,
                    'creator_wallet' => $listing->nft->creator_wallet,
                    'collection' => $listing->nft->collection ? [
                        'slug' => $listing->nft->collection->slug,
                        'name' => $listing->nft->collection->name,
                        'verification_status' => $listing->nft->collection->verification_status,
                        'chain' => $listing->nft->collection->chain,
                        'royalty_percentage' => $listing->nft->collection->royalty_percentage,
                    ] : null,
                ],
            ]);

        return response()->json(['data' => $listings->values()]);
    }

    public function publicAsset(string $listingUuid): JsonResponse
    {
        $listing = NftListing::query()
            ->with('nft.collection')
            ->where('listing_uuid', $listingUuid)
            ->where('status', 'active')
            ->first();

        if (!$listing || !$listing->nft) {
            return response()->json(['message' => 'NFT listing not found.'], 404);
        }
        $nft = $listing->nft;
        if ($nft->status !== 'active' || $nft->mint_status !== 'CONFIRMED' || $nft->moderation_status !== 'APPROVED') {
            return response()->json(['message' => 'NFT listing is not publicly available.'], 404);
        }

        return response()->json(['data' => [
            'listing_uuid' => $listing->listing_uuid,
            'listing_type' => $listing->listing_type,
            'price_exa' => $listing->price_exa,
            'settlement_asset' => $listing->settlement_asset,
            'expires_at' => $listing->expires_at,
            'nft' => [
                'nft_uuid' => $nft->nft_uuid,
                'token_id' => $nft->token_id,
                'contract_address' => $nft->contract_address,
                'name' => $nft->name,
                'chain' => $nft->chain,
                'token_standard' => $nft->token_standard,
                'utility_type' => $nft->utility_type,
                'tier' => $nft->tier,
                'media_url' => $nft->media_url,
                'metadata_url' => $nft->metadata_url,
                'metadata' => $nft->metadata,
                'creator_wallet' => $nft->creator_wallet,
                'collection' => $nft->collection ? [
                    'slug' => $nft->collection->slug,
                    'name' => $nft->collection->name,
                    'verification_status' => $nft->collection->verification_status,
                    'chain' => $nft->collection->chain,
                    'contract_address' => $nft->collection->contract_address,
                    'royalty_percentage' => $nft->collection->royalty_percentage,
                ] : null,
            ],
        ]]);
    }

    public function dashboard(Request $request): JsonResponse
    {
        return response()->json([
            'data' => $this->nftService->dashboard($request->user()),
        ]);
    }

    public function collections(): JsonResponse
    {
        return response()->json([
            'data' => $this->nftService->collections()->values(),
        ]);
    }

    public function marketplace(Request $request): JsonResponse
    {
        return response()->json([
            'data' => $this->nftService->marketplace($request->only(['utility_type', 'phase']))->values(),
        ]);
    }

    public function myNfts(Request $request): JsonResponse
    {
        return response()->json([
            'data' => $this->nftService->myNfts($request->user())->values(),
        ]);
    }

    public function createCollection(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'utility_type' => ['required', 'string', 'max:50'],
            'creator_wallet' => ['nullable', 'string', 'max:255'],
            'royalty_percentage' => ['nullable', 'integer', 'min:0', 'max:10000'],
            'metadata' => ['nullable', 'array'],
        ]);

        $collection = $this->nftService->createCollection($payload);

        return response()->json([
            'message' => 'NFT collection created.',
            'data' => $collection,
        ], 201);
    }

    public function mint(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'utility_type' => ['required', 'string', 'max:50'],
            'name' => ['required', 'string', 'max:120'],
            'wallet_address' => ['required', 'string', 'max:255'],
            'tier' => ['nullable', 'string', 'max:50'],
            'symbol' => ['nullable', 'string', 'max:20'],
            'description' => ['nullable', 'string'],
            'image' => ['nullable', 'string', 'max:500'],
            'creator_wallet' => ['nullable', 'string', 'max:255'],
            'collection_name' => ['nullable', 'string', 'max:120'],
            'royalty_percentage' => ['nullable', 'integer', 'min:0', 'max:10000'],
            'current_value_exa' => ['nullable', 'numeric', 'gte:0'],
            'financial_profile' => ['nullable', 'array'],
            'metadata' => ['nullable', 'array'],
        ]);

        $nft = $this->nftService->mint($request->user(), array_merge($payload, ['idempotency_key' => $request->header('Idempotency-Key')]));

        return response()->json([
            'message' => 'Financial NFT minted.',
            'data' => $nft,
        ], 201);
    }

    public function upgrade(Request $request, int $nftId): JsonResponse
    {
        $payload = $request->validate([
            'wallet_address' => ['required', 'string', 'max:255'],
            'target_tier' => ['nullable', 'string', 'max:50'],
            'target_level' => ['nullable', 'integer', 'min:1'],
            'reason' => ['nullable', 'string', 'max:255'],
        ]);

        $nft = $this->nftService->upgrade($request->user(), $nftId, $payload);

        return response()->json([
            'message' => 'NFT upgraded.',
            'data' => $nft,
        ]);
    }

    public function subscribe(Request $request, int $nftId): JsonResponse
    {
        $payload = $request->validate([
            'plan' => ['required', 'string', 'max:50'],
            'wallet_address' => ['required', 'string', 'max:255'],
            'duration_days' => ['nullable', 'integer', 'min:1'],
        ]);

        $subscription = $this->nftService->subscribe($request->user(), $nftId, $payload);

        return response()->json([
            'message' => 'NFT subscription activated.',
            'data' => $subscription,
        ], 201);
    }

    public function createListing(Request $request, int $nftId): JsonResponse
    {
        $payload = $request->validate([
            'wallet_address' => ['required', 'string', 'max:255'],
            'price_exa' => ['required', 'numeric', 'gt:0'],
            'listing_type' => ['nullable', 'string', 'in:fixed_price,auction'],
            'expires_at' => ['nullable', 'date'],
        ]);

        $listing = $this->nftService->createListing($request->user(), $nftId, array_merge($payload, ['idempotency_key' => $request->header('Idempotency-Key')]));

        return response()->json([
            'message' => 'NFT listed for sale.',
            'data' => $listing,
        ], 201);
    }

    public function buyListing(Request $request, int $listingId): JsonResponse
    {
        $payload = $request->validate([
            'wallet_address' => ['required', 'string', 'max:255'],
            'buyer_wallet' => ['nullable', 'string', 'max:255'],
        ]);

        $sale = $this->nftService->buyListing($request->user(), $listingId, array_merge($payload, ['idempotency_key' => $request->header('Idempotency-Key')]));

        return response()->json([
            'message' => 'NFT purchased.',
            'data' => $sale,
        ], 201);
    }

    public function createAuction(Request $request, int $nftId): JsonResponse
    {
        $payload = $request->validate([
            'wallet_address' => ['required', 'string', 'max:255'],
            'starting_price_exa' => ['required', 'numeric', 'gt:0'],
            'reserve_price_exa' => ['nullable', 'numeric', 'gte:0'],
            'ends_at' => ['required', 'date'],
        ]);

        $auction = $this->nftService->createAuction($request->user(), $nftId, $payload);

        return response()->json([
            'message' => 'NFT auction created.',
            'data' => $auction,
        ], 201);
    }

    public function bid(Request $request, int $auctionId): JsonResponse
    {
        $payload = $request->validate([
            'wallet_address' => ['required', 'string', 'max:255'],
            'bid_amount_exa' => ['required', 'numeric', 'gt:0'],
        ]);

        $auction = $this->nftService->placeBid($request->user(), $auctionId, $payload);

        return response()->json([
            'message' => 'Bid placed.',
            'data' => $auction,
        ], 201);
    }

    public function finalizeAuction(int $auctionId): JsonResponse
    {
        $auction = $this->nftService->finalizeAuction($auctionId);

        return response()->json([
            'message' => 'Auction finalized.',
            'data' => $auction,
        ]);
    }

    public function report(Request $request, int $nftId): JsonResponse
    {
        $payload = $request->validate([
            'report_type' => ['required', 'string', 'max:80'],
            'listing_id' => ['nullable', 'integer'],
            'reason' => ['nullable', 'string', 'max:4000'],
            'evidence' => ['nullable', 'array'],
        ]);

        return response()->json([
            'message' => 'NFT report submitted for review.',
            'data' => $this->nftService->report($request->user(), $nftId, $payload),
        ], 201);
    }

    public function uploadMedia(Request $request, NftMediaService $media): JsonResponse
    {
        $payload = $request->validate([
            'file' => ['required', 'file'],
            'nft_id' => ['nullable', 'integer', 'exists:nfts,id'],
            'collection_id' => ['nullable', 'integer', 'exists:nft_collections,id'],
            'media_type' => ['required', 'string', 'max:40'],
            'visibility' => ['nullable', 'string', 'max:20'],
            'name' => ['nullable', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:1000'],
            'attributes' => ['nullable', 'array'],
        ]);

        try {
            return response()->json(['message' => 'NFT media uploaded.', 'data' => $media->upload($request->user(), $payload['file'], $payload)], 201);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function uploadReportEvidence(Request $request, NftReport $report, NftMediaService $media): JsonResponse
    {
        $payload = $request->validate(['file' => ['required', 'file']]);

        try {
            return response()->json(['message' => 'NFT report evidence uploaded.', 'data' => $media->uploadEvidence($request->user(), $report, $payload['file'])], 201);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function privateMedia(Request $request, NftMediaAsset $mediaAsset, NftMediaService $media): JsonResponse
    {
        try {
            return response()->json(['data' => ['url' => $media->privateUrl($request->user(), $mediaAsset)]]);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 403);
        }
    }
}
