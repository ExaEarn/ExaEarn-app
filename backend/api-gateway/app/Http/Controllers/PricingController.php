<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\PricingRule;
use App\Services\PricingPolicyEngine;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PricingController extends Controller
{
    public function preview(Request $request, PricingPolicyEngine $pricing): JsonResponse
    {
        if (!(bool) config('pricing.enabled', true) || (bool) config('pricing.shadow_mode', true)) {
            return response()->json([
                'message' => 'A public estimate is unavailable while central pricing is disabled or running in shadow mode. Review the authenticated transaction quote for the applicable fee.',
            ], 409);
        }

        $data = $request->validate([
            'product' => ['required', 'string', 'max:60'],
            'operation' => ['required', 'string', 'max:80'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'asset' => ['nullable', 'string', 'max:24'],
            'currency' => ['nullable', 'string', 'max:24'],
            'network' => ['nullable', 'string', 'max:64'],
            'market_symbol' => ['nullable', 'string', 'max:40'],
            'country' => ['nullable', 'string', 'size:2'],
            'vip_tier' => ['nullable', 'string', 'max:24'],
            'merchant_tier' => ['nullable', 'string', 'max:40'],
            'promotion_code' => ['nullable', 'string', 'max:80'],
        ]);

        return response()->json(['data' => $pricing->preview($data)]);
    }

    public function publicFees(Request $request): JsonResponse
    {
        $data = $request->validate([
            'product' => ['nullable', 'string', 'max:60'],
            'operation' => ['nullable', 'string', 'max:80'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $publicOperations = [
            'SPOT' => ['MAKER_FEE', 'TAKER_FEE'],
            'FUTURES' => ['MAKER_FEE', 'TAKER_FEE'],
            'CONVERT' => ['FEE'],
            'P2P' => ['MAKER_FEE', 'TAKER_FEE', 'MERCHANT_FEE'],
            'FIAT' => ['DEPOSIT_FEE', 'WITHDRAWAL_FEE'],
            'FIAT_DEPOSIT' => ['FEE'],
            'WITHDRAWAL' => ['FEE', 'NETWORK_FEE', 'PLATFORM_FEE'],
            'STAKING' => ['PLATFORM_COMMISSION'],
            'EXAAI' => ['SUBSCRIPTION_FEE', 'USAGE_FEE'],
            'GIFTCARD' => ['BUY_MARKUP', 'SELL_DISCOUNT', 'PLATFORM_FEE'],
        ];

        $rules = PricingRule::query()
            ->where('status', 'ACTIVE')
            ->whereNull('user_id')
            ->whereNull('institution_id')
            ->whereNull('vip_tier')
            ->whereNull('merchant_tier')
            ->whereNull('promotion_code')
            ->whereNull('metadata->pricing_dimensions')
            ->where(function ($query): void {
                $query->where(function ($global): void {
                    $global->where('precedence_scope', 'PRODUCT_DEFAULT')->whereNull('country');
                })->orWhere(function ($regional): void {
                    $regional->where('precedence_scope', 'COUNTRY')->whereNotNull('country');
                });
            })
            ->where(function ($query) use ($publicOperations): void {
                foreach ($publicOperations as $product => $operations) {
                    $query->orWhere(function ($productQuery) use ($product, $operations): void {
                        $productQuery->where('product', $product)->whereIn('operation', $operations);
                    });
                }
            })
            ->when($data['product'] ?? null, fn ($query, string $product) => $query->where('product', strtoupper($product)))
            ->when($data['operation'] ?? null, fn ($query, string $operation) => $query->where('operation', strtoupper($operation)))
            ->where(function ($query): void {
                $query->whereNull('effective_from')->orWhere('effective_from', '<=', now());
            })
            ->where(function ($query): void {
                $query->whereNull('effective_until')->orWhere('effective_until', '>', now());
            })
            ->orderBy('product')
            ->orderBy('operation')
            ->orderByDesc('priority')
            ->paginate((int) ($data['per_page'] ?? 50))
            ->through(fn (PricingRule $rule): array => [
                'rule_uuid' => $rule->rule_uuid,
                'version' => $rule->version,
                'product' => $rule->product,
                'operation' => $rule->operation,
                'fee_type' => $rule->fee_type,
                'value' => (string) $rule->value,
                'fixed_value' => (string) $rule->fixed_value,
                'percentage_bps' => (string) $rule->percentage_bps,
                'spread_bps' => (string) $rule->spread_bps,
                'min_fee' => $rule->min_fee === null ? null : (string) $rule->min_fee,
                'max_fee' => $rule->max_fee === null ? null : (string) $rule->max_fee,
                'currency' => $rule->currency,
                'asset' => $rule->asset,
                'network' => $rule->network,
                'market_symbol' => $rule->market_symbol,
                'country' => $rule->country,
                'precedence_scope' => $rule->precedence_scope,
                'effective_from' => $rule->effective_from?->toISOString(),
                'effective_until' => $rule->effective_until?->toISOString(),
                'public_disclosure_confirmed' => (bool) data_get($rule->metadata, 'public_disclosure_confirmed', false),
            ]);

        return response()->json([
            'data' => $rules,
            'pricing_status' => [
                'public_rates_authoritative' => (bool) config('pricing.enabled', true) && !(bool) config('pricing.shadow_mode', true),
                'mode' => !(bool) config('pricing.enabled', true) ? 'DISABLED' : ((bool) config('pricing.shadow_mode', true) ? 'SHADOW' : 'ACTIVE'),
            ],
        ]);
    }
}

