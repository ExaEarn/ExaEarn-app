<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PaymentMethodRegistry extends Model
{
    protected $table = 'payment_method_registry';

    protected $fillable = [
        'method_type',
        'provider_name',
        'display_name',
        'logo_url',
        'countries',
        'currencies',
        'supported_modes',
        'capabilities',
        'requirements',
        'limits',
        'fees',
        'status',
        'provider_approval_status',
        'provider_approval_reference',
        'created_by_admin_id',
        'last_modified_by_admin_id',
        'approved_by_admin_id',
        'reviewed_by_admin_id',
        'approved_at',
        'activated_by_admin_id',
    ];

    protected $casts = [
        'countries' => 'array',
        'currencies' => 'array',
        'supported_modes' => 'array',
        'capabilities' => 'array',
        'requirements' => 'array',
        'limits' => 'array',
        'fees' => 'array',
        'approved_at' => 'datetime',
    ];
}
