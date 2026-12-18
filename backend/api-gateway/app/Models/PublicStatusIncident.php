<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class PublicStatusIncident extends Model
{
    protected $guarded = [];
    protected $casts = ['components' => 'array', 'started_at' => 'datetime', 'resolved_at' => 'datetime', 'published_at' => 'datetime'];

    public function updates(): HasMany { return $this->hasMany(PublicStatusIncidentUpdate::class, 'incident_id')->orderBy('created_at'); }
}

