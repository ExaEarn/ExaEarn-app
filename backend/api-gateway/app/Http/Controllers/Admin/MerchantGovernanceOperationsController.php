<?php

declare(strict_types=1);

namespace App\Http\Controllers\Admin;

use App\Domain\MerchantGovernance\MerchantGovernanceException;
use App\Domain\MerchantGovernance\MerchantGovernanceService;
use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class MerchantGovernanceOperationsController extends Controller
{
    public function __construct(private readonly MerchantGovernanceService $merchant) {}

    public function applications(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'state' => ['nullable', 'string', 'max:32'],
            'category' => ['nullable', 'string', 'max:32'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $query = DB::table('merchant_governance_applications')->latest('id');
        if (! empty($payload['state'])) {
            $query->where('state', $payload['state']);
        }
        if (! empty($payload['category'])) {
            $query->where('category', strtoupper((string) $payload['category']));
        }
        return response()->json(['data' => $query->paginate((int) ($payload['per_page'] ?? 30))]);
    }

    public function recommend(Request $request, string $applicationUuid): JsonResponse
    {
        $payload = $request->validate(['reason' => ['required', 'string', 'min:8', 'max:1000']]);
        try {
            return response()->json(['data' => $this->merchant->recommendApplication($request->user(), $applicationUuid, (string) $payload['reason'])]);
        } catch (MerchantGovernanceException $exception) {
            return response()->json(['success' => false, 'error' => ['code' => $exception->errorCode, 'message' => $exception->getMessage()]], $exception->httpStatus);
        }
    }

    public function activate(Request $request, string $applicationUuid): JsonResponse
    {
        $payload = $request->validate(['reason' => ['required', 'string', 'min:8', 'max:1000']]);
        try {
            return response()->json(['data' => $this->merchant->activateApplication($request->user(), $applicationUuid, (string) $payload['reason'])]);
        } catch (MerchantGovernanceException $exception) {
            return response()->json(['success' => false, 'error' => ['code' => $exception->errorCode, 'message' => $exception->getMessage()]], $exception->httpStatus);
        }
    }

    public function suspend(Request $request, string $merchantUuid): JsonResponse
    {
        $payload = $request->validate(['reason' => ['required', 'string', 'min:8', 'max:1000']]);
        try {
            return response()->json(['data' => $this->merchant->suspendIdentity($request->user(), $merchantUuid, (string) $payload['reason'])]);
        } catch (MerchantGovernanceException $exception) {
            return response()->json(['success' => false, 'error' => ['code' => $exception->errorCode, 'message' => $exception->getMessage()]], $exception->httpStatus);
        }
    }
}
