<?php

declare(strict_types=1);

namespace App\Jobs;

use App\Models\ExaLaunchDistributionProvider;
use App\Models\ExaLaunchDistributionRecord;
use App\Services\ExaLaunchDistributionSyncService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class VerifyExaLaunchDistributionJob implements ShouldQueue
{
    use Dispatchable;
    use InteractsWithQueue;
    use Queueable;
    use SerializesModels;

    public function __construct(
        public readonly int $recordId,
    ) {
    }

    public function handle(ExaLaunchDistributionSyncService $sync): void
    {
        $record = ExaLaunchDistributionRecord::query()
            ->with(['project.owner', 'provider'])
            ->findOrFail($this->recordId);
        $provider = $record->provider;
        if (!$provider instanceof ExaLaunchDistributionProvider || $provider->integration_status === 'MANUAL_VERIFICATION_REQUIRED') {
            return;
        }
        $sync->sync($record->project->owner, $record->project, $provider->code);
    }
}
