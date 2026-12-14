<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BlockTradeReservation extends Model
{
    protected $fillable = [
        'reservation_uuid',
        'quote_id',
        'ad_id',
        'provider_user_id',
        'customer_user_id',
        'financial_reservation_id',
        'crypto_amount',
        'asset',
        'status',
        'expires_at',
        'converted_at',
        'released_at',
        'metadata',
    ];

    protected $casts = [
        'crypto_amount' => 'decimal:18',
        'expires_at' => 'datetime',
        'converted_at' => 'datetime',
        'released_at' => 'datetime',
        'metadata' => 'array',
    ];

    public function quote(): BelongsTo
    {
        return $this->belongsTo(BlockTradeQuote::class, 'quote_id');
    }
}
