<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BillPaymentBeneficiary extends Model
{
    protected $fillable = [
        'beneficiary_uuid',
        'user_id',
        'category_code',
        'provider_code',
        'label',
        'recipient_details',
        'recipient_fingerprint',
        'country_code',
        'currency',
        'active',
    ];

    protected $hidden = [
        'id',
        'user_id',
        'recipient_details',
        'recipient_fingerprint',
    ];

    protected $casts = [
        'recipient_details' => 'encrypted:array',
        'active' => 'boolean',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
