<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('support_article_feedback', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('article_id')->constrained('kb_articles')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->char('actor_hash', 64);
            $table->boolean('helpful');
            $table->string('comment', 1000)->nullable();
            $table->timestamps();
            $table->unique(['article_id', 'actor_hash']);
            $table->index(['article_id', 'helpful']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('support_article_feedback');
    }
};
