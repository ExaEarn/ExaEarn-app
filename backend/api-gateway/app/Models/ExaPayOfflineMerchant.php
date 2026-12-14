<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

final class ExaPayOfflineMerchant extends Model
{
    protected $table = 'exapay_offline_merchants';

    protected $fillable = [
        'offline_merchant_uuid', 'merchant_record_id', 'user_id', 'device_uuid', 'kyb_status',
        'acceptance_status', 'asset', 'max_transaction_minor', 'max_unredeemed_exposure_minor',
        'unredeemed_exposure_minor', 'reconciliation_deadline_hours', 'metadata',
        'accepted_at', 'suspended_at', 'suspension_reason',
    ];

    protected $casts = [
        'max_transaction_minor' => 'integer',
        'max_unredeemed_exposure_minor' => 'integer',
        'unredeemed_exposure_minor' => 'integer',
        'reconciliation_deadline_hours' => 'integer',
        'metadata' => 'array',
        'accepted_at' => 'datetime',
        'suspended_at' => 'datetime',
    ];

    public function merchant(): BelongsTo
    {
        return $this->belongsTo(Merchant::class, 'merchant_record_id');
    }

    public function disputes(): HasMany
    {
        return $this->hasMany(ExaPayOfflineDispute::class, 'offline_merchant_id');
    }
}
