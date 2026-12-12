<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ExaLaunchAllocation extends Model
{
    protected $table = 'exalaunch_allocations';
    protected $guarded = [];
    protected $casts = ['percentage' => 'decimal:4', 'quantity' => 'decimal:18', 'vesting' => 'array'];

    public function token(): BelongsTo
    {
        return $this->belongsTo(ExaLaunchToken::class, 'token_id');
    }
}
