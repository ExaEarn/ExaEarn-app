<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class PartnerShowcase extends Model { protected $guarded=[]; protected $casts=['branding_permission'=>'boolean','publication_approved'=>'boolean','is_visible'=>'boolean','published_at'=>'datetime']; public function company(){return $this->belongsTo(PartnerCompany::class,'company_id');} }
