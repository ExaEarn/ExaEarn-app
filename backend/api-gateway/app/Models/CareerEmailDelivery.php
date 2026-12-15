<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class CareerEmailDelivery extends Model { protected $fillable=['application_id','event_key','dedupe_key','status','safe_error','sent_at']; protected $casts=['sent_at'=>'datetime']; }
