<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BillPaymentAuditLog extends Model
{
    protected $fillable = [
        'actor_type',
        'actor_id',
        'action',
        'entity_type',
        'entity_id',
        'before_state',
        'after_state',
        'request_id',
    ];

    protected $casts = [
        'before_state' => 'array',
        'after_state' => 'array',
    ];
}
