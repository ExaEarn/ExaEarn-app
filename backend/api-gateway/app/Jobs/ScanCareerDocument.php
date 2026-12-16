<?php
declare(strict_types=1);
namespace App\Jobs;
use App\Models\CareerDocument;
use App\Services\CareerDocumentService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
class ScanCareerDocument implements ShouldQueue { use Dispatchable,InteractsWithQueue,Queueable,SerializesModels; public int $tries=3; public function __construct(public readonly int $documentId){} public function backoff():array{return [30,120,600];} public function handle(CareerDocumentService $service):void{$document=CareerDocument::query()->find($this->documentId);if($document)$service->scan($document);} }
