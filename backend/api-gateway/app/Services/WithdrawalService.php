<?php

namespace App\Services;

use App\Models\Balance;
use App\Models\LedgerEntry;
use App\Models\Withdrawal;
use App\Support\FinancialOperationsPolicy;
use Illuminate\Support\Facades\DB;
use Exception;
use RuntimeException;

class WithdrawalService
{
    public function request(int $userId, string $asset, string $amount, string $address)
    {
        app(FinancialOperationsPolicy::class)->assertEnabled('legacy withdrawal request');
        return DB::transaction(function () use ($userId, $asset, $amount, $address) {
            $balance = Balance::where('user_id', $userId)->where('asset', $asset)->lockForUpdate()->firstOrFail();

            if ($balance->funding_available < $amount) {
                throw new Exception("Insufficient funds in funding wallet");
            }

            $before = $balance->funding_available;
            $balance->funding_available -= $amount;
            $balance->save();

            LedgerEntry::create([
                'user_id' => $userId,
                'wallet_type' => 'funding',
                'asset' => $asset,
                'amount' => -$amount,
                'type' => 'withdrawal',
                'reference_id' => 'temp_id', // to be updated
                'balance_before' => $before,
                'balance_after' => $balance->funding_available,
                'status' => 'pending'
            ]);

            $withdrawal = Withdrawal::create([
                'user_id' => $userId,
                'asset' => $asset,
                'amount' => $amount,
                'address' => $address,
                'status' => 'pending'
            ]);

            return $withdrawal;
        });
    }

    public function broadcast(Withdrawal $withdrawal): void
    {
        app(FinancialOperationsPolicy::class)->assertCustodyEnabled('legacy withdrawal broadcast');
        throw new RuntimeException('Legacy withdrawal broadcasting is disabled; use the approved custody signing workflow.');
    }

    public function complete(Withdrawal $withdrawal, string $txHash): void
    {
        app(FinancialOperationsPolicy::class)->assertCustodyEnabled('legacy withdrawal completion');
        throw new RuntimeException('Legacy withdrawal completion is disabled; use the custody withdrawal workflow.');
    }

    public function fail(Withdrawal $withdrawal, string $reason): void
    {
        app(FinancialOperationsPolicy::class)->assertCustodyEnabled('legacy withdrawal failure handling');
        throw new RuntimeException('Legacy withdrawal failure handling is disabled; use the custody withdrawal workflow.');
    }
}
