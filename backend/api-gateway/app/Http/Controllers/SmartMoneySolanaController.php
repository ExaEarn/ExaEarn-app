<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Services\SmartMoney\HeliusSolanaActivityService;
use Illuminate\Http\JsonResponse;
use RuntimeException;

class SmartMoneySolanaController extends Controller
{
    public function __construct(private readonly HeliusSolanaActivityService $activity)
    {
    }

    public function activity(): JsonResponse
    {
        try {
            return response()->json(['data' => $this->activity->activity()]);
        } catch (RuntimeException) {
            return response()->json([
                'message' => 'Helius Solana activity is temporarily unavailable.',
                'data' => ['provider' => 'Helius', 'network' => 'solana', 'status' => 'unavailable'],
            ], 502);
        }
    }

    public function health(): JsonResponse
    {
        try {
            return response()->json(['data' => $this->activity->health()]);
        } catch (RuntimeException) {
            return response()->json(['data' => ['provider' => 'Helius', 'network' => 'solana', 'status' => 'unavailable']], 502);
        }
    }
}
