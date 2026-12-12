<?php

declare(strict_types=1);

namespace App\Jobs;

use App\Models\ExaPayOperationalOutbox;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

final class ProcessExaPayOperationalOutbox implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    public function handle(): void
    {
        $events = ExaPayOperationalOutbox::query()
            ->where('status', 'PENDING')
            ->where(fn ($query) => $query->whereNull('next_attempt_at')->orWhere('next_attempt_at', '<=', now()))
            ->orderBy('id')
            ->limit(100)
            ->get();

        foreach ($events as $event) {
            try {
                DB::transaction(function () use ($event): void {
                    $locked = ExaPayOperationalOutbox::query()->whereKey($event->id)->lockForUpdate()->first();
                    if (!$locked || $locked->status !== 'PENDING') return;
                    $locked->attempt_count = (int) $locked->attempt_count + 1;
                    $locked->save();

                    Log::info('ExaPay operational outbox event delivered to the isolated audit pipeline.', [
                        'event_uuid' => $locked->event_uuid,
                        'event_type' => $locked->event_type,
                        'aggregate_type' => $locked->aggregate_type,
                        'aggregate_id' => $locked->aggregate_id,
                        'simulation_only' => true,
                        'attempt_count' => $locked->attempt_count,
                    ]);
                    $locked->status = 'PUBLISHED';
                    $locked->published_at = now();
                    $locked->last_error = null;
                    $locked->save();
                }, 3);
            } catch (\Throwable $exception) {
                $attempt = (int) $event->attempt_count + 1;
                $delay = min(900, 30 * (2 ** max(0, $attempt - 1)));
                $event->attempt_count = $attempt;
                $event->next_attempt_at = now()->addSeconds($delay);
                $event->last_error = substr($exception::class, 0, 255);
                if ($attempt >= 5) {
                    $event->status = 'DEAD_LETTER';
                    $event->dead_lettered_at = now();
                }
                $event->save();
            }
        }
    }
}
