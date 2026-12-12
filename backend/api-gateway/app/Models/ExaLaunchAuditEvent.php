<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ExaLaunchAuditEvent extends Model
{
    protected $table = 'exalaunch_audit_events';
    protected $guarded = [];
    protected $casts = ['metadata' => 'array'];

    public function project(): BelongsTo
    {
        return $this->belongsTo(ExaLaunchProject::class, 'project_id');
    }

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_user_id');
    }
}
