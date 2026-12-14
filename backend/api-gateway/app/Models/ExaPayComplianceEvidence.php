<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class ExaPayComplianceEvidence extends Model
{
    protected $table = 'exapay_compliance_evidence';
    protected $guarded = [];
    protected $casts = [
        'metadata' => 'array',
        'verified_at' => 'datetime',
        'expires_at' => 'datetime',
    ];
}
