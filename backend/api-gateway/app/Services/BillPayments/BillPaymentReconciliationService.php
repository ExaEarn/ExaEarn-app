<?php

declare(strict_types=1);

namespace App\Services\BillPayments;

use App\Exceptions\BillPaymentUnavailableException;
use App\Models\BillPaymentProvider;
use App\Models\BillPaymentReconciliationItem;
use App\Models\BillPaymentReconciliationRun;
use App\Models\BillPaymentTransaction;
use Illuminate\Support\Facades\DB;

class BillPaymentReconciliationService
{
    public function __construct(private readonly BillPaymentProviderRegistry $providers) {}

    public function run(string $runUuid): void
    {
        $run = DB::transaction(function () use ($runUuid): ?BillPaymentReconciliationRun {
            $run = BillPaymentReconciliationRun::query()->where('run_uuid', $runUuid)->lockForUpdate()->firstOrFail();
            if (! in_array($run->status, ['QUEUED', 'RUNNING'], true)) {
                return null;
            }

            $run->forceFill(['status' => 'RUNNING', 'started_at' => now()])->save();

            return $run;
        });

        if (! $run) {
            return;
        }

        $transactions = BillPaymentTransaction::query()
            ->whereIn('status', ['SUBMITTED', 'PROCESSING', 'AWAITING_CONFIRMATION', 'UNKNOWN'])
            ->orderBy('id')
            ->get();

        $checked = 0;
        $discrepancies = 0;
        $blocked = 0;

        foreach ($transactions as $transaction) {
            $checked++;
            try {
                $provider = $this->providers->provider($transaction->provider_code);
            } catch (BillPaymentUnavailableException) {
                $blocked++;
                $this->finding($run, $transaction, 'PROVIDER_ADAPTER_UNAVAILABLE', 'No active adapter is available to reconcile this transaction.');

                continue;
            }

            if (! $transaction->provider_reference) {
                $discrepancies++;
                $this->finding($run, $transaction, 'PROVIDER_REFERENCE_MISSING', 'Submitted transaction has no provider reference.');

                continue;
            }

            $remote = $provider->transactionStatus($transaction->provider_reference);
            $remoteStatus = strtoupper((string) ($remote['status'] ?? ''));
            if (! in_array($remoteStatus, ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REVERSED'], true)) {
                $discrepancies++;
                $this->finding($run, $transaction, 'PROVIDER_STATUS_INVALID', 'Provider returned an unrecognized transaction status.');

                continue;
            }

            if ($remoteStatus !== strtoupper($transaction->status)) {
                $discrepancies++;
                $this->finding($run, $transaction, 'TRANSACTION_STATUS_MISMATCH', 'Provider and ExaEarn transaction statuses differ.', [
                    'provider_status' => $remoteStatus,
                    'ledger_status' => strtoupper($transaction->status),
                ]);
            }
        }

        $hasActiveProvider = BillPaymentProvider::query()
            ->where('status', 'ACTIVE')
            ->where('execution_enabled', true)
            ->whereIn('provider_code', $this->providers->configuredProviderCodes())
            ->exists();
        if ($transactions->isEmpty() && ! $hasActiveProvider) {
            $blocked++;
            $this->finding($run, null, 'NO_PROVIDER_ADAPTER_CONFIGURED', 'No bill payment provider is configured; reconciliation cannot verify provider settlement.');
        }

        $status = $blocked > 0
            ? 'BLOCKED'
            : ($discrepancies > 0 ? 'DISCREPANCY' : 'COMPLETED');

        $run->forceFill([
            'status' => $status,
            'transactions_checked' => $checked,
            'discrepancies_found' => $discrepancies,
            'summary' => [
                'transactions_checked' => $checked,
                'discrepancies_found' => $discrepancies,
                'blocked_checks' => $blocked,
                'ledger_mutations' => 0,
            ],
            'finished_at' => now(),
        ])->save();
    }

    private function finding(
        BillPaymentReconciliationRun $run,
        ?BillPaymentTransaction $transaction,
        string $code,
        string $message,
        array $metadata = [],
    ): void {
        $query = BillPaymentReconciliationItem::query()
            ->where('bill_payment_reconciliation_run_id', $run->id)
            ->where('code', $code);
        $transaction
            ? $query->where('bill_payment_transaction_id', $transaction->id)
            : $query->whereNull('bill_payment_transaction_id');
        $item = $query->first();

        if ($item) {
            $item->forceFill([
                'severity' => 'HIGH',
                'status' => 'OPEN',
                'message' => $message,
                'metadata' => $metadata,
            ])->save();

            return;
        }

        BillPaymentReconciliationItem::query()->create([
            'bill_payment_reconciliation_run_id' => $run->id,
            'bill_payment_transaction_id' => $transaction?->id,
            'severity' => 'HIGH',
            'code' => $code,
            'status' => 'OPEN',
            'message' => $message,
            'metadata' => $metadata,
        ]);
    }
}
