<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BlockTradeQuote extends Model
{
    protected $fillable = [
        'quote_uuid',
        'rfq_id',
        'provider_user_id',
        'ad_id',
        'quote_version',
        'asset',
        'fiat_currency',
        'crypto_amount',
        'fiat_amount',
        'price',
        'effective_rate',
        'fee_asset',
        'platform_fee',
        'net_crypto_amount',
        'total_payable_fiat',
        'payment_method',
        'seller_payment_method_id',
        'reservation_id',
        'pricing_version',
        'status',
        'expires_at',
        'accepted_at',
        'rejected_at',
        'accepted_trade_id',
        'fee_snapshot',
        'metadata',
    ];

    protected $casts = [
        'quote_version' => 'integer',
        'crypto_amount' => 'decimal:18',
        'fiat_amount' => 'decimal:18',
        'price' => 'decimal:18',
        'effective_rate' => 'decimal:18',
        'platform_fee' => 'decimal:18',
        'net_crypto_amount' => 'decimal:18',
        'total_payable_fiat' => 'decimal:18',
        'expires_at' => 'datetime',
        'accepted_at' => 'datetime',
        'rejected_at' => 'datetime',
        'fee_snapshot' => 'array',
        'metadata' => 'array',
    ];

    public function rfq(): BelongsTo
    {
        return $this->belongsTo(BlockTradeRfq::class, 'rfq_id');
    }

    public function provider(): BelongsTo
    {
        return $this->belongsTo(User::class, 'provider_user_id');
    }

    public function ad(): BelongsTo
    {
        return $this->belongsTo(P2PAd::class, 'ad_id');
    }

    public function sellerPaymentMethod(): BelongsTo
    {
        return $this->belongsTo(P2PPaymentMethod::class, 'seller_payment_method_id');
    }

    public function trade(): BelongsTo
    {
        return $this->belongsTo(P2PTrade::class, 'accepted_trade_id');
    }
}
