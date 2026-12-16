<?php
declare(strict_types=1);
namespace App\Jobs;
use App\Models\PartnerDocument;
use App\Services\PartnerDocumentService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
class ScanPartnerDocument implements ShouldQueue { use Dispatchable,InteractsWithQueue,Queueable,SerializesModels; public int $tries=3; public function __construct(public readonly int $documentId){} public function backoff():array{return [30,120,600];} public function handle(PartnerDocumentService $service):void{$document=PartnerDocument::query()->find($this->documentId);if($document)$service->scan($document);} }
