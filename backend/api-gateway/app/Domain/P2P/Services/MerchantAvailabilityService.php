<?php

declare(strict_types=1);

namespace App\Domain\P2P\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class MerchantAvailabilityService
{
    public function get(User $merchant): array|object
    {
        $this->assertApprovedMerchant((int) $merchant->id);
        $row = DB::table('p2p_merchant_availability_settings')
            ->where('merchant_user_id', $merchant->id)
            ->first();

        return $row ?: [
            'merchant_user_id' => $merchant->id,
            'availability' => 'OFFLINE',
            'accept_p2p_orders' => false,
            'accept_express_orders' => false,
            'accept_block_trade_orders' => false,
            'accept_rfq_requests' => false,
            'maximum_concurrent_orders' => null,
            'time_zone' => 'Africa/Lagos',
            'paused_until' => null,
        ];
    }

    public function update(User $merchant, array $settings): array|object
    {
        $this->assertApprovedMerchant((int) $merchant->id);
        $now = now();
        DB::table('p2p_merchant_availability_settings')->updateOrInsert(
            ['merchant_user_id' => $merchant->id],
            array_merge($settings, ['updated_at' => $now, 'created_at' => $now])
        );

        return DB::table('p2p_merchant_availability_settings')
            ->where('merchant_user_id', $merchant->id)
            ->firstOrFail();
    }

    public function updateOrderCapacity(User $merchant, int $maximum): array
    {
        $this->assertApprovedMerchant((int) $merchant->id);
        $approvedLimit = (int) DB::table('p2p_merchant_profiles')
            ->where('user_id', $merchant->id)
            ->whereIn('state', ['approved', 'active'])
            ->value('approved_order_capacity');
        if ($approvedLimit > 0 && $maximum > $approvedLimit) {
            throw new RuntimeException('MERCHANT_CAPACITY_EXCEEDED');
        }

        $now = now();
        DB::table('p2p_merchant_availability_settings')->updateOrInsert(
            ['merchant_user_id' => $merchant->id],
            ['maximum_concurrent_orders' => $maximum, 'updated_at' => $now, 'created_at' => $now]
        );

        return ['maximum_concurrent_orders' => $maximum];
    }

    private function assertApprovedMerchant(int $merchantUserId): void
    {
        $approved = DB::table('p2p_merchant_profiles')
            ->where('user_id', $merchantUserId)
            ->whereIn('state', ['approved', 'active'])
            ->whereNull('restricted_at')
            ->exists();
        if (! $approved) {
            throw new RuntimeException('MERCHANT_PERMISSION_REQUIRED');
        }
    }
}
