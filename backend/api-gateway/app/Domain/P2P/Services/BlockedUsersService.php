<?php

declare(strict_types=1);

namespace App\Domain\P2P\Services;

use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use RuntimeException;

final class BlockedUsersService
{
    public function __construct(private readonly CounterpartyRestrictionService $restrictions) {}

    public function block(User $blocker, int $targetUserId, array $payload = []): array
    {
        if ((int) $blocker->id === $targetUserId) {
            throw new RuntimeException('SELF_BLOCK_NOT_ALLOWED');
        }
        if (!User::query()->whereKey($targetUserId)->exists()) {
            throw new RuntimeException('COUNTERPARTY_NOT_FOUND');
        }

        return DB::transaction(function () use ($blocker, $targetUserId, $payload): array {
            $this->restrictions->lockPair((int) $blocker->id, $targetUserId);
            $existing = DB::table('p2p_blocked_counterparties')
                ->where('blocker_user_id', $blocker->id)
                ->where('blocked_user_id', $targetUserId)
                ->lockForUpdate()
                ->first();

            $now = now();
            if ($existing && $existing->status === 'ACTIVE') {
                return $this->blockedState((int) $existing->id);
            }

            $blockUuid = $existing ? (string) $existing->block_uuid : (string) Str::uuid();
            $auditReference = (string) Str::uuid();
            if ($existing) {
                DB::table('p2p_blocked_counterparties')->where('id', $existing->id)->update([
                    'reason_category' => $payload['reason_category'] ?? $existing->reason_category,
                    'reason_description' => $payload['reason_description'] ?? $existing->reason_description,
                    'status' => 'ACTIVE',
                    'removed_at' => null,
                    'blocked_at' => $now,
                    'audit_reference' => $auditReference,
                    'updated_at' => $now,
                ]);
                $blockId = (int) $existing->id;
            } else {
                $blockId = (int) DB::table('p2p_blocked_counterparties')->insertGetId([
                    'block_uuid' => $blockUuid,
                    'blocker_user_id' => $blocker->id,
                    'blocked_user_id' => $targetUserId,
                    'reason_category' => $payload['reason_category'] ?? null,
                    'reason_description' => $payload['reason_description'] ?? null,
                    'status' => 'ACTIVE',
                    'audit_reference' => $auditReference,
                    'blocked_at' => $now,
                    'removed_at' => null,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            DB::table('p2p_settings_audit_events')->insert([
                'event_uuid' => (string) Str::uuid(),
                'actor_user_id' => $blocker->id,
                'subject_user_id' => $targetUserId,
                'event_type' => 'COUNTERPARTY_BLOCKED',
                'metadata' => json_encode(['block_id' => $blockId], JSON_UNESCAPED_SLASHES),
                'occurred_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            Cache::forget("p2p:restriction:{$blocker->id}:{$targetUserId}");
            Cache::forget("p2p:restriction:{$targetUserId}:{$blocker->id}");
            return $this->blockedState($blockId);
        });
    }

    public function unblock(User $blocker, int|string $blockId): array
    {
        return DB::transaction(function () use ($blocker, $blockId): array {
            $query = DB::table('p2p_blocked_counterparties')->where('blocker_user_id', $blocker->id);
            $existing = ctype_digit((string) $blockId)
                ? (clone $query)->where('id', (int) $blockId)->lockForUpdate()->first()
                : (clone $query)->where('block_uuid', (string) $blockId)->lockForUpdate()->first();

            if (!$existing || $existing->status !== 'ACTIVE') {
                throw new RuntimeException('BLOCK_NOT_FOUND');
            }

            $now = now();
            DB::table('p2p_blocked_counterparties')->where('id', $existing->id)->update([
                'status' => 'REMOVED',
                'removed_at' => $now,
                'updated_at' => $now,
            ]);
            DB::table('p2p_settings_audit_events')->insert([
                'event_uuid' => (string) Str::uuid(),
                'actor_user_id' => $blocker->id,
                'subject_user_id' => $existing->blocked_user_id,
                'event_type' => 'COUNTERPARTY_UNBLOCKED',
                'metadata' => json_encode(['block_id' => $existing->id], JSON_UNESCAPED_SLASHES),
                'occurred_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            Cache::forget("p2p:restriction:{$blocker->id}:{$existing->blocked_user_id}");
            Cache::forget("p2p:restriction:{$existing->blocked_user_id}:{$blocker->id}");
            return [
                'block_id' => (int) $existing->id,
                'block_uuid' => (string) $existing->block_uuid,
                'target_user_id' => (int) $existing->blocked_user_id,
                'status' => 'REMOVED',
                'removed_at' => $now->toIso8601String(),
            ];
        });
    }

    public function list(User $blocker, array $filters = []): LengthAwarePaginator
    {
        $search = trim((string) ($filters['search'] ?? ''));
        $query = DB::table('p2p_blocked_counterparties as block')
            ->join('users as target', 'target.id', '=', 'block.blocked_user_id')
            ->where('block.blocker_user_id', $blocker->id)
            ->where('block.status', 'ACTIVE')
            ->select([
                'block.id',
                'block.block_uuid',
                'block.blocked_user_id',
                'target.name',
                'block.reason_category',
                'block.reason_description',
                'block.blocked_at',
                'block.created_at',
            ]);
        if ($search !== '') {
            $query->where('target.name', 'like', '%'.$search.'%');
        }

        $rows = $query->orderByDesc('block.blocked_at')->paginate(
            (int) ($filters['per_page'] ?? 20),
            ['*'],
            'page',
            (int) ($filters['page'] ?? 1)
        );

        return $rows->through(fn (object $row): array => [
            'block_id' => (int) $row->id,
            'block_uuid' => (string) $row->block_uuid,
            'target_user_id' => (int) $row->blocked_user_id,
            'display_name' => (string) $row->name,
            'avatar_url' => null,
            'reason_category' => $row->reason_category,
            'reason_description' => $row->reason_description,
            'blocked_at' => (string) $row->blocked_at,
        ]);
    }

    private function blockedState(int $blockId): array
    {
        $row = DB::table('p2p_blocked_counterparties')->where('id', $blockId)->first();
        return [
            'block_id' => (int) $row->id,
            'block_uuid' => (string) $row->block_uuid,
            'target_user_id' => (int) $row->blocked_user_id,
            'status' => (string) $row->status,
            'blocked_at' => (string) $row->blocked_at,
        ];
    }
}
