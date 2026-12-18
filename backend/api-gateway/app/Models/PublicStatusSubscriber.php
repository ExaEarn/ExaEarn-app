<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class PublicStatusSubscriber extends Model
{
    protected $guarded = [];
    protected $hidden = ['email', 'email_hash', 'verification_token_hash', 'verification_expires_at', 'unsubscribe_token_hash', 'unsubscribe_token_encrypted'];
    protected $casts = ['consented_at' => 'datetime', 'verified_at' => 'datetime', 'unsubscribed_at' => 'datetime'];
}

