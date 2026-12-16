<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class PartnerDocument extends Model { protected $guarded=[]; protected $casts=['scanned_at'=>'datetime','delete_after'=>'datetime']; }
