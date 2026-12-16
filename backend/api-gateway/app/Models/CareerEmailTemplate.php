<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class CareerEmailTemplate extends Model
{
    protected $fillable = ['event_key','subject','body','is_active','updated_by'];
    protected $casts = ['is_active'=>'boolean'];
}
