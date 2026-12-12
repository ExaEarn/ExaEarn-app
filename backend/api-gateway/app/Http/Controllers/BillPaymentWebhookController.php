<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Exceptions\BillPaymentUnavailableException;
use App\Models\BillPaymentWebhookEvent;
use App\Services\BillPayments\BillPaymentProviderRegistry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class BillPaymentWebhookController extends Controller
{
    public function __invoke(Request $request, string $providerCode, BillPaymentProviderRegistry $providers): JsonResponse
    {
        try {
            $provider = $providers->provider($providerCode);
        } catch (BillPaymentUnavailableException $exception) {
            return response()->json([
                'status' => 'UNAVAILABLE',
                'code' => 'BILL_PAYMENT_PROVIDER_NOT_CONFIGURED',
                'message' => $exception->getMessage(),
            ], 503);
        }

        $rawBody = $request->getContent();
        $payload = $request->all();
        if (! $provider->verifyWebhook($payload, $rawBody, $request->headers->all())) {
            return response()->json(['message' => 'Invalid provider webhook signature.'], 401);
        }

        $normalized = $provider->normalizeWebhook($payload);
        $eventId = trim((string) ($normalized['event_id'] ?? ''));
        $eventType = trim((string) ($normalized['event_type'] ?? ''));
        $providerReference = trim((string) ($normalized['provider_reference'] ?? ''));
        $providerTransactionId = trim((string) ($normalized['provider_transaction_id'] ?? ''));
        $providerStatus = strtoupper((string) ($normalized['status'] ?? ''));

        if (
            $eventId === ''
            || $eventType === ''
            || strlen($eventId) > 160
            || strlen($eventType) > 80
            || strlen($providerReference) > 160
            || strlen($providerTransactionId) > 160
            || ($providerReference === '' && $providerTransactionId === '')
            || ! in_array($providerStatus, ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REVERSED'], true)
        ) {
            return response()->json(['message' => 'Malformed provider webhook.'], 422);
        }

        $payloadHash = hash('sha256', $rawBody);
        $event = DB::transaction(function () use (
            $providerCode,
            $eventId,
            $eventType,
            $providerReference,
            $providerTransactionId,
            $providerStatus,
            $payloadHash,
        ): BillPaymentWebhookEvent {
            $event = BillPaymentWebhookEvent::query()->firstOrCreate(
                ['provider_code' => strtolower($providerCode), 'event_id' => $eventId],
                [
                    'event_uuid' => (string) Str::uuid(),
                    'event_type' => $eventType,
                    'signature_status' => 'VERIFIED',
                    'status' => 'VERIFIED_PENDING_PROCESSING',
                    'payload_hash' => $payloadHash,
                    'provider_reference' => $providerReference !== '' ? $providerReference : $providerTransactionId,
                    'normalized_payload' => [
                        'event_type' => $eventType,
                        'provider_reference' => $providerReference,
                        'provider_transaction_id' => $providerTransactionId,
                        'status' => $providerStatus,
                    ],
                ],
            );

            if (! hash_equals((string) $event->payload_hash, $payloadHash)) {
                abort(409, 'Provider webhook event identifier conflicts with a previously received payload.');
            }

            return $event;
        });

        return response()->json([
            'data' => [
                'event_uuid' => $event->event_uuid,
                'status' => $event->status,
                'payment_status_changed' => false,
            ],
        ], 202);
    }
}
