<?php

declare(strict_types=1);

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class P2PExpressOperationsController extends Controller
{
    public function overview(): JsonResponse
    {
        $statusCounts = DB::table('p2p_express_quotes')
            ->select('status', DB::raw('COUNT(*) AS total'))
            ->groupBy('status')
            ->pluck('total', 'status');

        return response()->json([
            'data' => [
                'paused' => (bool) DB::table('p2p_express_control_state')
                    ->where('control_key', 'global_pause')
                    ->value('is_enabled'),
                'enabled_by_environment' => (bool) config('p2p_express.enabled'),
                'quotes_by_status' => $statusCounts,
                'active_liquidity_reservations' => (int) DB::table('p2p_express_liquidity_reservations')
                    ->where('status', 'ACTIVE')
                    ->where('expires_at', '>', now())
                    ->count(),
                'active_reserved_crypto' => (string) DB::table('p2p_express_liquidity_reservations')
                    ->where('status', 'ACTIVE')
                    ->where('expires_at', '>', now())
                    ->sum('crypto_amount'),
                'accepted_volume_30d' => (string) DB::table('p2p_trades')
                    ->where('execution_mode', 'EXPRESS')
                    ->where('status', 'released')
                    ->where('created_at', '>=', now()->subDays(30))
                    ->sum('fiat_amount'),
                'approved_merchants' => (int) DB::table('p2p_merchant_profiles')
                    ->join('p2p_express_merchant_settings', 'p2p_express_merchant_settings.user_id', '=', 'p2p_merchant_profiles.user_id')
                    ->whereIn('p2p_merchant_profiles.state', ['approved', 'active'])
                    ->whereNull('p2p_merchant_profiles.restricted_at')
                    ->where('p2p_express_merchant_settings.is_enabled', true)
                    ->count(),
            ],
        ]);
    }

    public function quotes(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'status' => ['nullable', 'string', 'in:ACTIVE,ACCEPTED,CANCELLED,EXPIRED,REJECTED'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $query = DB::table('p2p_express_quotes')
            ->select([
                'quote_uuid',
                'user_id',
                'merchant_user_id',
                'ad_id',
                'direction',
                'asset',
                'fiat_currency',
                'crypto_amount',
                'fiat_amount',
                'price',
                'fee_amount',
                'status',
                'expires_at',
                'accepted_trade_id',
                'created_at',
            ])
            ->latest('id');
        if (isset($payload['status'])) {
            $query->where('status', $payload['status']);
        }

        return response()->json(['data' => $query->paginate((int) ($payload['per_page'] ?? 30))]);
    }

    public function matchingDecisions(Request $request): JsonResponse
    {
        $payload = $request->validate(['per_page' => ['nullable', 'integer', 'min:1', 'max:100']]);

        return response()->json([
            'data' => DB::table('p2p_express_matching_decisions')
                ->select([
                    'decision_uuid',
                    'user_id',
                    'direction',
                    'asset',
                    'fiat_currency',
                    'amount_type',
                    'requested_amount',
                    'policy',
                    'score_version',
                    'outcome',
                    'candidate_count',
                    'selected_ad_id',
                    'selected_merchant_user_id',
                    'created_at',
                ])
                ->latest('id')
                ->paginate((int) ($payload['per_page'] ?? 30)),
        ]);
    }

    public function merchants(): JsonResponse
    {
        return response()->json([
            'data' => DB::table('p2p_express_merchant_settings')
                ->join('p2p_merchant_profiles', 'p2p_merchant_profiles.user_id', '=', 'p2p_express_merchant_settings.user_id')
                ->join('users', 'users.id', '=', 'p2p_express_merchant_settings.user_id')
                ->select([
                    'users.id as user_id',
                    'p2p_merchant_profiles.display_name',
                    'p2p_merchant_profiles.state',
                    'p2p_merchant_profiles.reputation_score',
                    'p2p_merchant_profiles.completion_rate',
                    'p2p_merchant_profiles.dispute_rate',
                    'p2p_merchant_profiles.restricted_at',
                    'p2p_express_merchant_settings.is_enabled',
                    'p2p_express_merchant_settings.supported_assets',
                    'p2p_express_merchant_settings.supported_fiat_currencies',
                    'p2p_express_merchant_settings.supported_payment_methods',
                    'p2p_express_merchant_settings.max_concurrent_orders',
                    'p2p_express_merchant_settings.updated_at',
                ])
                ->latest('p2p_express_merchant_settings.updated_at')
                ->paginate(50),
        ]);
    }

    public function riskEvents(Request $request): JsonResponse
    {
        $payload = $request->validate(['per_page' => ['nullable', 'integer', 'min:1', 'max:100']]);

        return response()->json([
            'data' => DB::table('p2p_risk_events')
                ->whereIn('metadata->action', ['express_quote', 'express_accept'])
                ->select(['risk_event_id', 'user_id', 'trade_id', 'decision', 'severity', 'signals', 'metadata', 'created_at'])
                ->latest('id')
                ->paginate((int) ($payload['per_page'] ?? 30)),
        ]);
    }

    public function emergencySuspend(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'reason' => ['required', 'string', 'min:8', 'max:1000'],
        ]);

        DB::transaction(function () use ($payload, $request): void {
            $control = DB::table('p2p_express_control_state')
                ->where('control_key', 'global_pause')
                ->lockForUpdate()
                ->first();
            if (! $control) {
                abort(503, 'Express control state is unavailable.');
            }

            DB::table('p2p_express_control_state')
                ->where('id', $control->id)
                ->update([
                    'is_enabled' => true,
                    'updated_by' => $request->user()->id,
                    'updated_at' => now(),
                ]);
            DB::table('p2p_express_execution_events')->insert([
                'event_uuid' => (string) Str::uuid(),
                'user_id' => $request->user()->id,
                'quote_id' => null,
                'trade_id' => null,
                'event_type' => 'GLOBAL_EMERGENCY_SUSPEND',
                'delivery_status' => 'RECORDED',
                'payload' => json_encode([
                    'actor_user_id' => $request->user()->id,
                    'reason' => $payload['reason'],
                ], JSON_THROW_ON_ERROR),
                'occurred_at' => now(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        });

        return response()->json([
            'data' => [
                'paused' => true,
                'message' => 'New Express quotes and acceptances are suspended. Existing P2P orders remain available through their normal lifecycle.',
            ],
        ]);
    }
}
