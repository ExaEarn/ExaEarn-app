<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class P2PExpressMerchantSetting extends Model
{
    protected $table = 'p2p_express_merchant_settings';

    protected $fillable = [
        'user_id',
        'is_enabled',
        'supported_assets',
        'supported_fiat_currencies',
        'supported_payment_methods',
        'supported_regions',
        'min_order_amount',
        'max_order_amount',
        'max_concurrent_orders',
        'operating_hours',
        'metadata',
    ];

    protected $casts = [
        'is_enabled' => 'boolean',
        'supported_assets' => 'array',
        'supported_fiat_currencies' => 'array',
        'supported_payment_methods' => 'array',
        'supported_regions' => 'array',
        'operating_hours' => 'array',
        'metadata' => 'array',
    ];
}
