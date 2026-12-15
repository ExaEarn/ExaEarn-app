<?php
declare(strict_types=1);
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
return new class extends Migration {
    public function up(): void
    {
        $now = now();
        DB::table('career_email_templates')->updateOrInsert(['event_key'=>'talent_confirmation'], [
            'subject'=>'Welcome to the ExaEarn talent network',
            'body'=>"Hello {{name}},\n\nWe have recorded your interest in opportunities at ExaEarn. Your profile reference is {{reference}}. You may withdraw recruitment communication consent at any time using this secure link: {{withdrawal_link}}\n\nExaEarn Talent Team",
            'is_active'=>true, 'created_at'=>$now, 'updated_at'=>$now,
        ]);
    }
    public function down(): void { DB::table('career_email_templates')->where('event_key','talent_confirmation')->delete(); }
};
