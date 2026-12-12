<?php

declare(strict_types=1);

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use App\Models\ExaPayPilotApproval;
use App\Services\ExaPay\Offline\ExaPayRegulatedReadinessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

final class ExaPayReadinessController extends Controller
{
    public function overview(ExaPayRegulatedReadinessService $service): JsonResponse
    {
        return response()->json(['data' => $service->readiness()]);
    }

    public function createIssuer(Request $request, ExaPayRegulatedReadinessService $service): JsonResponse
    {
        $payload = $request->validate([
            'legal_name' => ['required', 'string', 'max:160'],
            'jurisdiction' => ['required', 'string', 'size:2'],
            'license_reference' => ['nullable', 'string', 'max:160'],
            'safeguarding_arrangement' => ['nullable', 'string', 'max:160'],
            'adapter_type' => ['required', 'in:MOCK'],
        ]);
        return response()->json(['data' => $service->createIssuer($payload)], 201);
    }

    public function createReserve(Request $request, ExaPayRegulatedReadinessService $service): JsonResponse
    {
        $payload = $request->validate([
            'account_type' => ['required', 'in:CUSTOMER_SEGREGATED,OPERATING,WITHDRAWAL_RESERVE'],
            'currency' => ['required', 'string', 'size:3'],
            'custodian' => ['required', 'string', 'max:160'],
        ]);
        return response()->json(['data' => $service->createReserveAccount($payload)], 201);
    }

    public function setHardware(Request $request, ExaPayRegulatedReadinessService $service): JsonResponse
    {
        $payload = $request->validate([
            'device_family' => ['required', 'string', 'max:80'],
            'hardware_version' => ['required', 'string', 'max:80'],
            'state' => ['required', 'in:SIMULATION_ONLY,HARDWARE_CANDIDATE,HARDWARE_TESTED,SECURITY_REVIEW_PENDING,INDEPENDENTLY_VALIDATED,PILOT_ELIGIBLE'],
            'evidence' => ['nullable', 'array'],
            'evidence_expires_at' => ['nullable', 'date'],
            'assessment_reference' => ['nullable', 'string', 'max:160'],
        ]);
        try {
            return response()->json(['data' => $service->setHardwareEligibility($payload)]);
        } catch (RuntimeException $exception) {
            return response()->json(['error_code' => 'hardware_eligibility_rejected', 'message' => $exception->getMessage()], 409);
        }
    }

    public function setCompliance(Request $request, ExaPayRegulatedReadinessService $service): JsonResponse
    {
        $payload = $request->validate([
            'requirement_key' => ['required', 'string', 'max:120'],
            'jurisdiction' => ['nullable', 'string', 'size:2'],
            'document_reference' => ['required', 'string', 'max:160'],
            'responsible_party' => ['nullable', 'string', 'max:160'],
            'status' => ['required', 'in:NOT_STARTED,IN_PROGRESS,EVIDENCE_REQUIRED,UNDER_REVIEW,VERIFIED,EXPIRED,REJECTED,BLOCKED'],
            'verified_at' => ['nullable', 'date'],
            'expires_at' => ['nullable', 'date'],
            'metadata' => ['nullable', 'array'],
        ]);
        return response()->json(['data' => $service->setComplianceEvidence($payload)]);
    }

    public function proposePilot(Request $request, ExaPayRegulatedReadinessService $service): JsonResponse
    {
        $payload = $request->validate([
            'scope' => ['required', 'string', 'max:160'],
            'issuer_id' => ['nullable', 'integer', 'exists:exapay_regulated_issuers,id'],
            'approved_device_models' => ['nullable', 'array'],
            'eligible_customer_cohorts' => ['nullable', 'array'],
            'approved_merchants' => ['nullable', 'array'],
            'maximum_exposure_minor' => ['required', 'integer', 'min:0'],
            'transaction_limit_minor' => ['required', 'integer', 'min:0'],
            'pilot_duration_days' => ['required', 'integer', 'min:1', 'max:365'],
            'expires_at' => ['nullable', 'date'],
            'status' => ['required', 'in:NOT_STARTED,IN_PROGRESS,EVIDENCE_REQUIRED,UNDER_REVIEW'],
            'evidence_references' => ['nullable', 'array'],
        ]);
        $admin = $request->user();
        if (!$admin instanceof Admin) return response()->json(['error_code' => 'admin_required'], 403);
        try {
            return response()->json(['data' => $service->proposePilot($payload, $admin)], 201);
        } catch (RuntimeException $exception) {
            return response()->json(['error_code' => 'pilot_rejected', 'message' => $exception->getMessage()], 409);
        }
    }

    public function approvePilot(Request $request, string $pilotUuid, ExaPayRegulatedReadinessService $service): JsonResponse
    {
        $payload = $request->validate([
            'evidence_references' => ['required', 'array', 'min:1'],
            'expires_at' => ['required', 'date'],
        ]);
        $admin = $request->user();
        if (!$admin instanceof Admin) return response()->json(['error_code' => 'admin_required'], 403);
        $pilot = ExaPayPilotApproval::query()->where('pilot_uuid', $pilotUuid)->firstOrFail();
        try {
            return response()->json(['data' => $service->approvePilot($pilot, $admin, $payload)]);
        } catch (RuntimeException $exception) {
            return response()->json(['error_code' => 'pilot_approval_rejected', 'message' => $exception->getMessage()], 409);
        }
    }
}
