<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BillPaymentReconciliationItem extends Model
{
    protected $fillable = [
        'bill_payment_reconciliation_run_id',
        'bill_payment_transaction_id',
        'severity',
        'code',
        'status',
        'message',
        'metadata',
        'resolved_at',
    ];

    protected $casts = [
        'metadata' => 'array',
        'resolved_at' => 'datetime',
    ];

    public function run(): BelongsTo
    {
        return $this->belongsTo(BillPaymentReconciliationRun::class, 'bill_payment_reconciliation_run_id');
    }

    public function transaction(): BelongsTo
    {
        return $this->belongsTo(BillPaymentTransaction::class, 'bill_payment_transaction_id');
    }
}
