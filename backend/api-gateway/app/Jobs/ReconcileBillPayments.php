<?php

declare(strict_types=1);

namespace App\Jobs;

use App\Models\BillPaymentReconciliationRun;
use App\Services\BillPayments\BillPaymentReconciliationService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\Middleware\WithoutOverlapping;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Log;
use Throwable;

class ReconcileBillPayments implements ShouldQueue
{
    use Dispatchable;
    use InteractsWithQueue;
    use Queueable;
    use SerializesModels;

    public int $tries = 3;

    public int $timeout = 120;

    public function __construct(public readonly string $runUuid) {}

    public function handle(BillPaymentReconciliationService $reconciliation): void
    {
        $reconciliation->run($this->runUuid);
    }

    public function middleware(): array
    {
        return [
            (new WithoutOverlapping('bill-payment-reconciliation:'.$this->runUuid))
                ->releaseAfter(10)
                ->expireAfter(180),
        ];
    }

    public function failed(Throwable $exception): void
    {
        $run = BillPaymentReconciliationRun::query()
            ->where('run_uuid', $this->runUuid)
            ->whereIn('status', ['QUEUED', 'RUNNING'])
            ->first();

        if ($run) {
            $run->forceFill([
                'status' => 'FAILED',
                'summary' => [
                    'error_code' => 'RECONCILIATION_WORKER_FAILED',
                    'exception_class' => get_class($exception),
                ],
                'finished_at' => now(),
            ])->save();
        }

        Log::error('Bill payment reconciliation job failed.', [
            'run_uuid' => $this->runUuid,
            'exception_class' => get_class($exception),
        ]);
    }
}
