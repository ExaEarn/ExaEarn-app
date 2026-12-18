<?php

declare(strict_types=1);

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Queue\SerializesModels;

class StatusSubscriptionMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public readonly string $link, public readonly string $purpose, public readonly ?string $unsubscribeLink = null, public readonly ?string $alertTitle = null, public readonly ?string $alertBody = null) {}

    public function build(): self
    {
        $subject = match ($this->purpose) { 'verify' => 'Confirm ExaEarn status alerts', 'alert' => $this->alertTitle ?: 'ExaEarn service status update', default => 'Manage ExaEarn status alerts' };
        $heading = match ($this->purpose) { 'verify' => 'Confirm your subscription', 'alert' => $this->alertTitle ?: 'ExaEarn service status update', default => 'Unsubscribe from status alerts' };
        $unsubscribe = $this->unsubscribeLink ? '<p style="font-size:12px;color:#667085">To stop receiving these notices, <a href="'.e($this->unsubscribeLink).'">unsubscribe here</a>.</p>' : '';
        $message = $this->purpose === 'verify' ? 'Confirm that you want to receive ExaEarn incident and maintenance notices.' : ($this->purpose === 'alert' ? nl2br(e($this->alertBody ?? 'An ExaEarn status update is available.')) : 'Use this link to unsubscribe from ExaEarn status notices.');
        $button = match ($this->purpose) { 'verify' => 'Confirm subscription', 'alert' => 'View status update', default => 'Unsubscribe' };
        return $this->subject($subject)->html('<div style="font-family:Arial,sans-serif;color:#172033;max-width:560px;margin:auto"><h1>'.e($heading).'</h1><p>'.$message.'</p><p><a href="'.e($this->link).'" style="display:inline-block;padding:12px 18px;background:#0d1322;color:#fff;text-decoration:none;border-radius:6px">'.e($button).'</a></p><p>If you did not request this, you can ignore this email.</p>'.$unsubscribe.'</div>');
    }
}

