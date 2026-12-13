<?php

declare(strict_types=1);

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Queue\SerializesModels;

class MobileAppWaitlistConfirmation extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        private readonly string $fullName,
        private readonly string $platform,
        private readonly string $verificationUrl,
        private readonly string $unsubscribeUrl,
    ) {}

    public function build(): self
    {
        return $this->subject("You're on the ExaEarn app waitlist")
            ->view('emails.mobile-app-waitlist')
            ->with([
                'fullName' => $this->fullName,
                'platformLabel' => $this->platform === 'android' ? 'Android' : 'iPhone',
                'verificationUrl' => $this->verificationUrl,
                'unsubscribeUrl' => $this->unsubscribeUrl,
            ]);
    }
}
