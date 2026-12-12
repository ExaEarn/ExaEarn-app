<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class BillPaymentProvider extends Model
{
    protected $fillable = [
        'provider_code',
        'display_name',
        'country_code',
        'currency',
        'status',
        'categories',
        'capabilities',
        'credential_reference',
        'execution_enabled',
        'created_by_admin_id',
        'last_health_checked_at',
        'metadata',
    ];

    protected $casts = [
        'categories' => 'array',
        'capabilities' => 'array',
        'execution_enabled' => 'boolean',
        'last_health_checked_at' => 'datetime',
        'metadata' => 'array',
    ];

    public function transactions(): HasMany
    {
        return $this->hasMany(BillPaymentTransaction::class);
    }
}
