<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class ExaPayOperationalOutbox extends Model
{
    protected $table = 'exapay_operational_outbox';

    protected $guarded = [];

    protected $casts = [
        'payload' => 'array',
        'attempt_count' => 'integer',
        'next_attempt_at' => 'datetime',
        'published_at' => 'datetime',
        'dead_lettered_at' => 'datetime',
    ];
}
