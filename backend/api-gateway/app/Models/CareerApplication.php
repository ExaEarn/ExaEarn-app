<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
class CareerApplication extends Model
{
    protected $fillable = ['application_uuid','reference','withdrawal_token_hash','withdrawal_token_encrypted','job_id','full_name_encrypted','name_hash','email_hash','email_encrypted','phone_encrypted','cover_letter_encrypted','experience_encrypted','linkedin_encrypted','github_encrypted','portfolio_encrypted','screening_answers_encrypted','privacy_consent','privacy_version','consented_at','status','status_changed_at','assigned_to','withdrawn_at','deleted_at'];
    protected $hidden = ['withdrawal_token_hash','withdrawal_token_encrypted','full_name_encrypted','email_hash','email_encrypted','phone_encrypted','cover_letter_encrypted','experience_encrypted','linkedin_encrypted','github_encrypted','portfolio_encrypted','screening_answers_encrypted'];
    protected $casts = ['screening_answers_encrypted'=>'array','privacy_consent'=>'boolean','consented_at'=>'datetime','status_changed_at'=>'datetime','withdrawn_at'=>'datetime','deleted_at'=>'datetime'];
    public function job(): BelongsTo { return $this->belongsTo(CareerJob::class, 'job_id'); }
    public function documents(): HasMany { return $this->hasMany(CareerDocument::class, 'application_id'); }
    public function interviews(): HasMany { return $this->hasMany(CareerInterview::class, 'application_id'); }
    public function notes(): HasMany { return $this->hasMany(CareerInternalNote::class, 'application_id'); }
    public function evaluations(): HasMany { return $this->hasMany(CareerEvaluation::class, 'application_id'); }
}
