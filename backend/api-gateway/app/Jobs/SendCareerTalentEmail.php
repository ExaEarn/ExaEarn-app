<?php
declare(strict_types=1);
namespace App\Jobs;
use App\Mail\CareerNotification;
use App\Models\CareerEmailDelivery;
use App\Models\CareerEmailTemplate;
use App\Models\CareerTalentProfile;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Mail;
use Throwable;
class SendCareerTalentEmail implements ShouldQueue, ShouldBeUnique
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;
    public int $tries = 4;
    public int $uniqueFor = 3600;
    public function uniqueId(): string { return $this->dedupeKey; }
    public function backoff(): array { return [30, 120, 600, 1800]; }
    public function __construct(public readonly int $profileId, public readonly string $dedupeKey) {}
    public function handle(): void
    {
        $delivery = CareerEmailDelivery::query()->firstOrCreate(['dedupe_key'=>$this->dedupeKey], ['event_key'=>'talent_confirmation','status'=>'queued']);
        if ($delivery->status === 'sent') return;
        $profile = CareerTalentProfile::query()->find($this->profileId);
        $template = CareerEmailTemplate::query()->where('event_key','talent_confirmation')->where('is_active',true)->first();
        if (!$profile || !$profile->communication_consent || !$template) return;
        $name = Crypt::decryptString($profile->full_name_encrypted);
        $token = $profile->consent_token_encrypted ? Crypt::decryptString($profile->consent_token_encrypted) : '';
        $withdrawalLink = $token !== '' ? rtrim((string) env('PUBLIC_WEBSITE_URL','https://exaearn.com'),'/').'/careers?talent-withdrawal='.urlencode($token) : '';
        $subject = str_replace(['{{name}}','{{reference}}'],[$name,$profile->reference],$template->subject);
        $body = str_replace(['{{name}}','{{reference}}','{{withdrawal_link}}'],[$name,$profile->reference,$withdrawalLink],$template->body);
        Mail::to(Crypt::decryptString($profile->email_encrypted))->send(new CareerNotification($subject,$body));
        $delivery->update(['status'=>'sent','sent_at'=>now(),'safe_error'=>null]);
    }
    public function failed(Throwable $exception): void
    {
        CareerEmailDelivery::query()->where('dedupe_key',$this->dedupeKey)->update(['status'=>'failed','safe_error'=>mb_substr($exception::class,0,120)]);
    }
}
