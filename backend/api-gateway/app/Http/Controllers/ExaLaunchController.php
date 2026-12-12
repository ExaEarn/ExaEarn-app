<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\ExaLaunchProject;
use App\Models\ListingApplication;
use App\Services\ExaLaunchService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class ExaLaunchController extends Controller
{
    public function __construct(private readonly ExaLaunchService $launchpad)
    {
    }

    public function capabilities(): JsonResponse
    {
        return response()->json(['data' => $this->launchpad->capabilities()]);
    }

    public function index(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->launchpad->projects($request->user())]);
    }

    public function store(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:80'],
            'symbol' => ['required', 'regex:/^[A-Z][A-Z0-9]{1,11}$/'],
            'description' => ['nullable', 'string', 'max:500'],
            'category' => ['nullable', 'string', 'max:80'],
            'network' => ['required', 'string', 'max:32'],
            'mode' => ['required', 'string', 'max:32'],
            'supply' => ['required', 'numeric', 'gt:0'],
            'decimals' => ['nullable', 'integer', 'between:0,18'],
            'links' => ['nullable', 'array'],
            'authorities' => ['nullable', 'array'],
            'allocations' => ['required', 'array', 'min:1'],
            'allocations.*.name' => ['required', 'string', 'max:80'],
            'allocations.*.percentage' => ['required', 'numeric', 'gt:0'],
            'allocations.*.vesting' => ['nullable', 'array'],
        ]);

        try {
            return response()->json(['data' => $this->launchpad->createProject($request->user(), $payload)], 201);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function sandbox(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'name' => ['required', 'string', 'min:2', 'max:80'],
            'symbol' => ['required', 'regex:/^[A-Z][A-Z0-9]{1,11}$/'],
            'network' => ['required', 'string', 'max:32'],
            'mode' => ['required', 'in:SANDBOX'],
            'supply' => ['required', 'numeric', 'gt:0'],
            'decimals' => ['nullable', 'integer', 'between:0,18'],
            'allocations' => ['required', 'array', 'min:1'],
            'allocations.*.name' => ['required', 'string', 'max:80'],
            'allocations.*.percentage' => ['required', 'numeric', 'gt:0'],
        ]);
        try {
            return response()->json(['data' => $this->launchpad->sandboxPreview($request->user(), $payload)]);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function tokenFactoryPreview(Request $request): JsonResponse
    {
        $payload = $request->validate([
            'payer' => ['required', 'string', 'max:64'],
            'mint' => ['required', 'string', 'max:64'],
            'destination' => ['required', 'string', 'max:64'],
            'mint_authority' => ['required', 'string', 'max:64'],
            'freeze_authority' => ['nullable', 'string', 'max:64'],
            'mint_rent_lamports' => ['required', 'integer', 'min:1'],
            'recent_blockhash' => ['required', 'string', 'max:64'],
            'supply' => ['required', 'numeric', 'gt:0'],
            'decimals' => ['nullable', 'integer', 'between:0,9'],
            'metadata_uri' => ['nullable', 'url', 'max:200'],
            'allocations' => ['required', 'array', 'min:1'],
            'allocations.*.name' => ['required', 'string', 'max:80'],
            'allocations.*.percentage' => ['required', 'numeric', 'gt:0'],
        ]);

        try {
            return response()->json(['data' => $this->launchpad->tokenFactoryPreview($request->user(), $payload)]);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function launch(Request $request, ExaLaunchProject $project): JsonResponse
    {
        $payload = $request->validate([
            'provider' => ['required', 'string', 'max:80'],
            'configuration' => ['nullable', 'array'],
        ]);
        $payload['idempotency_key'] = (string) $request->header('Idempotency-Key');
        try {
            return response()->json(['data' => $this->launchpad->requestLaunch($request->user(), $project, $payload)], 202);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function listingReadiness(Request $request, ExaLaunchProject $project): JsonResponse
    {
        if ((int) $project->owner_user_id !== (int) $request->user()->id) {
            abort(404);
        }
        $token = $project->token()->first();
        $application = ListingApplication::query()
            ->whereJsonContains('project_information', ['exa_launch_project_public_id' => $project->public_id])
            ->latest()
            ->first();

        return response()->json(['data' => [
            'project_public_id' => $project->public_id,
            'token_mint_address' => $token?->mint_address,
            'readiness' => [
                'token_identity' => $token !== null,
                'mint_verified' => $token?->mint_address !== null,
                'tokenomics' => $token !== null,
                'security_evidence' => false,
                'liquidity_evidence' => false,
                'external_distribution' => false,
            ],
            'existing_application' => $application ? [
                'reference' => $application->reference,
                'application_status' => $application->application_status,
                'integration_status' => $application->integration_status,
            ] : null,
            'handoff' => 'Use the existing Listing Platform application workflow. No application is created automatically.',
        ]]);
    }
}
