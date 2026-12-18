<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PublicStatusCheck extends Model
{
    protected $guarded = [];
    protected $casts = ['checked_at' => 'datetime'];
}

