<?php

declare(strict_types=1);

namespace App\Jobs;

use App\Mail\MobileAppWaitlistConfirmation;
use App\Models\MobileAppWaitlistEntry;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

class SendMobileAppWaitlistConfirmation implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    public function __construct(
        public readonly int $waitlistEntryId,
        private readonly string $encryptedVerificationToken,
        private readonly string $encryptedUnsubscribeToken,
    ) {}

    public function handle(): void
    {
        $entry = MobileAppWaitlistEntry::query()->find($this->waitlistEntryId);
        if (! $entry || $entry->status !== 'active') {
            return;
        }

        $baseUrl = rtrim((string) config('mobile_app.website_url'), '/');
        $verificationUrl = $baseUrl.'/download?verify='.urlencode(Crypt::decryptString($this->encryptedVerificationToken));
        $unsubscribeUrl = $baseUrl.'/download?unsubscribe='.urlencode(Crypt::decryptString($this->encryptedUnsubscribeToken));

        Mail::to($entry->email)->send(new MobileAppWaitlistConfirmation(
            $entry->full_name,
            $entry->platform,
            $verificationUrl,
            $unsubscribeUrl,
        ));
    }

    public function failed(Throwable $exception): void
    {
        Log::warning('Mobile app waitlist confirmation delivery failed.', [
            'waitlist_entry_id' => $this->waitlistEntryId,
        ]);
    }
}
