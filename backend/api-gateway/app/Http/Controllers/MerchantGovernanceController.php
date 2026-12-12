<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Domain\MerchantGovernance\MerchantGovernanceException;
use App\Domain\MerchantGovernance\MerchantGovernanceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MerchantGovernanceController extends Controller
{
    public function __construct(private readonly MerchantGovernanceService $merchant) {}

    public function categories(): JsonResponse
    {
        return response()->json(['data' => $this->merchant->categories()]);
    }

    public function profile(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->merchant->profile($request->user())]);
    }

    public function eligibility(Request $request): JsonResponse
    {
        $payload = $request->validate(['category' => ['required', 'string', 'max:32']]);
        try {
            return response()->json(['data' => $this->merchant->eligibility($request->user(), (string) $payload['category'])]);
        } catch (MerchantGovernanceException $exception) {
            return $this->error($exception);
        }
    }

    public function applications(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->merchant->applications($request->user())]);
    }

    public function application(Request $request, string $applicationUuid): JsonResponse
    {
        try {
            return response()->json(['data' => $this->merchant->application($request->user(), $applicationUuid)]);
        } catch (MerchantGovernanceException $exception) {
            return $this->error($exception);
        }
    }

    public function create(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'category' => ['required', 'string', 'in:P2P,EXPRESS,BLOCK_TRADE,INSTITUTIONAL,EXTERNAL_PROVIDER'],
            'application_type' => ['nullable', 'string', 'in:INDIVIDUAL,CORPORATE'],
            'display_name' => ['nullable', 'string', 'max:120'],
            'legal_company_name' => ['nullable', 'string', 'max:180'],
            'incorporation_country' => ['nullable', 'string', 'max:120'],
            'business_email' => ['nullable', 'email', 'max:180'],
            'payload' => ['nullable', 'array'],
        ]);
        try {
            $payload = array_merge($payload, (array) ($payload['payload'] ?? []));
            unset($payload['payload']);
            return response()->json([
                'data' => $this->merchant->createApplication(
                    $request->user(),
                    $payload,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ], 201);
        } catch (MerchantGovernanceException $exception) {
            return $this->error($exception);
        }
    }

    public function update(Request $request, string $applicationUuid): JsonResponse
    {
        $payload = $request->validate([
            'display_name' => ['nullable', 'string', 'max:120'],
            'legal_company_name' => ['nullable', 'string', 'max:180'],
            'incorporation_country' => ['nullable', 'string', 'max:120'],
            'registration_number' => ['nullable', 'string', 'max:120'],
            'business_type' => ['nullable', 'string', 'max:80'],
            'business_email' => ['nullable', 'email', 'max:180'],
            'website' => ['nullable', 'url', 'max:255'],
            'trading_preferences' => ['nullable', 'array'],
            'payment_methods' => ['nullable', 'array'],
            'financial_requirements' => ['nullable', 'array'],
        ]);
        try {
            return response()->json([
                'data' => $this->merchant->updateApplication(
                    $request->user(),
                    $applicationUuid,
                    $payload,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ]);
        } catch (MerchantGovernanceException $exception) {
            return $this->error($exception);
        }
    }

    public function submit(Request $request, string $applicationUuid): JsonResponse
    {
        try {
            return response()->json([
                'data' => $this->merchant->submitApplication(
                    $request->user(),
                    $applicationUuid,
                    (string) $request->header('Idempotency-Key', '')
                ),
            ]);
        } catch (MerchantGovernanceException $exception) {
            return $this->error($exception);
        }
    }

    public function document(Request $request, string $applicationUuid): JsonResponse
    {
        $request->validate([
            'document_type' => ['required', 'string', 'max:64'],
            'document' => ['required', 'file'],
        ]);
        try {
            return response()->json([
                'data' => $this->merchant->uploadDocument(
                    $request->user(),
                    $applicationUuid,
                    (string) $request->input('document_type'),
                    $request->file('document')
                ),
            ], 201);
        } catch (MerchantGovernanceException $exception) {
            return $this->error($exception);
        }
    }

    private function error(MerchantGovernanceException $exception): JsonResponse
    {
        return response()->json([
            'success' => false,
            'error' => [
                'code' => $exception->errorCode,
                'message' => $exception->getMessage(),
                'details' => $exception->details,
            ],
        ], $exception->httpStatus);
    }
}
