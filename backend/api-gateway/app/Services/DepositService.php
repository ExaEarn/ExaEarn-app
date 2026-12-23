<?php
declare(strict_types=1);

namespace App\Services;

use App\Models\Transaction;
use App\Support\FinancialOperationsPolicy;

class DepositService
{
    public function __construct(
        private readonly TransactionService $transactions,
        private readonly ReferralService $referrals,
    ) {
    }

    public function processDeposit(
        int $userId,
        string $currency,
        string $amount,
        ?string $reference,
        ?string $txHash,
        array $metadata = []
    ): Transaction {
        app(FinancialOperationsPolicy::class)->assertCustodyEnabled('legacy deposit processing');
        $transaction = $this->transactions->recordDeposit($userId, $currency, $amount, $reference, $txHash, $metadata);
        $eventKey = $txHash === null
            ? $transaction->transaction_id
            : BlockchainDepositIdentity::key($txHash, $metadata);

        $this->referrals->queueQualifiedActivity($userId, 'first_deposit', [
            'event_key' => $eventKey,
            'transaction_id' => $transaction->transaction_id,
            'wallet_address' => $metadata['from_address'] ?? null,
            'ip_address' => request()?->ip(),
        ]);

        return $transaction;
    }
}
