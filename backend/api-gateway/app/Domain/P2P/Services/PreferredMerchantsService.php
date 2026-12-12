<?php

declare(strict_types=1);

namespace App\Domain\P2P\Services;

use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class PreferredMerchantsService
{
    public function __construct(private readonly CounterpartyRestrictionService $restrictions) {}

    public function list(User $user, array $filters = []): LengthAwarePaginator
    {
        $search = trim((string) ($filters['search'] ?? ''));
        $query = DB::table('p2p_preferred_merchants as preferred')
            ->join('users as merchant', 'merchant.id', '=', 'preferred.merchant_user_id')
            ->where('preferred.user_id', $user->id)
            ->where('preferred.status', 'ACTIVE')
            ->select(['preferred.id', 'preferred.merchant_user_id', 'preferred.created_at', 'merchant.name']);
        if ($search !== '') {
            $query->where('merchant.name', 'like', '%'.$search.'%');
        }

        $rows = $query->orderByDesc('preferred.created_at')->paginate(
            (int) ($filters['per_page'] ?? 20),
            ['*'],
            'page',
            (int) ($filters['page'] ?? 1)
        );

        return $rows->through(fn (object $row): array => [
            'id' => (int) $row->id,
            'merchant_user_id' => (int) $row->merchant_user_id,
            'display_name' => (string) $row->name,
            'avatar_url' => null,
            'created_at' => (string) $row->created_at,
            'status' => 'ACTIVE',
        ]);
    }

    public function add(User $user, int $merchantUserId): array
    {
        if ($user->id === $merchantUserId) {
            throw new RuntimeException('PREFERRED_MERCHANT_SELF_NOT_ALLOWED');
        }
        if ($this->restrictions->isRestricted((int) $user->id, $merchantUserId)) {
            throw new RuntimeException('COUNTERPARTY_RESTRICTED');
        }
        if (!User::query()->whereKey($merchantUserId)->exists()) {
            throw new RuntimeException('MERCHANT_NOT_FOUND');
        }

        $now = now();
        DB::table('p2p_preferred_merchants')->insertOrIgnore([
            'user_id' => $user->id,
            'merchant_user_id' => $merchantUserId,
            'status' => 'ACTIVE',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $row = DB::table('p2p_preferred_merchants')
            ->where('user_id', $user->id)
            ->where('merchant_user_id', $merchantUserId)
            ->first();
        if (!$row) {
            throw new RuntimeException('SERVICE_UNAVAILABLE');
        }

        DB::table('p2p_preferred_merchants')
            ->where('id', $row->id)
            ->where('status', 'REMOVED')
            ->update(['status' => 'ACTIVE', 'updated_at' => $now]);

        return [
            'id' => (int) $row->id,
            'merchant_user_id' => $merchantUserId,
            'status' => 'ACTIVE',
        ];
    }

    public function remove(User $user, int $merchantUserId): array
    {
        $updated = DB::table('p2p_preferred_merchants')
            ->where('user_id', $user->id)
            ->where('merchant_user_id', $merchantUserId)
            ->where('status', 'ACTIVE')
            ->update(['status' => 'REMOVED', 'updated_at' => now()]);
        if ($updated === 0) {
            throw new RuntimeException('PREFERRED_MERCHANT_NOT_FOUND');
        }

        return ['merchant_user_id' => $merchantUserId, 'status' => 'REMOVED'];
    }
}
