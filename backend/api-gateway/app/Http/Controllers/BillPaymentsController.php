<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Exceptions\BillPaymentUnavailableException;
use App\Models\User;
use App\Services\BillPayments\BillPaymentReadinessService;
use App\Services\BillPayments\BillPaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class BillPaymentsController extends Controller
{
    public function publicCatalog(BillPaymentService $billPayments): JsonResponse
    {
        $catalog = $billPayments->catalog();
        $categories = collect($catalog['categories'])
            ->map(fn (array $category): array => [
                'code' => $category['code'],
                'name' => $category['name'],
                'description' => $category['description'] ?? null,
                'status' => $category['status'],
                'available' => $category['available'],
                'providers' => collect($category['providers'] ?? [])
                    ->map(fn (array $provider): array => [
                        'code' => $provider['code'],
                        'name' => $provider['name'],
                        'country' => $provider['country'],
                        'currency' => $provider['currency'],
                        'status' => $provider['status'],
                        'available' => $provider['available'],
                    ])
                    ->values()
                    ->all(),
            ])
            ->values()
            ->all();

        return response()->json([
            'data' => [
                'categories' => $categories,
                'features' => $catalog['features'],
            ],
        ]);
    }

    public function catalog(BillPaymentService $billPayments): JsonResponse
    {
        return response()->json(['data' => $billPayments->catalog()]);
    }

    public function readiness(BillPaymentReadinessService $readiness): JsonResponse
    {
        return response()->json(['data' => $readiness->evaluate()]);
    }

    public function quote(Request $request, BillPaymentService $billPayments): JsonResponse
    {
        $validated = $request->validate([
            'category_code' => ['required', 'string', Rule::in($this->categoryCodes())],
            'provider_code' => ['required', 'string', 'max:64'],
            'country_code' => ['required', 'string', 'size:2'],
            'currency' => ['required', 'string', 'max:8'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'recipient' => ['required', 'string', 'min:4', 'max:120'],
            'product_code' => ['nullable', 'string', 'max:120'],
        ]);

        try {
            return response()->json(['data' => $billPayments->quote($validated)]);
        } catch (BillPaymentUnavailableException $exception) {
            return $this->unavailable($exception);
        }
    }

    public function verifyRecipient(Request $request, BillPaymentService $billPayments): JsonResponse
    {
        $validated = $request->validate([
            'category_code' => ['required', 'string', Rule::in($this->categoryCodes())],
            'provider_code' => ['required', 'string', 'max:64'],
            'country_code' => ['required', 'string', 'size:2'],
            'currency' => ['required', 'string', 'max:8'],
            'recipient' => ['required', 'string', 'min:4', 'max:120'],
            'meter_type' => ['nullable', Rule::in(['PREPAID', 'POSTPAID'])],
        ]);

        try {
            return response()->json(['data' => $billPayments->verifyRecipient($validated)]);
        } catch (BillPaymentUnavailableException $exception) {
            return $this->unavailable($exception);
        }
    }

    public function store(Request $request, BillPaymentService $billPayments): JsonResponse
    {
        $validated = $request->validate([
            'category_code' => ['required', 'string', Rule::in($this->categoryCodes())],
            'provider_code' => ['required', 'string', 'max:64'],
            'country_code' => ['required', 'string', 'size:2'],
            'currency' => ['required', 'string', 'in:NGN'],
            'funding_asset' => ['required', 'string', 'in:NGN'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:1000000000'],
            'recipient' => ['required', 'string', 'min:4', 'max:120'],
            'idempotency_key' => ['required', 'string', 'max:120'],
            'product_code' => ['nullable', 'string', 'max:120'],
            'quote_reference' => ['nullable', 'string', 'max:160'],
        ]);

        try {
            $billPayments->createTransaction($this->user($request), $validated);
        } catch (BillPaymentUnavailableException $exception) {
            return $this->unavailable($exception);
        }
    }

    public function history(Request $request, BillPaymentService $billPayments): JsonResponse
    {
        $validated = $request->validate(['per_page' => ['sometimes', 'integer', 'min:1', 'max:100']]);

        return response()->json([
            'data' => $billPayments->history($this->user($request), (int) ($validated['per_page'] ?? 20)),
        ]);
    }

    public function show(Request $request, string $transactionUuid, BillPaymentService $billPayments): JsonResponse
    {
        return response()->json([
            'data' => $billPayments->findForUser($this->user($request), $transactionUuid),
        ]);
    }

    public function beneficiaries(Request $request, BillPaymentService $billPayments): JsonResponse
    {
        return response()->json(['data' => $billPayments->beneficiaries($this->user($request))]);
    }

    public function storeBeneficiary(Request $request, BillPaymentService $billPayments): JsonResponse
    {
        $validated = $request->validate([
            'category_code' => ['required', 'string', Rule::in($this->categoryCodes())],
            'provider_code' => ['nullable', 'string', 'max:64'],
            'label' => ['required', 'string', 'min:1', 'max:80'],
            'recipient' => ['required', 'string', 'min:4', 'max:120'],
            'country_code' => ['sometimes', 'string', 'size:2', 'in:NG'],
            'currency' => ['sometimes', 'string', 'max:8', 'in:NGN'],
        ]);

        $beneficiary = $billPayments->saveBeneficiary($this->user($request), $validated);

        return response()->json([
            'data' => [
                'beneficiary_uuid' => $beneficiary->beneficiary_uuid,
                'category_code' => $beneficiary->category_code,
                'provider_code' => $beneficiary->provider_code,
                'label' => $beneficiary->label,
                'recipient_masked' => $this->maskedRecipient((array) $beneficiary->recipient_details),
                'country_code' => $beneficiary->country_code,
                'currency' => $beneficiary->currency,
            ],
        ], 201);
    }

    public function renameBeneficiary(Request $request, string $beneficiaryUuid, BillPaymentService $billPayments): JsonResponse
    {
        $validated = $request->validate(['label' => ['required', 'string', 'min:1', 'max:80']]);
        $beneficiary = $billPayments->renameBeneficiary($this->user($request), $beneficiaryUuid, $validated['label']);

        return response()->json(['data' => [
            'beneficiary_uuid' => $beneficiary->beneficiary_uuid,
            'category_code' => $beneficiary->category_code,
            'provider_code' => $beneficiary->provider_code,
            'label' => $beneficiary->label,
        ]]);
    }

    public function destroyBeneficiary(Request $request, string $beneficiaryUuid, BillPaymentService $billPayments): JsonResponse
    {
        $billPayments->removeBeneficiary($this->user($request), $beneficiaryUuid);

        return response()->json(['removed' => true]);
    }

    private function categoryCodes(): array
    {
        return collect(config('bill_payments.categories', []))->pluck('code')->all();
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }

    private function unavailable(BillPaymentUnavailableException $exception): JsonResponse
    {
        return response()->json([
            'status' => 'UNAVAILABLE',
            'code' => 'BILL_PAYMENT_NOT_AVAILABLE',
            'message' => $exception->getMessage(),
        ], 503);
    }

    private function maskedRecipient(array $details): string
    {
        $recipient = (string) ($details['recipient'] ?? '');
        if ($recipient === '') {
            return '';
        }

        return str_repeat('*', max(strlen($recipient) - 4, 0)).substr($recipient, -4);
    }
}
