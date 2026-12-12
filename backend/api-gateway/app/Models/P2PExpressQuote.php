<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class P2PExpressQuote extends Model
{
    protected $table = 'p2p_express_quotes';

    protected $fillable = [
        'quote_uuid',
        'user_id',
        'ad_id',
        'merchant_user_id',
        'matching_decision_id',
        'reservation_id',
        'accepted_trade_id',
        'direction',
        'asset',
        'fiat_currency',
        'amount_type',
        'requested_amount',
        'crypto_amount',
        'fiat_amount',
        'price',
        'effective_rate',
        'fee_asset',
        'fee_amount',
        'net_amount',
        'total_payable_fiat',
        'payment_method',
        'seller_payment_method_id',
        'pricing_version',
        'status',
        'expires_at',
        'accepted_at',
        'cancelled_at',
        'metadata',
    ];

    protected $casts = [
        'metadata' => 'array',
        'expires_at' => 'datetime',
        'accepted_at' => 'datetime',
        'cancelled_at' => 'datetime',
    ];
}
