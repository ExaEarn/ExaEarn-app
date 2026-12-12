<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class ExaLaunchProject extends Model
{
    protected $table = 'exalaunch_projects';
    protected $guarded = [];
    protected $casts = ['project_metadata' => 'array', 'risk_flags' => 'array'];

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_user_id');
    }

    public function token(): HasOne
    {
        return $this->hasOne(ExaLaunchToken::class, 'project_id');
    }

    public function launches(): HasMany
    {
        return $this->hasMany(ExaLaunchLaunch::class, 'project_id');
    }

    public function auditEvents(): HasMany
    {
        return $this->hasMany(ExaLaunchAuditEvent::class, 'project_id');
    }
}
