<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ExaLaunchLaunch extends Model
{
    protected $table = 'exalaunch_launches';
    protected $guarded = [];
    protected $casts = ['configuration' => 'array', 'provider_response' => 'array'];

    public function project(): BelongsTo
    {
        return $this->belongsTo(ExaLaunchProject::class, 'project_id');
    }

    public function token(): BelongsTo
    {
        return $this->belongsTo(ExaLaunchToken::class, 'token_id');
    }
}
