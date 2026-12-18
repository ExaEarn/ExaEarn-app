<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PublicStatusMaintenance extends Model
{
    protected $table = 'public_status_maintenance';
    protected $guarded = [];
    protected $casts = ['components' => 'array', 'starts_at' => 'datetime', 'ends_at' => 'datetime', 'published_at' => 'datetime', 'cancelled_at' => 'datetime'];

    public function getRouteKeyName(): string { return 'maintenance_uuid'; }
}

