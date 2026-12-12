<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class TradingGuidelineRecord extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'payload' => 'array',
            'applicable_modes' => 'array',
            'merchant_categories' => 'array',
            'jurisdictions' => 'array',
            'effective_at' => 'datetime',
            'authorized_at' => 'datetime',
            'acknowledgment_required' => 'boolean',
        ];
    }
}
