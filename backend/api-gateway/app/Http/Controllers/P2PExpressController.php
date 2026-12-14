<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Domain\P2P\Express\P2PExpressException;
use App\Domain\P2P\Express\P2PExpressQuoteService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class P2PExpressController extends Controller
{
    public function __construct(private readonly P2PExpressQuoteService $express) {}

    public function configuration(): JsonResponse
    {
        return response()->json(['data' => $this->express->configuration()]);
    }

    public function indicativeRates(): JsonResponse
    {
        return response()->json(['data' => $this->express->indicativeRates()]);
    }

    public function paymentMethods(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->express->paymentMethods($request->user())]);
    }

    public function createQuote(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'direction' => ['required', 'string', 'in:BUY,SELL'],
            'asset' => ['required', 'string', 'max:16'],
            'fiat_currency' => ['required', 'string', 'max:16'],
            'amount_type' => ['required', 'string', 'in:FIAT,CRYPTO'],
            'amount' => ['required', 'string', 'max:80', 'regex:/^\d+(?:\.\d+)?$/', 'numeric', 'gt:0'],
            'payment_method' => ['required', 'string', 'max:64'],
            'seller_payment_method_id' => ['required_if:direction,SELL', 'nullable', 'integer', 'min:1'],
            'policy' => ['nullable', 'string', 'in:BALANCED,BEST_PRICE,FASTEST,MOST_RELIABLE'],
        ]);

        try {
            return response()->json([
                'data' => $this->express->createQuote(
                    $request->user(),
                    $payload,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ], 201);
        } catch (P2PExpressException $exception) {
            return $this->expressError($exception);
        }
    }

    public function quote(Request $request, string $quoteUuid): JsonResponse
    {
        try {
            return response()->json(['data' => $this->express->getQuote($request->user(), $quoteUuid)]);
        } catch (P2PExpressException $exception) {
            return $this->expressError($exception);
        }
    }

    public function quoteHistory(Request $request): JsonResponse
    {
        $payload = $request->validate(['per_page' => ['nullable', 'integer', 'min:1', 'max:50']]);

        return response()->json([
            'data' => $this->express->quotes($request->user(), (int) ($payload['per_page'] ?? 20)),
        ]);
    }

    public function acceptQuote(Request $request, string $quoteUuid): JsonResponse
    {
        try {
            return response()->json([
                'data' => $this->express->acceptQuote(
                    $request->user(),
                    $quoteUuid,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ], 201);
        } catch (P2PExpressException $exception) {
            return $this->expressError($exception);
        }
    }

    public function cancelQuote(Request $request, string $quoteUuid): JsonResponse
    {
        try {
            return response()->json([
                'data' => $this->express->cancelQuote(
                    $request->user(),
                    $quoteUuid,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ]);
        } catch (P2PExpressException $exception) {
            return $this->expressError($exception);
        }
    }

    public function orders(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'status' => ['nullable', 'string', 'in:pending,payment_sent,disputed,released,cancelled,expired'],
        ]);

        return response()->json([
            'data' => $this->express->orders($request->user(), $payload['status'] ?? null),
        ]);
    }

    public function merchantSettings(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->express->merchantSettings($request->user())]);
    }

    public function updateMerchantSettings(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'enabled' => ['required', 'boolean'],
            'supported_assets' => ['required', 'array', 'max:32'],
            'supported_assets.*' => ['required', 'string', 'max:16'],
            'supported_fiat_currencies' => ['required', 'array', 'max:32'],
            'supported_fiat_currencies.*' => ['required', 'string', 'max:16'],
            'supported_payment_methods' => ['required', 'array', 'max:32'],
            'supported_payment_methods.*' => ['required', 'string', 'max:64'],
            'supported_regions' => ['nullable', 'array', 'max:64'],
            'supported_regions.*' => ['required', 'string', 'max:16'],
            'min_order_amount' => ['nullable', 'string', 'max:80', 'regex:/^\d+(?:\.\d+)?$/', 'numeric', 'gt:0'],
            'max_order_amount' => ['nullable', 'string', 'max:80', 'regex:/^\d+(?:\.\d+)?$/', 'numeric', 'gt:0'],
            'max_concurrent_orders' => ['required', 'integer', 'min:1', 'max:10'],
        ]);

        try {
            return response()->json(['data' => $this->express->updateMerchantSettings($request->user(), $payload)]);
        } catch (P2PExpressException $exception) {
            return $this->expressError($exception);
        }
    }

    public function merchantPerformance(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->express->merchantPerformance($request->user())]);
    }

    private function expressError(P2PExpressException $exception): JsonResponse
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
