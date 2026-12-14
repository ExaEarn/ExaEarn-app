<?php

declare(strict_types=1);

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use App\Models\AdminLog;
use App\Models\ExaLaunchDistributionProvider;
use App\Models\ExaLaunchDistributionRecord;
use App\Models\ExaLaunchDistributionVerification;
use App\Models\ExaLaunchLaunch;
use App\Models\ExaLaunchProject;
use App\Models\ExaLaunchToken;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class ExaLaunchAdminController extends Controller
{
    public function overview(): JsonResponse
    {
        $providers = ExaLaunchDistributionProvider::query()->get();
        $records = ExaLaunchDistributionRecord::query()->get();

        return response()->json(['data' => [
            'metrics' => [
                'total_projects' => ExaLaunchProject::query()->count(),
                'total_tokens' => ExaLaunchToken::query()->count(),
                'deployed_tokens' => ExaLaunchToken::query()->whereNotNull('mint_address')->count(),
                'active_launches' => ExaLaunchLaunch::query()->whereIn('status', ['SUBMITTED', 'CONFIRMING', 'FINALIZED', 'COMPLETED'])->count(),
                'pending_deployments' => ExaLaunchLaunch::query()->whereIn('status', ['DRAFT', 'VALIDATED', 'QUOTED', 'AUTHORIZED', 'BUILDING', 'SIMULATING', 'READY_FOR_SIGNING', 'SIGNED'])->count(),
                'failed_deployments' => ExaLaunchLaunch::query()->where('status', 'FAILED')->count(),
                'providers_registered' => $providers->count(),
                'providers_connection_verified' => $providers->where('integration_status', 'CONNECTION_VERIFIED')->count(),
                'providers_credentials_required' => $providers->where('integration_status', 'CREDENTIALS_REQUIRED')->count(),
                'providers_manual_verification' => $providers->where('integration_status', 'MANUAL_VERIFICATION_REQUIRED')->count(),
                'tokens_detected' => $records->whereIn('token_visibility_status', ['TOKEN_DETECTED', 'MARKET_DETECTED', 'TRADING_AVAILABLE', 'ATTRIBUTION_VERIFIED'])->count(),
                'markets_detected' => $records->whereIn('token_visibility_status', ['MARKET_DETECTED', 'TRADING_AVAILABLE', 'ATTRIBUTION_VERIFIED'])->count(),
                'trading_routes_verified' => $records->where('token_visibility_status', 'TRADING_AVAILABLE')->count(),
                'pending_verifications' => ExaLaunchDistributionVerification::query()->where('status', 'PENDING')->count(),
                'stale_verifications' => $records->whereNull('last_checked_at')->count(),
            ],
            'queues' => [
                'pending_deployments' => ExaLaunchLaunch::query()->whereIn('status', ['DRAFT', 'VALIDATED', 'QUOTED', 'AUTHORIZED', 'BUILDING', 'SIMULATING', 'READY_FOR_SIGNING', 'SIGNED'])->latest()->limit(10)->get(['id', 'public_id', 'project_id', 'provider', 'status', 'created_at']),
                'pending_verifications' => ExaLaunchDistributionVerification::query()->where('status', 'PENDING')->with(['record.project', 'record.provider', 'requester:id,name,email'])->latest()->limit(10)->get(),
                'failed_deployments' => ExaLaunchLaunch::query()->where('status', 'FAILED')->latest()->limit(10)->get(['id', 'public_id', 'project_id', 'provider', 'status', 'created_at']),
            ],
            'capability_states' => [
                'deployment' => (bool) config('exalaunch.deployment_enabled', false) ? 'AVAILABLE' : 'SIGNING_BLOCKED',
                'sandbox' => (bool) config('exalaunch.sandbox_enabled', true) ? 'AVAILABLE' : 'DISABLED',
                'distribution_auto_sync' => (bool) config('exalaunch.distribution.auto_sync_enabled', false) ? 'AVAILABLE' : 'DISABLED',
                'raydium' => 'SECURITY_REVIEW_REQUIRED',
                'meteora' => 'SECURITY_REVIEW_REQUIRED',
                'solscan_api_indexing' => trim((string) config('exalaunch.distribution.solscan_api_key', '')) !== '' ? 'CONFIGURED' : 'CREDENTIALS_REQUIRED',
            ],
        ]]);
    }

    public function capabilities(): JsonResponse
    {
        return response()->json(['data' => [
            ['name' => 'Token Factory', 'state' => (bool) config('exalaunch.sandbox_enabled', true) ? 'SIMULATION_ONLY' : 'DISABLED', 'evidence' => 'Unsigned preview is available; no mainnet execution is enabled.'],
            ['name' => 'Deployment', 'state' => (bool) config('exalaunch.deployment_enabled', false) ? 'AVAILABLE' : 'SIGNING_BLOCKED', 'evidence' => 'EXALAUNCH_DEPLOYMENT_ENABLED is disabled.'],
            ['name' => 'DEX Screener', 'state' => 'READ_ONLY_OPERATIONAL', 'evidence' => 'Exact-mint public read-only integration is implemented.'],
            ['name' => 'Jupiter', 'state' => 'READ_ONLY_OPERATIONAL', 'evidence' => 'Exact-mint token lookup and quote checks are implemented.'],
            ['name' => 'GeckoTerminal', 'state' => 'READ_ONLY_OPERATIONAL', 'evidence' => 'Exact-mint public read-only integration is implemented.'],
            ['name' => 'Solscan blockchain verification', 'state' => 'READ_ONLY_OPERATIONAL', 'evidence' => 'Solana RPC verification is implemented independently of Solscan API indexing.'],
            ['name' => 'Birdeye', 'state' => 'CREDENTIALS_REQUIRED', 'evidence' => 'A provider API key is required.'],
            ['name' => 'Raydium LaunchLab', 'state' => 'SECURITY_REVIEW_REQUIRED', 'evidence' => 'Protocol registry is present; executable integration remains gated.'],
            ['name' => 'Meteora DBC', 'state' => 'SECURITY_REVIEW_REQUIRED', 'evidence' => 'Protocol registry is present; executable integration remains gated.'],
            ['name' => 'External listing submission', 'state' => 'EXTERNAL_APPROVAL_REQUIRED', 'evidence' => 'No provider application or approval is assumed.'],
        ]]);
    }

    public function tokens(Request $request): JsonResponse
    {
        $query = ExaLaunchToken::query()->with(['project.owner:id,name,email']);
        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function ($builder) use ($search): void {
                $builder->where('mint_address', $search)
                    ->orWhere('name', 'ilike', '%' . $search . '%')
                    ->orWhere('symbol', 'ilike', '%' . $search . '%');
            });
        }
        if ($status = $request->query('status')) {
            $query->where('status', strtoupper((string) $status));
        }

        return response()->json(['data' => $query->latest()->paginate((int) $request->integer('per_page', 25))->withQueryString()]);
    }

    public function deployments(Request $request): JsonResponse
    {
        $query = ExaLaunchLaunch::query()->with(['project.owner:id,name,email', 'token']);
        if ($status = $request->query('status')) {
            $query->where('status', strtoupper((string) $status));
        }
        return response()->json(['data' => $query->latest()->paginate((int) $request->integer('per_page', 25))->withQueryString()]);
    }

    public function launches(Request $request): JsonResponse
    {
        return $this->deployments($request);
    }

    public function projects(Request $request): JsonResponse
    {
        $query = ExaLaunchProject::query()->with(['owner:id,name,email', 'token']);
        if ($search = trim((string) $request->query('search', ''))) {
            $query->where('name', 'ilike', '%' . $search . '%')->orWhere('slug', 'ilike', '%' . $search . '%');
        }
        return response()->json(['data' => $query->latest()->paginate((int) $request->integer('per_page', 25))->withQueryString()]);
    }

    public function providers(): JsonResponse
    {
        return response()->json(['data' => ExaLaunchDistributionProvider::query()->orderBy('category')->orderBy('name')->get()]);
    }

    public function verifications(Request $request): JsonResponse
    {
        $query = ExaLaunchDistributionVerification::query()
            ->with(['record.project', 'record.provider', 'requester:id,name,email']);
        if ($status = $request->query('status')) {
            $query->where('status', strtoupper((string) $status));
        }
        return response()->json(['data' => $query->latest()->paginate((int) $request->integer('per_page', 25))->withQueryString()]);
    }

    public function reviewVerification(Request $request, ExaLaunchDistributionVerification $verification): JsonResponse
    {
        $admin = $this->admin($request);
        $validated = $request->validate([
            'decision' => ['required', Rule::in(['APPROVED', 'REJECTED', 'ESCALATED'])],
            'reason' => ['required', 'string', 'min:12', 'max:1000'],
        ]);
        abort_if($verification->status !== 'PENDING', 409, 'Only pending verification requests can be reviewed.');

        DB::transaction(function () use ($admin, $request, $verification, $validated): void {
            $before = ['status' => $verification->status];
            $verification->update([
                'status' => $validated['decision'],
                'review_reason' => $validated['reason'],
                'reviewed_by' => $admin->id,
                'reviewed_at' => now(),
            ]);
            if ($validated['decision'] === 'APPROVED') {
                $verification->record()->update([
                    'status' => $verification->requested_status,
                    'external_url' => $verification->external_url,
                    'verification_evidence' => $verification->evidence,
                    'last_verified_at' => now(),
                ]);
            }
            $this->audit($admin, $request, 'exalaunch.distribution.verification.reviewed', $verification, $before, [
                'status' => $verification->status,
                'reason' => $validated['reason'],
            ]);
        });

        return response()->json(['data' => $verification->fresh(['record.project', 'record.provider'])]);
    }

    public function scheduler(): JsonResponse
    {
        return response()->json(['data' => [
            'name' => 'exalaunch-distribution-verification',
            'expected_interval' => '5 minutes',
            'registered' => true,
            'enabled' => (bool) config('exalaunch.distribution.auto_sync_enabled', false),
            'overlap_protection' => true,
            'single_server' => true,
            'worker_execution_observed' => false,
            'last_actual_execution' => null,
            'next_scheduled_execution' => null,
            'note' => 'Schedule registration does not prove a production scheduler or queue worker is running.',
        ]]);
    }

    private function admin(Request $request): Admin
    {
        $admin = $request->user();
        abort_unless($admin instanceof Admin, 403);
        return $admin;
    }

    private function audit(Admin $admin, Request $request, string $action, ExaLaunchDistributionVerification $verification, array $before, array $after): void
    {
        AdminLog::query()->create([
            'admin_id' => $admin->id,
            'action' => $action,
            'data' => [
                'target_type' => ExaLaunchDistributionVerification::class,
                'target_id' => $verification->id,
                'before' => $before,
                'after' => $after,
                'correlation_id' => $request->header('X-Correlation-ID'),
                'ip_address' => $request->ip(),
            ],
        ]);
    }
}
