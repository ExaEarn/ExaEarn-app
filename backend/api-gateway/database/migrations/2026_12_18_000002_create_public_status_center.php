<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('public_status_checks', function (Blueprint $table): void {
            $table->id();
            $table->string('component_key', 80)->index();
            $table->string('status', 32)->index();
            $table->unsignedInteger('response_time_ms')->nullable();
            $table->string('source', 80);
            $table->timestamp('checked_at')->index();
            $table->timestamps();
            $table->index(['component_key', 'checked_at']);
            $table->unique(['component_key', 'source', 'checked_at']);
        });

        Schema::create('public_status_incidents', function (Blueprint $table): void {
            $table->id();
            $table->uuid('incident_uuid')->unique();
            $table->string('slug', 180)->unique();
            $table->string('title', 180);
            $table->text('summary');
            $table->string('severity', 24)->index();
            $table->string('status', 32)->index();
            $table->json('components');
            $table->timestamp('started_at')->index();
            $table->timestamp('resolved_at')->nullable();
            $table->timestamp('published_at')->nullable()->index();
            $table->foreignId('created_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->foreignId('updated_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('public_status_incident_updates', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('incident_id')->constrained('public_status_incidents')->cascadeOnDelete();
            $table->string('status', 32);
            $table->text('message');
            $table->timestamp('created_at')->useCurrent();
            $table->index(['incident_id', 'created_at']);
        });

        Schema::create('public_status_maintenance', function (Blueprint $table): void {
            $table->id();
            $table->uuid('maintenance_uuid')->unique();
            $table->string('title', 180);
            $table->text('summary');
            $table->json('components');
            $table->timestamp('starts_at')->index();
            $table->timestamp('ends_at')->index();
            $table->timestamp('published_at')->nullable()->index();
            $table->timestamp('cancelled_at')->nullable()->index();
            $table->foreignId('created_by_admin_id')->nullable()->constrained('admins')->nullOnDelete();
            $table->timestamps();
        });

        Schema::create('public_status_subscribers', function (Blueprint $table): void {
            $table->id();
            $table->text('email');
            $table->char('email_hash', 64)->unique();
            $table->char('verification_token_hash', 64)->nullable()->index();
            $table->timestamp('verification_expires_at')->nullable();
            $table->char('unsubscribe_token_hash', 64)->index();
            $table->text('unsubscribe_token_encrypted');
            $table->timestamp('consented_at');
            $table->timestamp('verified_at')->nullable()->index();
            $table->timestamp('unsubscribed_at')->nullable();
            $table->timestamps();
        });

        Schema::create('public_status_alert_deliveries', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('subscriber_id')->constrained('public_status_subscribers')->cascadeOnDelete();
            $table->string('event_key', 220);
            $table->string('status', 24)->default('QUEUED');
            $table->timestamp('queued_at')->nullable();
            $table->timestamps();
            $table->unique(['subscriber_id', 'event_key']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('public_status_alert_deliveries');
        Schema::dropIfExists('public_status_subscribers');
        Schema::dropIfExists('public_status_maintenance');
        Schema::dropIfExists('public_status_incident_updates');
        Schema::dropIfExists('public_status_incidents');
        Schema::dropIfExists('public_status_checks');
    }
};

