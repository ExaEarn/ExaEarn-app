<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('security_disclosure_reports', function (Blueprint $table): void {
            $table->id();
            $table->uuid('report_uuid')->unique();
            $table->string('reference', 32)->unique();
            $table->text('contact_name')->nullable();
            $table->text('contact_email');
            $table->text('affected_component');
            $table->string('severity', 16);
            $table->longText('description');
            $table->string('status', 24)->default('RECEIVED');
            $table->char('reporter_ip_hash', 64)->nullable();
            $table->timestamps();
            $table->index(['status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('security_disclosure_reports');
    }
};

