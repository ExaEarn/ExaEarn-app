<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\ExaLaunchProject;
use App\Services\ExaLaunchDistributionService;
use App\Services\ExaLaunchDistributionSyncService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

class ExaLaunchDistributionController extends Controller
{
    public function __construct(
        private readonly ExaLaunchDistributionService $distribution,
        private readonly ExaLaunchDistributionSyncService $sync,
    )
    {
    }

    public function providers(): JsonResponse
    {
        return response()->json(['data' => $this->distribution->providers()]);
    }

    public function index(Request $request, ExaLaunchProject $project): JsonResponse
    {
        return response()->json(['data' => $this->distribution->records($request->user(), $project)]);
    }

    public function requestVerification(Request $request, ExaLaunchProject $project, string $provider): JsonResponse
    {
        if ((int) $project->owner_user_id !== (int) $request->user()->id) {
            abort(404);
        }
        $payload = $request->validate([
            'status' => ['required', 'string', 'max:32'],
            'external_url' => ['nullable', 'url', 'max:2048'],
            'evidence' => ['nullable', 'array'],
        ]);
        try {
            return response()->json([
                'data' => $this->distribution->requestVerification($request->user(), $project, $provider, $payload),
            ], 202);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }

    public function sync(Request $request, ExaLaunchProject $project, string $provider): JsonResponse
    {
        try {
            return response()->json([
                'data' => $this->sync->sync($request->user(), $project, $provider),
            ]);
        } catch (RuntimeException $exception) {
            return response()->json(['message' => $exception->getMessage()], 422);
        }
    }
}
