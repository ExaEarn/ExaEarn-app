<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Services\Options\BinanceOptionsMarketDataService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use InvalidArgumentException;
use RuntimeException;

class OptionsMarketDataController extends Controller
{
    public function __construct(private readonly BinanceOptionsMarketDataService $marketData)
    {
    }

    public function market(Request $request): JsonResponse
    {
        try {
            return response()->json(['data' => $this->marketData->market((string) $request->query('underlying', 'BTC'))]);
        } catch (InvalidArgumentException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        } catch (RuntimeException) {
            return response()->json(['message' => 'Binance Options market data is temporarily unavailable.'], 502);
        }
    }

    public function openInterest(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'underlying' => ['required', 'string', 'in:BTC,ETH'],
            'expiration' => ['required', 'regex:/^\d{6}$/'],
        ]);
        try {
            return response()->json(['data' => $this->marketData->openInterest($validated['underlying'], $validated['expiration'])]);
        } catch (InvalidArgumentException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        } catch (RuntimeException) {
            return response()->json(['message' => 'Binance Options open interest is temporarily unavailable.'], 502);
        }
    }

    public function orderBook(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'symbol' => ['required', 'string', 'max:40'],
            'limit' => ['nullable', 'integer', 'min:5', 'max:100'],
        ]);
        try {
            return response()->json(['data' => $this->marketData->orderBook($validated['symbol'], (int) ($validated['limit'] ?? 20))]);
        } catch (InvalidArgumentException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        } catch (RuntimeException) {
            return response()->json(['message' => 'Binance Options order book is temporarily unavailable.'], 502);
        }
    }

    public function candles(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'symbol' => ['required', 'string', 'max:40'],
            'interval' => ['nullable', 'string', 'in:1m,3m,5m,15m,30m,1h,4h,1d'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:500'],
        ]);
        try {
            return response()->json(['data' => $this->marketData->candles(
                $validated['symbol'],
                (string) ($validated['interval'] ?? '1m'),
                (int) ($validated['limit'] ?? 100),
            )]);
        } catch (InvalidArgumentException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        } catch (RuntimeException) {
            return response()->json(['message' => 'Binance Options chart data is temporarily unavailable.'], 502);
        }
    }

    public function health(): JsonResponse
    {
        try {
            return response()->json(['data' => $this->marketData->health()]);
        } catch (RuntimeException) {
            return response()->json(['data' => ['provider' => 'Binance Options', 'status' => 'unavailable']], 502);
        }
    }

    public function executionDisabled(?string $orderId = null): JsonResponse
    {
        return response()->json([
            'message' => 'Options trading coming soon.',
            'execution_enabled' => false,
        ], 403);
    }
}
