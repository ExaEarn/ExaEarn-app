<?php
declare(strict_types=1);
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
class CareerDepartment extends Model
{
    protected $fillable = ['name','slug','description','is_active','sort_order'];
    protected $casts = ['is_active'=>'boolean'];
    public function jobs(): HasMany { return $this->hasMany(CareerJob::class, 'department_id'); }
}
