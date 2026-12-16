<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class LegalDocumentVersion extends Model
{
    protected $fillable = [
        'document_id', 'version', 'region_code', 'content', 'status', 'required_for_registration',
        'requires_login_acceptance', 'material_change', 'effective_at', 'published_at',
        'created_by_admin_id', 'legal_reviewer_admin_id', 'legal_reviewer_name',
        'legal_reviewer_qualification', 'legal_review_reference', 'legal_reviewed_at',
        'approved_by_admin_id', 'approved_at', 'review_notes',
    ];

    protected function casts(): array
    {
        return [
            'content' => 'array', 'required_for_registration' => 'boolean',
            'requires_login_acceptance' => 'boolean', 'material_change' => 'boolean',
            'effective_at' => 'datetime', 'published_at' => 'datetime',
            'legal_reviewed_at' => 'datetime', 'approved_at' => 'datetime',
        ];
    }

    public function document(): BelongsTo { return $this->belongsTo(LegalDocument::class, 'document_id'); }
}
