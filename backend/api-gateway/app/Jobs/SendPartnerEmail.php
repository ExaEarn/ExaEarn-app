<?php
declare(strict_types=1);
namespace App\Jobs;
use App\Mail\CareerNotification;
use App\Models\PartnerApplication;
use App\Models\PartnerEmailTemplate;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\DB;
use Throwable;
class SendPartnerEmail implements ShouldQueue,ShouldBeUnique
{
    use Dispatchable,InteractsWithQueue,Queueable,SerializesModels;
    public int $tries=4;public int $uniqueFor=3600;
    public function uniqueId():string{return $this->dedupeKey;}public function backoff():array{return [30,120,600,1800];}
    public function __construct(public readonly ?int $applicationId,public readonly ?int $companyId,public readonly string $eventKey,public readonly string $dedupeKey,public readonly array $context=[],public readonly ?string $recipient=null){}
    public function handle():void
    {
        DB::table('partner_email_deliveries')->insertOrIgnore(['application_id'=>$this->applicationId,'company_id'=>$this->companyId,'event_key'=>$this->eventKey,'dedupe_key'=>$this->dedupeKey,'status'=>'queued','created_at'=>now(),'updated_at'=>now()]);$delivery=DB::table('partner_email_deliveries')->where('dedupe_key',$this->dedupeKey)->first();if(!$delivery||$delivery->status==='sent')return;
        $application=$this->applicationId?PartnerApplication::query()->find($this->applicationId):null;$recipient=$this->recipient??($application?Crypt::decryptString($application->contact_email_encrypted):null);if(!$recipient)return;
        $template=DB::table('partner_email_templates')->where('event_key',$this->eventKey)->where('is_active',true)->first();if(!$template)return;$name=$application?Crypt::decryptString($application->contact_name_encrypted):'Partner';$reference=$application?->reference??'ExaEarn partnership';$replacements=array_merge(['{{name}}'=>$name,'{{reference}}'=>$reference,'{{status}}'=>str_replace('_',' ',$application?->status??'updated'),'{{contract}}'=>$this->context['{{contract}}']??''], $this->context);
        Mail::to($recipient)->send(new CareerNotification(str_replace(array_keys($replacements),array_values($replacements),$template->subject),str_replace(array_keys($replacements),array_values($replacements),$template->body)));
        DB::table('partner_email_deliveries')->where('dedupe_key',$this->dedupeKey)->update(['status'=>'sent','sent_at'=>now(),'safe_error'=>null,'updated_at'=>now()]);
    }
    public function failed(Throwable $exception):void{DB::table('partner_email_deliveries')->where('dedupe_key',$this->dedupeKey)->update(['status'=>'failed','safe_error'=>mb_substr($exception::class,0,120),'updated_at'=>now()]);}
}
