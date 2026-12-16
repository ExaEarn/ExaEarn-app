<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class PartnerCompany extends Model { protected $guarded=[]; public function applications(){return $this->hasMany(PartnerApplication::class,'company_id');} }
