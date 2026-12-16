<?php
declare(strict_types=1);
namespace App\Jobs;
use App\Mail\CareerNotification;
use App\Models\CareerApplication;
use App\Models\CareerEmailDelivery;
use App\Models\CareerEmailTemplate;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Mail;
use Throwable;
class SendCareerEmail implements ShouldQueue, ShouldBeUnique
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;
    public int $tries = 4;
    public int $uniqueFor = 3600;
    public function uniqueId(): string { return $this->dedupeKey; }
    public function backoff(): array { return [30, 120, 600, 1800]; }
    public function __construct(public readonly int $applicationId, public readonly string $eventKey, public readonly string $dedupeKey, public readonly array $context = []) {}
    public function handle(): void
    {
        $delivery = CareerEmailDelivery::query()->firstOrCreate(['dedupe_key'=>$this->dedupeKey], ['application_id'=>$this->applicationId,'event_key'=>$this->eventKey,'status'=>'queued']);
        if ($delivery->status === 'sent') return;
        $application = CareerApplication::query()->with('job')->find($this->applicationId);
        if (!$application) return;
        $template = CareerEmailTemplate::query()->where('event_key',$this->eventKey)->where('is_active',true)->first();
        if (!$template) return;
        $name = Crypt::decryptString($application->full_name_encrypted);
        $token = $application->withdrawal_token_encrypted ? Crypt::decryptString($application->withdrawal_token_encrypted) : '';
        $withdrawalLink = $token !== '' ? rtrim((string) env('PUBLIC_WEBSITE_URL','https://exaearn.com'),'/').'/careers?withdrawal='.urlencode($token) : '';
        $replacements = array_merge([
            '{{name}}'=>$name,
            '{{reference}}'=>$application->reference,
            '{{job}}'=>$application->job?->title ?? 'ExaEarn career',
            '{{status}}'=>str_replace('_',' ',$application->status),
            '{{withdrawal_link}}'=>$withdrawalLink,
        ], $this->context);
        $subject = str_replace(array_keys($replacements),array_values($replacements),$template->subject);
        $body = str_replace(array_keys($replacements),array_values($replacements),$template->body);
        Mail::to(Crypt::decryptString($application->email_encrypted))->send(new CareerNotification($subject,$body));
        $delivery->update(['status'=>'sent','sent_at'=>now(),'safe_error'=>null]);
    }
    public function failed(Throwable $exception): void
    {
        CareerEmailDelivery::query()->where('dedupe_key',$this->dedupeKey)->update(['status'=>'failed','safe_error'=>mb_substr($exception::class,0,120)]);
    }
}
