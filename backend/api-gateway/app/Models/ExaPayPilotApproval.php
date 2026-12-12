<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class ExaPayPilotApproval extends Model
{
    protected $table = 'exapay_pilot_approvals';
    protected $guarded = [];
    protected $casts = [
        'approved_device_models' => 'array',
        'eligible_customer_cohorts' => 'array',
        'approved_merchants' => 'array',
        'maximum_exposure_minor' => 'integer',
        'transaction_limit_minor' => 'integer',
        'pilot_duration_days' => 'integer',
        'evidence_references' => 'array',
        'approved_at' => 'datetime',
        'expires_at' => 'datetime',
    ];
}
