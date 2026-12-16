<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class CareerEvaluation extends Model
{
    protected $fillable = ['application_id','admin_id','stage','rating','feedback_encrypted'];
    protected $hidden = ['feedback_encrypted'];
}
