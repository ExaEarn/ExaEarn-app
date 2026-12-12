<?php

declare(strict_types=1);

namespace App\Domain\P2P\Services;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

final class CounterpartyRestrictionService
{
    public function lockPair(int $firstUserId, int $secondUserId): void
    {
        if ($firstUserId === $secondUserId) {
            return;
        }

        [$lower, $higher] = $firstUserId < $secondUserId
            ? [$firstUserId, $secondUserId]
            : [$secondUserId, $firstUserId];

        DB::table('p2p_counterparty_pair_locks')->insertOrIgnore([
            'lower_user_id' => $lower,
            'higher_user_id' => $higher,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        DB::table('p2p_counterparty_pair_locks')
            ->where('lower_user_id', $lower)
            ->where('higher_user_id', $higher)
            ->lockForUpdate()
            ->firstOrFail();
    }

    public function isRestricted(int $firstUserId, int $secondUserId): bool
    {
        if ($firstUserId === $secondUserId) {
            return false;
        }

        return DB::table('p2p_blocked_counterparties')
            ->where('status', 'ACTIVE')
            ->where(function ($query) use ($firstUserId, $secondUserId): void {
                $query->where(function ($direct) use ($firstUserId, $secondUserId): void {
                    $direct->where('blocker_user_id', $firstUserId)
                        ->where('blocked_user_id', $secondUserId);
                })->orWhere(function ($reverse) use ($firstUserId, $secondUserId): void {
                    $reverse->where('blocker_user_id', $secondUserId)
                        ->where('blocked_user_id', $firstUserId);
                });
            })
            ->exists();
    }

    public function excludeRestrictedAds(Builder $query, int $actorUserId): Builder
    {
        return $query
            ->where('p2p_ads.user_id', '!=', $actorUserId)
            ->whereNotExists(function ($subquery) use ($actorUserId): void {
                $subquery->selectRaw('1')
                    ->from('p2p_blocked_counterparties as p2p_blocks')
                    ->where('p2p_blocks.status', 'ACTIVE')
                    ->where(function ($pair) use ($actorUserId): void {
                        $pair->where(function ($direct) use ($actorUserId): void {
                            $direct->where('p2p_blocks.blocker_user_id', $actorUserId)
                                ->whereColumn('p2p_blocks.blocked_user_id', 'p2p_ads.user_id');
                        })->orWhere(function ($reverse) use ($actorUserId): void {
                            $reverse->whereColumn('p2p_blocks.blocker_user_id', 'p2p_ads.user_id')
                                ->where('p2p_blocks.blocked_user_id', $actorUserId);
                        });
                    });
            });
    }
}
