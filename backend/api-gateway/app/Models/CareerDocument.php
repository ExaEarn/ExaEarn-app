<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class CareerDocument extends Model
{
    protected $fillable = ['document_uuid','application_id','talent_profile_id','original_name','storage_disk','storage_path','mime_type','size_bytes','checksum_sha256','scan_status','scan_reference','scanned_at','delete_after'];
    protected $hidden = ['storage_disk','storage_path','checksum_sha256'];
    protected $casts = ['scanned_at'=>'datetime','delete_after'=>'datetime'];
}
