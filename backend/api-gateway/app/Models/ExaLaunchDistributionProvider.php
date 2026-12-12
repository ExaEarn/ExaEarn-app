<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ExaLaunchDistributionProvider extends Model
{
    protected $table = 'exalaunch_distribution_providers';
    protected $guarded = [];
    protected $casts = [
        'capabilities' => 'array',
        'metadata' => 'array',
        'credentials_required' => 'boolean',
        'last_checked_at' => 'datetime',
    ];

    public function records(): HasMany
    {
        return $this->hasMany(ExaLaunchDistributionRecord::class, 'provider_id');
    }
}
