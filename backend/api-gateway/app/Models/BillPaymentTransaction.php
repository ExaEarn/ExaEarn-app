<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class BillPaymentTransaction extends Model
{
    protected $fillable = [
        'transaction_uuid',
        'user_id',
        'bill_payment_provider_id',
        'idempotency_key',
        'category_code',
        'provider_code',
        'country_code',
        'currency',
        'funding_asset',
        'amount',
        'provider_fee',
        'user_fee',
        'total_amount',
        'recipient_details',
        'recipient_fingerprint',
        'status',
        'authorization_status',
        'provider_reference',
        'provider_transaction_id',
        'ledger_reference',
        'quote_expires_at',
        'authorized_at',
        'submitted_at',
        'completed_at',
        'reversed_at',
        'failure_code',
        'failure_message',
        'metadata',
    ];

    protected $hidden = [
        'id',
        'user_id',
        'bill_payment_provider_id',
        'idempotency_key',
        'recipient_details',
        'recipient_fingerprint',
        'metadata',
    ];

    protected $casts = [
        'amount' => 'decimal:18',
        'provider_fee' => 'decimal:18',
        'user_fee' => 'decimal:18',
        'total_amount' => 'decimal:18',
        'recipient_details' => 'encrypted:array',
        'quote_expires_at' => 'datetime',
        'authorized_at' => 'datetime',
        'submitted_at' => 'datetime',
        'completed_at' => 'datetime',
        'reversed_at' => 'datetime',
        'metadata' => 'array',
    ];

    public function provider(): BelongsTo
    {
        return $this->belongsTo(BillPaymentProvider::class, 'bill_payment_provider_id');
    }

    public function reconciliationItems(): HasMany
    {
        return $this->hasMany(BillPaymentReconciliationItem::class);
    }
}
