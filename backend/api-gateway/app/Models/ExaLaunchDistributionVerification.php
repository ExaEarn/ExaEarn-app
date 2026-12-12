<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ExaLaunchDistributionVerification extends Model
{
    protected $table = 'exalaunch_distribution_verifications';
    protected $guarded = [];
    protected $casts = ['evidence' => 'array'];

    public function record(): BelongsTo
    {
        return $this->belongsTo(ExaLaunchDistributionRecord::class, 'record_id');
    }

    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by');
    }
}
