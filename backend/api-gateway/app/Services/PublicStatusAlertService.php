<?php

declare(strict_types=1);

namespace App\Services;

use App\Mail\StatusSubscriptionMail;
use App\Models\PublicStatusAlertDelivery;
use App\Models\PublicStatusSubscriber;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Log;

class PublicStatusAlertService
{
    public function notify(string $eventKey, string $title, string $body, string $statusPath = '/status'): void
    {
        $base = rtrim((string) config('status.public_url', 'https://exaearn.com'), '/').$statusPath;
        PublicStatusSubscriber::query()->whereNotNull('verified_at')->whereNull('unsubscribed_at')->chunkById(100, function ($subscribers) use ($eventKey, $title, $body, $base): void {
            foreach ($subscribers as $subscriber) {
                $delivery = null;
                try {
                    $delivery = PublicStatusAlertDelivery::query()->firstOrCreate(
                        ['subscriber_id' => $subscriber->id, 'event_key' => $eventKey],
                        ['status' => 'QUEUED', 'queued_at' => now()],
                    );
                    if (!$delivery->wasRecentlyCreated && $delivery->status !== 'FAILED') continue;
                    $email = Crypt::decryptString($subscriber->email);
                    $unsubscribe = Crypt::decryptString($subscriber->unsubscribe_token_encrypted);
                    Mail::to($email)->queue(new StatusSubscriptionMail(
                        $base, 'alert', rtrim((string) config('status.public_url', 'https://exaearn.com'), '/').'/status?unsubscribe='.urlencode($unsubscribe), $title, $body,
                    ));
                    $delivery->forceFill(['status' => 'QUEUED', 'queued_at' => now()])->save();
                } catch (\Throwable $exception) {
                    Log::warning('Status alert could not be queued.', ['delivery_id' => $delivery->id ?? null, 'reason' => class_basename($exception)]);
                    if (isset($delivery) && $delivery->exists) $delivery->forceFill(['status' => 'FAILED'])->save();
                }
            }
        });
    }
}

