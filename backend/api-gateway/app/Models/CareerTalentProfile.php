<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
class CareerTalentProfile extends Model
{
    protected $fillable = ['profile_uuid','reference','full_name_encrypted','email_hash','email_encrypted','department_encrypted','linkedin_encrypted','portfolio_encrypted','communication_consent','consent_version','consented_at','consent_withdrawn_at','consent_token_hash','consent_token_encrypted','status','delete_after'];
    protected $hidden = ['full_name_encrypted','email_hash','email_encrypted','department_encrypted','linkedin_encrypted','portfolio_encrypted','consent_token_hash','consent_token_encrypted'];
    protected $casts = ['communication_consent'=>'boolean','consented_at'=>'datetime','consent_withdrawn_at'=>'datetime','delete_after'=>'datetime'];
    public function documents(): HasMany { return $this->hasMany(CareerDocument::class, 'talent_profile_id'); }
}
