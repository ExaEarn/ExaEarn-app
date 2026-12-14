<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

final class ExaPayRegulatedIssuer extends Model
{
    protected $table = 'exapay_regulated_issuers';
    protected $guarded = [];
    protected $casts = [
        'approved_assets' => 'array',
        'issuance_permissions' => 'array',
        'metadata' => 'array',
        'authorization_expires_at' => 'datetime',
    ];
}
