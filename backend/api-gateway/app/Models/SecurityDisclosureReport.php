<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SecurityDisclosureReport extends Model
{
    protected $guarded = [];

    protected $casts = [
        'contact_name' => 'encrypted',
        'contact_email' => 'encrypted',
        'affected_component' => 'encrypted',
        'description' => 'encrypted',
    ];
}

