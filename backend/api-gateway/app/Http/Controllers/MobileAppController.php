<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Jobs\SendMobileAppWaitlistConfirmation;
use App\Models\MobileAppWaitlistEntry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Throwable;

class MobileAppController extends Controller
{
    public function config(): JsonResponse
    {
        $platforms = [];
        foreach (['android', 'iphone'] as $platform) {
            $settings = (array) config("mobile_app.platforms.{$platform}", []);
            $storeUrl = $this->verifiedStoreUrl($platform, $settings['store_url'] ?? null);
            $isLive = ($settings['status'] ?? null) === 'live' && $storeUrl !== null;
            $platforms[$platform] = [
                'status' => $isLive ? 'live' : 'waitlist',
                'store_url' => $isLive ? $storeUrl : null,
            ];
        }

        return response()->json(['status' => 'success', 'data' => ['platforms' => $platforms]]);
    }

    public function register(Request $request): JsonResponse
    {
        $request->merge([
            'full_name' => trim(preg_replace('/\s+/u', ' ', strip_tags($this->inputString($request, 'full_name')))),
            'email' => mb_strtolower(trim($this->inputString($request, 'email'))),
            'country' => trim(strip_tags($this->inputString($request, 'country'))),
            'phone' => preg_replace('/[\s().-]+/', '', trim($this->inputString($request, 'phone'))),
        ]);
        if ($request->input('country') === '') {
            $request->merge(['country' => null]);
        }
        if ($request->input('phone') === '') {
            $request->merge(['phone' => null]);
        }

        $payload = $request->validate([
            'full_name' => ['required', 'string', 'min:2', 'max:120'],
            'email' => ['required', 'email:rfc', 'max:254'],
            'platform' => ['required', Rule::in(['android', 'iphone'])],
            'consent' => ['required', 'accepted'],
            'country' => ['nullable', 'string', 'max:80'],
            'phone' => ['nullable', 'string', 'max:32', 'regex:/^\+[1-9][0-9]{6,14}$/'],
            'company' => ['sometimes', 'prohibited'],
        ]);

        $verificationToken = Str::random(64);
        $unsubscribeToken = Str::random(64);
        $entry = MobileAppWaitlistEntry::query()->firstOrCreate(
            [
                'email_normalized' => $payload['email'],
                'platform' => $payload['platform'],
            ],
            [
                'full_name' => $payload['full_name'],
                'email' => $payload['email'],
                'country' => $payload['country'] ?: null,
                'phone' => $payload['phone'] ?: null,
                'consented_at' => now(),
                'consent_version' => (string) config('mobile_app.consent_version', '2026-11'),
                'status' => 'active',
                'email_verification_token_hash' => hash('sha256', $verificationToken),
                'unsubscribe_token_hash' => hash('sha256', $unsubscribeToken),
            ],
        );

        if ($entry->wasRecentlyCreated) {
            try {
                $encryptedVerificationToken = Crypt::encryptString($verificationToken);
                $encryptedUnsubscribeToken = Crypt::encryptString($unsubscribeToken);
                DB::afterCommit(function () use ($entry, $encryptedVerificationToken, $encryptedUnsubscribeToken): void {
                    try {
                        SendMobileAppWaitlistConfirmation::dispatch(
                            (int) $entry->id,
                            $encryptedVerificationToken,
                            $encryptedUnsubscribeToken,
                        );
                    } catch (Throwable) {
                        Log::warning('Mobile app waitlist confirmation could not be queued.', [
                            'waitlist_entry_id' => $entry->id,
                        ]);
                    }
                });
            } catch (Throwable) {
                Log::warning('Mobile app waitlist confirmation could not be queued.', [
                    'waitlist_entry_id' => $entry->id,
                ]);
            }
        }

        return response()->json([
            'status' => 'success',
            'message' => "You're on the list!",
            'data' => ['platform' => $payload['platform']],
        ], 202);
    }

    public function verify(Request $request): JsonResponse
    {
        $payload = $request->validate(['token' => ['required', 'string', 'size:64']]);
        $entry = MobileAppWaitlistEntry::query()
            ->where('email_verification_token_hash', hash('sha256', $payload['token']))
            ->where('status', 'active')
            ->first();

        if (! $entry) {
            return response()->json(['status' => 'error', 'message' => 'This confirmation link is invalid or expired.'], 410);
        }

        $entry->forceFill([
            'email_verified_at' => $entry->email_verified_at ?? now(),
        ])->save();

        return response()->json(['status' => 'success', 'message' => 'Your email is confirmed.']);
    }

    public function unsubscribe(Request $request): JsonResponse
    {
        $payload = $request->validate(['token' => ['required', 'string', 'size:64']]);
        $entry = MobileAppWaitlistEntry::query()
            ->where('unsubscribe_token_hash', hash('sha256', $payload['token']))
            ->first();

        if (! $entry) {
            return response()->json(['status' => 'error', 'message' => 'This preference link is invalid or expired.'], 410);
        }

        if ($entry->status === 'active') {
            $entry->forceFill(['status' => 'unsubscribed'])->save();
        }

        return response()->json(['status' => 'success', 'message' => 'Your launch-notification preference has been updated.']);
    }

    private function verifiedStoreUrl(string $platform, mixed $url): ?string
    {
        if (! is_string($url) || trim($url) === '') {
            return null;
        }

        $parts = parse_url($url);
        if (! is_array($parts)) {
            return null;
        }

        $hosts = $platform === 'android'
            ? ['play.google.com']
            : ['apps.apple.com'];

        $path = (string) ($parts['path'] ?? '');
        $query = [];
        parse_str((string) ($parts['query'] ?? ''), $query);
        $isListing = $platform === 'android'
            ? $path === '/store/apps/details' && is_string($query['id'] ?? null) && $query['id'] !== ''
            : preg_match('#^/(?:[a-z]{2}/)?app/[^/]+/id[0-9]+/?$#i', $path) === 1;

        if (
            strtolower((string) ($parts['scheme'] ?? '')) !== 'https'
            || ! in_array(strtolower((string) ($parts['host'] ?? '')), $hosts, true)
            || isset($parts['port'])
            || isset($parts['user'])
            || isset($parts['pass'])
            || ! $isListing
        ) {
            return null;
        }

        return $url;
    }

    private function inputString(Request $request, string $key): string
    {
        $value = $request->input($key);

        return is_string($value) ? $value : '';
    }
}
