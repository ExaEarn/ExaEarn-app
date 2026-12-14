<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Domain\P2P\BlockTrade\BlockTradeException;
use App\Domain\P2P\BlockTrade\BlockTradeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BlockTradeController extends Controller
{
    public function __construct(private readonly BlockTradeService $blockTrade) {}

    public function configuration(): JsonResponse
    {
        return response()->json(['data' => $this->blockTrade->configuration()]);
    }

    public function assets(): JsonResponse
    {
        return response()->json(['data' => $this->blockTrade->assets()]);
    }

    public function limits(): JsonResponse
    {
        return response()->json(['data' => $this->blockTrade->limits()]);
    }

    public function eligibility(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->blockTrade->eligibility($request->user())]);
    }

    public function paymentMethods(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->blockTrade->paymentMethods($request->user())]);
    }

    public function ads(Request $request): JsonResponse
    {
        try {
            $payload = $request->validate([
                'asset' => ['nullable', 'string', 'max:16'],
                'fiat_currency' => ['nullable', 'string', 'max:16'],
                'direction' => ['nullable', 'string', 'in:BUY,SELL'],
                'per_page' => ['nullable', 'integer', 'min:1', 'max:50'],
            ]);

            return response()->json(['data' => $this->blockTrade->ads($request->user(), $payload)]);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function ad(Request $request, int $adId): JsonResponse
    {
        try {
            return response()->json(['data' => $this->blockTrade->ad($request->user(), $adId)]);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function marketplaceQuoteRequest(Request $request, int $adId): JsonResponse
    {
        $payload = $request->validate([
            'direction' => ['required', 'string', 'in:BUY,SELL'],
            'asset' => ['required', 'string', 'max:16'],
            'fiat_currency' => ['required', 'string', 'max:16'],
            'amount_type' => ['required', 'string', 'in:FIAT,CRYPTO'],
            'amount' => ['required', 'string', 'regex:/^\d+(?:\.\d+)?$/', 'max:80'],
            'payment_method' => ['required', 'string', 'max:64'],
            'seller_payment_method_id' => ['required_if:direction,SELL', 'nullable', 'integer', 'min:1'],
        ]);

        try {
            return response()->json([
                'data' => $this->blockTrade->marketplaceQuoteRequest(
                    $request->user(),
                    $adId,
                    $payload,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ], 201);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function createRfq(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'direction' => ['required', 'string', 'in:BUY,SELL'],
            'asset' => ['required', 'string', 'max:16'],
            'fiat_currency' => ['required', 'string', 'max:16'],
            'amount_type' => ['required', 'string', 'in:FIAT,CRYPTO'],
            'amount' => ['required', 'string', 'regex:/^\d+(?:\.\d+)?$/', 'max:80'],
            'payment_method' => ['required', 'string', 'max:64'],
            'seller_payment_method_id' => ['nullable', 'integer', 'min:1'],
            'settlement_preference' => ['nullable', 'string', 'max:32'],
        ]);

        try {
            return response()->json([
                'data' => $this->blockTrade->createRfq(
                    $request->user(),
                    $payload,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ], 201);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function rfqs(Request $request): JsonResponse
    {
        $payload = $request->validate(['per_page' => ['nullable', 'integer', 'min:1', 'max:50']]);

        return response()->json([
            'data' => $this->blockTrade->rfqs($request->user(), (int) ($payload['per_page'] ?? 20)),
        ]);
    }

    public function rfq(Request $request, string $rfqUuid): JsonResponse
    {
        try {
            return response()->json(['data' => $this->blockTrade->rfq($request->user(), $rfqUuid)]);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function quotes(Request $request, string $rfqUuid): JsonResponse
    {
        try {
            return response()->json(['data' => $this->blockTrade->quotes($request->user(), $rfqUuid)]);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function cancelRfq(Request $request, string $rfqUuid): JsonResponse
    {
        try {
            return response()->json([
                'data' => $this->blockTrade->cancelRfq(
                    $request->user(),
                    $rfqUuid,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ]);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function quote(Request $request, string $quoteUuid): JsonResponse
    {
        try {
            return response()->json(['data' => $this->blockTrade->quote($request->user(), $quoteUuid)]);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function acceptQuote(Request $request, string $quoteUuid): JsonResponse
    {
        try {
            return response()->json([
                'data' => $this->blockTrade->acceptQuote(
                    $request->user(),
                    $quoteUuid,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ], 201);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function rejectQuote(Request $request, string $quoteUuid): JsonResponse
    {
        try {
            return response()->json([
                'data' => $this->blockTrade->rejectQuote(
                    $request->user(),
                    $quoteUuid,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ]);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function merchantProfile(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->blockTrade->merchantProfile($request->user())]);
    }

    public function merchantRfqs(Request $request): JsonResponse
    {
        try {
            $payload = $request->validate(['per_page' => ['nullable', 'integer', 'min:1', 'max:50']]);
            return response()->json([
                'data' => $this->blockTrade->merchantRfqs($request->user(), (int) ($payload['per_page'] ?? 20)),
            ]);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function submitMerchantQuote(Request $request, string $rfqUuid): JsonResponse
    {
        $payload = $request->validate([
            'payment_method' => ['nullable', 'string', 'max:64'],
            'seller_payment_method_id' => ['nullable', 'integer', 'min:1'],
        ]);

        try {
            return response()->json([
                'data' => $this->blockTrade->submitMerchantQuote(
                    $request->user(),
                    $rfqUuid,
                    $payload,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ], 201);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function merchantLiquidity(Request $request): JsonResponse
    {
        try {
            return response()->json(['data' => $this->blockTrade->merchantLiquidity($request->user())]);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function merchantPerformance(Request $request): JsonResponse
    {
        try {
            return response()->json(['data' => $this->blockTrade->merchantPerformance($request->user())]);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    public function orders(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'status' => ['nullable', 'string', 'max:32'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:50'],
        ]);

        return response()->json([
            'data' => $this->blockTrade->orders(
                $request->user(),
                $payload['status'] ?? null,
                (int) ($payload['per_page'] ?? 20)
            ),
        ]);
    }

    public function order(Request $request, string $tradeUuid): JsonResponse
    {
        try {
            return response()->json(['data' => $this->blockTrade->order($request->user(), $tradeUuid)]);
        } catch (BlockTradeException $exception) {
            return $this->error($exception);
        }
    }

    private function error(BlockTradeException $exception): JsonResponse
    {
        return response()->json([
            'success' => false,
            'error' => [
                'code' => $exception->errorCode,
                'message' => $exception->getMessage(),
                'details' => $exception->details,
            ],
        ], $exception->httpStatus);
    }
}
