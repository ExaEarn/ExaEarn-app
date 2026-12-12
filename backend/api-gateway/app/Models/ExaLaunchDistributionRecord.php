<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ExaLaunchDistributionRecord extends Model
{
    protected $table = 'exalaunch_distribution_records';
    protected $guarded = [];
    protected $casts = [
        'last_verified_at' => 'datetime',
        'verification_evidence' => 'array',
        'metadata' => 'array',
        'provider_payload' => 'array',
        'last_checked_at' => 'datetime',
        'pair_created_at' => 'datetime',
    ];

    public function project(): BelongsTo
    {
        return $this->belongsTo(ExaLaunchProject::class, 'project_id');
    }

    public function provider(): BelongsTo
    {
        return $this->belongsTo(ExaLaunchDistributionProvider::class, 'provider_id');
    }

    public function verifications(): HasMany
    {
        return $this->hasMany(ExaLaunchDistributionVerification::class, 'record_id');
    }
}
