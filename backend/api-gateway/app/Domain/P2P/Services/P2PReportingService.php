<?php

declare(strict_types=1);

namespace App\Domain\P2P\Services;

use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

final class P2PReportingService
{
    public function __construct(private readonly BlockedUsersService $blockedUsers) {}

    public function listFor(User $reporter, int $perPage): LengthAwarePaginator
    {
        return DB::table('p2p_user_reports')
            ->where('reporter_user_id', $reporter->id)
            ->select(['id', 'report_uuid', 'reported_user_id', 'trade_id', 'category', 'status', 'submitted_at'])
            ->orderByDesc('submitted_at')
            ->paginate($perPage);
    }

    public function findFor(User $reporter, int $reportId): ?object
    {
        return DB::table('p2p_user_reports')
            ->where('id', $reportId)
            ->where('reporter_user_id', $reporter->id)
            ->select(['id', 'report_uuid', 'reported_user_id', 'trade_id', 'category', 'description', 'status', 'submitted_at'])
            ->first();
    }

    public function create(User $reporter, array $payload): array
    {
        $reportedUserId = (int) $payload['reported_user_id'];
        if ((int) $reporter->id === $reportedUserId) {
            throw new RuntimeException('SELF_REPORT_NOT_ALLOWED');
        }

        $dedupeHash = hash('sha256', implode('|', [
            (string) $reporter->id,
            (string) $reportedUserId,
            (string) ($payload['trade_id'] ?? ''),
            (string) $payload['category'],
            (string) ($payload['description'] ?? ''),
        ]));
        $now = now();
        $reportId = DB::transaction(function () use ($reporter, $payload, $reportedUserId, $dedupeHash, $now): int {
            $existing = DB::table('p2p_user_reports')
                ->where('reporter_user_id', $reporter->id)
                ->where('dedupe_hash', $dedupeHash)
                ->lockForUpdate()
                ->first();
            if ($existing) {
                return (int) $existing->id;
            }

            $id = (int) DB::table('p2p_user_reports')->insertGetId([
                'report_uuid' => (string) Str::uuid(),
                'reporter_user_id' => $reporter->id,
                'reported_user_id' => $reportedUserId,
                'trade_id' => $payload['trade_id'] ?? null,
                'category' => $payload['category'],
                'description' => $payload['description'] ?? null,
                'evidence_references' => isset($payload['evidence_references'])
                    ? json_encode(array_values($payload['evidence_references']), JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)
                    : null,
                'dedupe_hash' => $dedupeHash,
                'status' => 'SUBMITTED',
                'submitted_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
            DB::table('p2p_settings_audit_events')->insert([
                'event_uuid' => (string) Str::uuid(),
                'actor_user_id' => $reporter->id,
                'subject_user_id' => $reportedUserId,
                'event_type' => 'COUNTERPARTY_REPORTED',
                'metadata' => json_encode(['report_id' => $id], JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
                'occurred_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            return $id;
        });

        $blockOutcome = null;
        if (in_array($payload['action'] ?? 'REPORT_ONLY', ['BLOCK_ONLY', 'REPORT_AND_BLOCK'], true)) {
            try {
                $blockOutcome = $this->blockedUsers->block($reporter, $reportedUserId, [
                    'reason_category' => 'OTHER',
                    'reason_description' => 'Created through report workflow.',
                ]);
            } catch (RuntimeException $exception) {
                $blockOutcome = ['status' => 'FAILED', 'code' => $exception->getMessage()];
            }
        }

        $report = DB::table('p2p_user_reports')->where('id', $reportId)->first();

        return [
            'report_id' => (int) $report->id,
            'report_uuid' => (string) $report->report_uuid,
            'status' => (string) $report->status,
            'block_outcome' => $blockOutcome,
        ];
    }
}
