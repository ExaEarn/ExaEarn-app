<?php

declare(strict_types=1);

namespace App\Jobs;

use App\Models\WithdrawRequest;
use App\Services\Treasury\WithdrawalSigner;
use App\Support\FinancialOperationsPolicy;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use RuntimeException;

class SignWithdrawalJob implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(
        public int $withdrawRequestId,
        public int $adminId,
    ) {
    }

    public function handle(WithdrawalSigner $withdrawalSigner): void
    {
        app(FinancialOperationsPolicy::class)->assertCustodyEnabled('legacy treasury withdrawal signing');
        $request = WithdrawRequest::findOrFail($this->withdrawRequestId);

        if ($request->status !== 'approved') {
            Log::warning('SignWithdrawalJob skipped: withdraw request not approved', [
                'withdraw_id' => $this->withdrawRequestId,
            ]);
            return;
        }

        if (
            (bool) config('treasury.security.multi_sig_required', false)
            && $request->approved_by !== null
            && (int) $request->approved_by === $this->adminId
        ) {
            throw new RuntimeException('A different administrator must sign this withdrawal.');
        }

        $txHash = $withdrawalSigner->signAndSend($request);

        $request->status = 'signed';
        $request->signed = true;
        $request->tx_hash = $txHash;
        $request->save();

        Log::info('SignWithdrawalJob completed', [
            'withdraw_id' => $request->id,
            'tx_hash' => $txHash,
            'admin_id' => $this->adminId,
        ]);
    }
}
