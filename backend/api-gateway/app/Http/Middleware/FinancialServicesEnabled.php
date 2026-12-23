<?php

declare(strict_types=1);

namespace App\Http\Middleware;

use App\Support\FinancialOperationsPolicy;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class FinancialServicesEnabled
{
    private const MUTATING_PREFIXES = [
        'api/wallet',
        'api/transactions',
        'api/trade',
        'api/swap',
        'api/margin',
        'api/payments',
        'api/ledger',
        'api/withdrawals',
        'api/fiat-withdrawals',
        'api/futures',
        'api/staking',
        'api/fiat',
        'api/p2p',
        'api/v1/p2p',
        'api/v1/public/p2p',
        'api/bill-payments',
        'api/giftcard',
        'api/cards',
        'api/exapay',
        'api/organizations',
        'api/institutional',
        'api/agriculture',
        'api/crowdfunding',
        'api/rewards',
        'api/checkin',
        'api/exapoints',
        'api/affiliate',
        'api/webhooks/deposits',
        'api/webhooks/custody/deposits',
        'api/webhooks/payment',
        'api/webhooks/withdrawals',
        'api/webhooks/fiat',
        'api/webhooks/fiat-payments',
        'api/webhooks/fiat-withdrawals',
        'api/webhooks/bill-payments',
        'api/webhooks/treasury-deposits',
        'api/admin/finance',
        'api/admin/treasury',
        'api/admin/v1/finance',
        'api/admin/v1/custody',
        'api/admin/v1/fiat',
        'api/admin/v1/p2p',
        'api/admin/v1/staking',
        'api/admin/v1/trading',
        'api/admin/v1/operations/insurance-fund',
        'api/admin/v1/liquidity',
        'api/admin/v1/bill-payments',
        'api/admin/giftcard',
    ];

    public function handle(Request $request, Closure $next): Response
    {
        if (in_array($request->method(), ['GET', 'HEAD', 'OPTIONS'], true)
            || app(FinancialOperationsPolicy::class)->enabled()
            || !$this->isFinancialMutation($request)) {
            return $next($request);
        }

        return response()->json([
            'message' => 'Financial operations are disabled by production policy.',
            'status' => 'financial_services_disabled',
        ], 503);
    }

    private function isFinancialMutation(Request $request): bool
    {
        foreach (self::MUTATING_PREFIXES as $prefix) {
            if ($request->is($prefix) || $request->is($prefix.'/*')) {
                return true;
            }
        }

        return false;
    }
}
