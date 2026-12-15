<?php
declare(strict_types=1);
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
return new class extends Migration {
    public function up(): void
    {
        DB::table('career_email_templates')->where('event_key','interview')->update([
            'body'=>"Hello {{name}},\n\nWe would like to meet with you about {{job}}.\n\nTime: {{interview_time}}\nDuration: {{interview_duration}} minutes\nFormat: {{interview_format}}\n\nYour application reference is {{reference}}. The ExaEarn Talent Team will follow up if any details change.",
            'updated_at'=>now(),
        ]);
    }
    public function down(): void
    {
        DB::table('career_email_templates')->where('event_key','interview')->update([
            'body'=>"Hello {{name}},\n\nWe have an update regarding {{job}}. Your application reference is {{reference}}. Please contact ExaEarn Support if you need assistance.\n\nExaEarn Talent Team",
            'updated_at'=>now(),
        ]);
    }
};
