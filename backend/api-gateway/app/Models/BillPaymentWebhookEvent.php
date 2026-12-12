<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BillPaymentWebhookEvent extends Model
{
    protected $fillable = [
        'event_uuid',
        'provider_code',
        'event_id',
        'event_type',
        'signature_status',
        'status',
        'payload_hash',
        'provider_reference',
        'normalized_payload',
        'processed_at',
    ];

    protected $hidden = ['id', 'normalized_payload'];

    protected $casts = [
        'normalized_payload' => 'array',
        'processed_at' => 'datetime',
    ];
}
