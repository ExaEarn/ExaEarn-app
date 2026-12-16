<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class CareerInternalNote extends Model
{
    protected $fillable = ['application_id','admin_id','body_encrypted'];
    protected $hidden = ['body_encrypted'];
}
