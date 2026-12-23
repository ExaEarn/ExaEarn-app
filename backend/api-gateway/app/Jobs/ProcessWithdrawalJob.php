<?php
declare(strict_types=1);

namespace App\Jobs;

use App\Support\FinancialOperationsPolicy;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use RuntimeException;

class ProcessWithdrawalJob implements ShouldQueue
{
    use Dispatchable;
    use InteractsWithQueue;
    use Queueable;
    use SerializesModels;

    public function __construct(
        public readonly string $transactionId,
        public readonly ?string $txHash = null,
        public readonly ?string $failureReason = null
    ) {
    }

    public function handle(): void
    {
        app(FinancialOperationsPolicy::class)->assertCustodyEnabled('legacy withdrawal job');
        throw new RuntimeException('Legacy withdrawal job is disabled; use the custody withdrawal workflow.');
    }
}
