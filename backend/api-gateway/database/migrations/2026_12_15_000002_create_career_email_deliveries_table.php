<?php
declare(strict_types=1);
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
return new class extends Migration { public function up(): void { Schema::create('career_email_deliveries',function(Blueprint $table):void{$table->id();$table->foreignId('application_id')->nullable()->constrained('career_applications')->nullOnDelete();$table->string('event_key',60);$table->string('dedupe_key',160)->unique();$table->string('status',20)->default('queued');$table->text('safe_error')->nullable();$table->timestamp('sent_at')->nullable();$table->timestamps();});} public function down():void{Schema::dropIfExists('career_email_deliveries');} };
