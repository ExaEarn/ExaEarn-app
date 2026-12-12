<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ExaLaunchToken extends Model
{
    protected $table = 'exalaunch_tokens';
    protected $guarded = [];
    protected $casts = [
        'total_supply' => 'decimal:18',
        'authorities' => 'array',
        'metadata' => 'array',
    ];

    public function project(): BelongsTo
    {
        return $this->belongsTo(ExaLaunchProject::class, 'project_id');
    }

    public function allocations(): HasMany
    {
        return $this->hasMany(ExaLaunchAllocation::class, 'token_id');
    }
}
