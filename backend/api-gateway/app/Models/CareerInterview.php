<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class CareerInterview extends Model
{
    protected $fillable = ['application_id','starts_at','duration_minutes','format','location_encrypted','interviewer_admin_ids','candidate_message_encrypted','status','created_by'];
    protected $hidden = ['location_encrypted','candidate_message_encrypted'];
    protected $casts = ['starts_at'=>'datetime','interviewer_admin_ids'=>'array'];
}
