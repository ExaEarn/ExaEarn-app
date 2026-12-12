<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class BillPaymentReconciliationRun extends Model
{
    protected $fillable = [
        'run_uuid',
        'status',
        'initiated_by_type',
        'initiated_by_id',
        'transactions_checked',
        'discrepancies_found',
        'summary',
        'started_at',
        'finished_at',
    ];

    protected $casts = [
        'summary' => 'array',
        'started_at' => 'datetime',
        'finished_at' => 'datetime',
    ];

    public function items(): HasMany
    {
        return $this->hasMany(BillPaymentReconciliationItem::class);
    }
}
