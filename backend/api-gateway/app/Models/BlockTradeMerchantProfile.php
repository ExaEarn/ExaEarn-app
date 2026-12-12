<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BlockTradeMerchantProfile extends Model
{
    protected $fillable = [
        'user_id',
        'classification',
        'status',
        'kyb_status',
        'risk_status',
        'is_enabled',
        'supported_assets',
        'supported_fiat_currencies',
        'supported_payment_methods',
        'supported_regions',
        'min_order_amount',
        'max_order_amount',
        'max_concurrent_orders',
        'approved_by',
        'kyb_verified_at',
        'approved_at',
        'reassessed_at',
        'metadata',
    ];

    protected $casts = [
        'is_enabled' => 'boolean',
        'supported_assets' => 'array',
        'supported_fiat_currencies' => 'array',
        'supported_payment_methods' => 'array',
        'supported_regions' => 'array',
        'min_order_amount' => 'decimal:18',
        'max_order_amount' => 'decimal:18',
        'kyb_verified_at' => 'datetime',
        'approved_at' => 'datetime',
        'reassessed_at' => 'datetime',
        'metadata' => 'array',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }
}
