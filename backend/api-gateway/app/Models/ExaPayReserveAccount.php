<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class ExaPayReserveAccount extends Model
{
    protected $table = 'exapay_reserve_accounts';
    protected $guarded = [];
    protected $casts = [
        'backing_minor' => 'integer',
        'liability_minor' => 'integer',
        'metadata' => 'array',
    ];
}
