<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

final class ExaPayOfflineDispute extends Model
{
    protected $table = 'exapay_offline_disputes';

    protected $fillable = [
        'dispute_uuid', 'offline_merchant_id', 'reconciliation_claim_id', 'user_id',
        'transfer_uuid', 'dispute_type', 'severity', 'status', 'exposure_minor',
        'evidence', 'assigned_admin_id', 'created_by_admin_id', 'resolution_code', 'resolved_at',
    ];

    protected $casts = [
        'exposure_minor' => 'integer',
        'evidence' => 'array',
        'resolved_at' => 'datetime',
    ];

    public function merchant(): BelongsTo
    {
        return $this->belongsTo(ExaPayOfflineMerchant::class, 'offline_merchant_id');
    }

    public function claim(): BelongsTo
    {
        return $this->belongsTo(ExaPayOfflineReconciliationClaim::class, 'reconciliation_claim_id');
    }
}
