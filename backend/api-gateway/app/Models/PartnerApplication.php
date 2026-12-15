<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class PartnerApplication extends Model
{
    protected $guarded=[];
    protected $casts=['privacy_consent'=>'boolean','metadata_encrypted'=>'array','consented_at'=>'datetime','status_changed_at'=>'datetime','retention_until'=>'datetime','withdrawn_at'=>'datetime','deleted_at'=>'datetime'];
    public function company(){return $this->belongsTo(PartnerCompany::class,'company_id');}
    public function documents(){return $this->hasMany(PartnerDocument::class,'application_id');}
}
