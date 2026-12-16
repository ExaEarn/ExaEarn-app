<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
class CareerJob extends Model
{
    protected $fillable = ['job_uuid','department_id','slug','title','location','work_type','employment_type','summary','description','requirements','screening_questions','status','published_at','closes_at','created_by','updated_by'];
    protected $casts = ['requirements'=>'array','screening_questions'=>'array','published_at'=>'datetime','closes_at'=>'datetime'];
    public function department(): BelongsTo { return $this->belongsTo(CareerDepartment::class, 'department_id'); }
    public function applications(): HasMany { return $this->hasMany(CareerApplication::class, 'job_id'); }
}
