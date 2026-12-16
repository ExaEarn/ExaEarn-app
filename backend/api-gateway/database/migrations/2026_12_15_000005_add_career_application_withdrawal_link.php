<?php
declare(strict_types=1);
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
return new class extends Migration {
    public function up(): void
    {
        DB::table('career_email_templates')->where('event_key','application_confirmation')->update([
            'body'=>"Hello {{name}},\n\nWe received your application for {{job}}. Your reference is {{reference}}.\n\nIf you need to withdraw your application, use this secure link: {{withdrawal_link}}\n\nExaEarn Talent Team",
            'updated_at'=>now(),
        ]);
    }
    public function down(): void
    {
        DB::table('career_email_templates')->where('event_key','application_confirmation')->update([
            'body'=>"Hello {{name}},\n\nWe have an update regarding {{job}}. Your application reference is {{reference}}. Please contact ExaEarn Support if you need assistance.\n\nExaEarn Talent Team",
            'updated_at'=>now(),
        ]);
    }
};
