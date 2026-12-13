<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class MobileAppWaitlistEntry extends Model
{
    protected $table = 'mobile_app_waitlist';

    protected $fillable = [
        'full_name',
        'email',
        'email_normalized',
        'platform',
        'country',
        'phone',
        'consented_at',
        'consent_version',
        'status',
        'email_verification_token_hash',
        'unsubscribe_token_hash',
        'email_verified_at',
    ];

    protected $hidden = [
        'email_normalized',
        'email_verification_token_hash',
        'unsubscribe_token_hash',
    ];

    protected function casts(): array
    {
        return [
            'consented_at' => 'datetime',
            'email_verified_at' => 'datetime',
        ];
    }
}
