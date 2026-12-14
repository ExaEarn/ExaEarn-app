<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class BlockTradeRfq extends Model
{
    protected $fillable = [
        'rfq_uuid',
        'customer_user_id',
        'target_ad_id',
        'direction',
        'asset',
        'fiat_currency',
        'amount_type',
        'requested_amount',
        'seller_payment_method_id',
        'payment_method',
        'settlement_preference',
        'status',
        'accepted_quote_uuid',
        'risk_assessment_reference',
        'expires_at',
        'accepted_at',
        'cancelled_at',
        'metadata',
    ];

    protected $casts = [
        'requested_amount' => 'decimal:18',
        'expires_at' => 'datetime',
        'accepted_at' => 'datetime',
        'cancelled_at' => 'datetime',
        'metadata' => 'array',
    ];

    public function customer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'customer_user_id');
    }

    public function sellerPaymentMethod(): BelongsTo
    {
        return $this->belongsTo(P2PPaymentMethod::class, 'seller_payment_method_id');
    }

    public function quotes(): HasMany
    {
        return $this->hasMany(BlockTradeQuote::class, 'rfq_id');
    }
}
