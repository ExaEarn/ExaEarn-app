<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class P2PExpressLiquidityReservation extends Model
{
    protected $table = 'p2p_express_liquidity_reservations';

    protected $fillable = [
        'reservation_uuid',
        'quote_id',
        'ad_id',
        'merchant_user_id',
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
        'expires_at' => 'datetime',
        'converted_at' => 'datetime',
        'released_at' => 'datetime',
        'metadata' => 'array',
    ];
}
