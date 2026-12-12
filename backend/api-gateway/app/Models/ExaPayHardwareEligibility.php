<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class ExaPayHardwareEligibility extends Model
{
    protected $table = 'exapay_hardware_eligibility';
    protected $guarded = [];
    protected $casts = [
        'evidence' => 'array',
        'evidence_expires_at' => 'datetime',
    ];
}
