<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PublicStatusAlertDelivery extends Model
{
    protected $guarded = [];
    protected $casts = ['queued_at' => 'datetime'];
}

