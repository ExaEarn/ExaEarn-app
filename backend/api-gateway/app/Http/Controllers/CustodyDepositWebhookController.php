<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Services\Custody\DepositMonitoringService;
use App\Support\FinancialOperationsPolicy;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CustodyDepositWebhookController extends Controller
{
    public function addresses(): JsonResponse
    {
        return response()->json([
            'data' => DB::table('custody_address_assignments')
                ->join('custody_addresses', 'custody_addresses.id', '=', 'custody_address_assignments.custody_address_id')
                ->where('custody_address_assignments.status', 'ACTIVE')
                ->where('custody_addresses.status', 'ACTIVE')
                ->select([
                    'custody_address_assignments.user_id',
                    'custody_address_assignments.asset',
                    'custody_address_assignments.network',
                    'custody_addresses.address',
                    'custody_addresses.memo_tag',
                ])
                ->get(),
        ]);
    }

    public function deposit(
        Request $request,
        DepositMonitoringService $deposits,
        FinancialOperationsPolicy $policy,
    ): JsonResponse {
        $this->assertCustodyEnabled($policy);
        $evidence = $request->validate([
            'network' => ['required', 'string', 'max:32'],
            'asset' => ['required', 'string', 'max:16'],
            'tx_hash' => ['required', 'string', 'max:128'],
            'event_identifier' => ['required', 'string', 'max:160'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'destination' => ['required', 'string', 'max:255'],
            'sender' => ['nullable', 'string', 'max:255'],
            'block_height' => ['nullable', 'integer', 'min:0'],
            'block_hash' => ['nullable', 'string', 'max:255'],
            'confirmations' => ['required', 'integer', 'min:0'],
            'memo_tag' => ['nullable'],
            'metadata' => ['nullable', 'array'],
        ]);

        $deposit = $deposits->detect($evidence);
        $deposit = $deposits->updateConfirmations(
            (string) $deposit['deposit_id'],
            (int) $evidence['confirmations'],
            $evidence['block_hash'] ?? null,
        );
        if (($deposit['status'] ?? null) === 'CONFIRMED') {
            $deposit = $deposits->creditConfirmed((string) $deposit['deposit_id']);
        }

        $status = (string) ($deposit['status'] ?? 'PENDING');
        $terminal = in_array($status, [
            'CREDITED',
            'DUST',
            'UNSUPPORTED_ASSET_DETECTED',
            'REORGED',
        ], true);

        return response()->json([
            'status' => $status === 'CREDITED' ? 'duplicate' : strtolower($status),
            'deposit_id' => $deposit['deposit_id'] ?? null,
        ], $terminal ? 200 : 202);
    }

    public function reorg(
        Request $request,
        DepositMonitoringService $deposits,
        FinancialOperationsPolicy $policy,
    ): JsonResponse {
        $this->assertCustodyEnabled($policy);
        $evidence = $request->validate([
            'network' => ['required', 'string', 'max:32'],
            'tx_hash' => ['required', 'string', 'max:128'],
            'event_identifier' => ['required', 'string', 'max:160'],
            'block_height' => ['required', 'integer', 'min:0'],
            'block_hash' => ['nullable', 'string', 'max:255'],
        ]);

        return response()->json([
            'data' => $deposits->reverseForReorg(
                strtolower($evidence['network']),
                $evidence['tx_hash'],
                $evidence['event_identifier'],
                $evidence,
            ),
        ]);
    }

    private function assertCustodyEnabled(FinancialOperationsPolicy $policy): void
    {
        if (!$policy->custodyEnabled()) {
            abort(503, 'Custody deposit monitoring is disabled by production policy.');
        }
    }
}
