<?php
declare(strict_types=1);
namespace App\Services;
use App\Models\PartnerDocument;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use RuntimeException;
class PartnerDocumentService
{
    public function store(UploadedFile $file,int $applicationId):PartnerDocument
    {
        $mime=(string)$file->getMimeType();$extension=strtolower($file->getClientOriginalExtension());$allowed=['application/pdf'=>['pdf'],'application/msword'=>['doc'],'application/vnd.openxmlformats-officedocument.wordprocessingml.document'=>['docx'],'image/png'=>['png'],'image/jpeg'=>['jpg','jpeg']];
        if(!$file->isValid()||$file->getSize()<1||$file->getSize()>10*1024*1024||!in_array($extension,$allowed[$mime]??[],true))throw new RuntimeException('Upload a valid PDF, Word document, PNG or JPEG up to 10 MB.');
        $disk=(string)config('partnerships.quarantine_disk','partnerships_quarantine');if(!config("filesystems.disks.{$disk}"))throw new RuntimeException('Secure document storage is not configured. Please try again later.');
        $uuid=(string)Str::uuid();$path=$file->storeAs('applications/'.$applicationId,$uuid.'.'.$extension,$disk);if(!$path)throw new RuntimeException('Secure document storage is unavailable.');
        return PartnerDocument::query()->create(['document_uuid'=>$uuid,'application_id'=>$applicationId,'original_name'=>mb_substr(str_replace(["\r","\n","\0"],'',basename($file->getClientOriginalName())),0,255),'storage_disk'=>$disk,'storage_path'=>$path,'mime_type'=>$mime,'size_bytes'=>$file->getSize(),'checksum_sha256'=>hash_file('sha256',$file->getRealPath()),'scan_status'=>'quarantined','delete_after'=>now()->addDays((int)config('partnerships.document_retention_days',180))]);
    }
    public function scan(PartnerDocument $document):void
    {
        $disk=Storage::disk($document->storage_disk);if(!$disk->exists($document->storage_path))throw new RuntimeException('Quarantined document is unavailable.');$scanner=app(\App\Contracts\MalwareScannerInterface::class);if(!$scanner->supports($document->mime_type)){$document->update(['scan_status'=>'scanner_unavailable']);return;}
        $temporary=tempnam(sys_get_temp_dir(),'exa-partner-scan-');if($temporary===false)throw new RuntimeException('Secure document scanning is unavailable.');
        try{if(file_put_contents($temporary,$disk->get($document->storage_path),LOCK_EX)===false)throw new RuntimeException('Secure document scanning is unavailable.');if(!hash_equals($document->checksum_sha256,hash_file('sha256',$temporary))){$document->update(['scan_status'=>'checksum_mismatch','scanned_at'=>now()]);return;}$result=$scanner->scan($temporary,$document->checksum_sha256,$document->mime_type);}finally{@unlink($temporary);}
        if(($result['result']??null)==='CLEAN'){$approved=(string)config('partnerships.approved_disk','local');$target='partnerships-approved/'.$document->document_uuid;Storage::disk($approved)->put($target,$disk->get($document->storage_path),['visibility'=>'private']);if(!Storage::disk($approved)->exists($target))throw new RuntimeException('Private document promotion failed.');$disk->delete($document->storage_path);$document->update(['storage_disk'=>$approved,'storage_path'=>$target,'scan_status'=>'clean','scan_reference'=>$result['scan_reference']??null,'scanned_at'=>now()]);return;}
        $document->update(['scan_status'=>strtolower((string)($result['result']??'scan_error')),'scan_reference'=>$result['scan_reference']??null,'scanned_at'=>now()]);
    }
    public function delete(PartnerDocument $document):void{Storage::disk($document->storage_disk)->delete($document->storage_path);$document->delete();}
}
