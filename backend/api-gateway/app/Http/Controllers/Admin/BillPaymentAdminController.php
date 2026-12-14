<?php

declare(strict_types=1);

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Jobs\ReconcileBillPayments;
use App\Models\Admin;
use App\Models\BillPaymentAuditLog;
use App\Models\BillPaymentProvider;
use App\Models\BillPaymentReconciliationRun;
use App\Models\BillPaymentTransaction;
use App\Services\BillPayments\BillPaymentReadinessService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class BillPaymentAdminController extends Controller
{
    public function readiness(BillPaymentReadinessService $readiness): JsonResponse
    {
        return response()->json(['data' => $readiness->evaluate()]);
    }

    public function providers(): JsonResponse
    {
        return response()->json([
            'data' => BillPaymentProvider::query()
                ->latest('updated_at')
                ->get()
                ->map(fn (BillPaymentProvider $provider): array => $this->providerPayload($provider)),
        ]);
    }

    public function storeProvider(Request $request): JsonResponse
    {
        $admin = $this->admin($request);
        $validated = $request->validate([
            'provider_code' => ['required', 'string', 'max:64', 'regex:/^[a-z0-9][a-z0-9_-]*$/'],
            'display_name' => ['required', 'string', 'max:120'],
            'country_code' => ['required', 'string', 'size:2', 'in:NG'],
            'currency' => ['required', 'string', 'max:8', 'in:NGN'],
            'categories' => ['required', 'array', 'min:1'],
            'categories.*' => ['required', 'string', Rule::in($this->categoryCodes())],
            'capabilities' => ['nullable', 'array'],
            'capabilities.*' => ['string', 'max:80'],
            'credential_reference' => ['nullable', 'string', 'max:160', 'regex:/^(arn:aws:secretsmanager:|secret:\/\/|vault:\/\/|env:\/\/)/'],
        ]);

        abort_if(BillPaymentProvider::query()
            ->where('provider_code', strtolower($validated['provider_code']))
            ->where('country_code', strtoupper($validated['country_code']))
            ->where('currency', strtoupper($validated['currency']))
            ->exists(), 409, 'A provider is already registered for this country and currency.');

        $provider = DB::transaction(function () use ($admin, $validated, $request): BillPaymentProvider {
            $provider = BillPaymentProvider::query()->create([
                'provider_code' => strtolower($validated['provider_code']),
                'display_name' => $validated['display_name'],
                'country_code' => strtoupper($validated['country_code']),
                'currency' => strtoupper($validated['currency']),
                'status' => 'CONFIGURATION_REQUIRED',
                'categories' => array_values(array_unique($validated['categories'])),
                'capabilities' => $validated['capabilities'] ?? [],
                'credential_reference' => $validated['credential_reference'] ?? null,
                'execution_enabled' => false,
                'created_by_admin_id' => $admin->id,
                'metadata' => [],
            ]);

            $this->audit($admin, $request, 'provider.registered', 'provider', (string) $provider->id, null, [
                'provider_code' => $provider->provider_code,
                'country_code' => $provider->country_code,
                'currency' => $provider->currency,
                'status' => $provider->status,
                'execution_enabled' => false,
            ]);

            return $provider;
        });

        return response()->json(['data' => $this->providerPayload($provider)], 201);
    }

    public function updateProvider(Request $request, int $providerId): JsonResponse
    {
        $admin = $this->admin($request);
        $provider = BillPaymentProvider::query()->findOrFail($providerId);
        $validated = $request->validate([
            'display_name' => ['sometimes', 'required', 'string', 'max:120'],
            'categories' => ['sometimes', 'required', 'array', 'min:1'],
            'categories.*' => ['required', 'string', Rule::in($this->categoryCodes())],
            'capabilities' => ['sometimes', 'nullable', 'array'],
            'capabilities.*' => ['string', 'max:80'],
            'credential_reference' => ['sometimes', 'nullable', 'string', 'max:160', 'regex:/^(arn:aws:secretsmanager:|secret:\/\/|vault:\/\/|env:\/\/)/'],
            'status' => ['sometimes', Rule::in(['CONFIGURATION_REQUIRED', 'SUSPENDED'])],
        ]);

        $before = [
            'display_name' => $provider->display_name,
            'categories' => $provider->categories,
            'capabilities' => $provider->capabilities,
            'status' => $provider->status,
            'execution_enabled' => $provider->execution_enabled,
            'credential_configured' => $provider->credential_reference !== null,
        ];

        DB::transaction(function () use ($admin, $provider, $validated, $request, $before): void {
            $provider->fill($validated);
            $provider->execution_enabled = false;
            if (($validated['status'] ?? null) === 'CONFIGURATION_REQUIRED') {
                $provider->status = 'CONFIGURATION_REQUIRED';
            }
            $provider->save();

            $this->audit($admin, $request, 'provider.configuration_updated', 'provider', (string) $provider->id, $before, [
                'provider_code' => $provider->provider_code,
                'status' => $provider->status,
                'execution_enabled' => false,
                'credential_configured' => $provider->credential_reference !== null,
            ]);
        });

        return response()->json(['data' => $this->providerPayload($provider->fresh())]);
    }

    public function suspendProvider(Request $request, int $providerId): JsonResponse
    {
        $admin = $this->admin($request);
        $validated = $request->validate(['reason' => ['required', 'string', 'min:8', 'max:1000']]);
        $provider = BillPaymentProvider::query()->findOrFail($providerId);
        $before = ['status' => $provider->status, 'execution_enabled' => $provider->execution_enabled];

        DB::transaction(function () use ($admin, $provider, $validated, $request, $before): void {
            $provider->forceFill(['status' => 'SUSPENDED', 'execution_enabled' => false])->save();
            $this->audit($admin, $request, 'provider.suspended', 'provider', (string) $provider->id, $before, [
                'provider_code' => $provider->provider_code,
                'status' => 'SUSPENDED',
                'execution_enabled' => false,
                'reason' => $validated['reason'],
            ]);
        });

        return response()->json(['data' => $this->providerPayload($provider->fresh())]);
    }

    public function transactions(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['nullable', 'string', 'max:32'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);
        $query = BillPaymentTransaction::query()->latest('created_at');
        if (! empty($validated['status'])) {
            $query->where('status', strtoupper($validated['status']));
        }

        return response()->json(['data' => $query->paginate((int) ($validated['per_page'] ?? 50))]);
    }

    public function reconciliationRuns(Request $request): JsonResponse
    {
        $validated = $request->validate(['per_page' => ['sometimes', 'integer', 'min:1', 'max:100']]);

        return response()->json([
            'data' => BillPaymentReconciliationRun::query()
                ->with('items')
                ->latest('created_at')
                ->paginate((int) ($validated['per_page'] ?? 50)),
        ]);
    }

    public function startReconciliation(Request $request): JsonResponse
    {
        $admin = $this->admin($request);
        $run = BillPaymentReconciliationRun::query()->create([
            'run_uuid' => (string) Str::uuid(),
            'status' => 'QUEUED',
            'initiated_by_type' => 'admin',
            'initiated_by_id' => $admin->id,
            'summary' => [],
        ]);

        $this->audit($admin, $request, 'reconciliation.queued', 'reconciliation_run', $run->run_uuid, null, [
            'status' => $run->status,
        ]);

        ReconcileBillPayments::dispatch($run->run_uuid);

        return response()->json(['data' => $run->fresh()], 202);
    }

    public function auditLogs(Request $request): JsonResponse
    {
        $validated = $request->validate(['per_page' => ['sometimes', 'integer', 'min:1', 'max:100']]);

        return response()->json([
            'data' => BillPaymentAuditLog::query()
                ->latest('created_at')
                ->paginate((int) ($validated['per_page'] ?? 50)),
        ]);
    }

    private function providerPayload(BillPaymentProvider $provider): array
    {
        return [
            'id' => $provider->id,
            'provider_code' => $provider->provider_code,
            'display_name' => $provider->display_name,
            'country_code' => $provider->country_code,
            'currency' => $provider->currency,
            'status' => $provider->status,
            'categories' => $provider->categories ?? [],
            'capabilities' => $provider->capabilities ?? [],
            'credential_configured' => $provider->credential_reference !== null,
            'execution_enabled' => false,
            'last_health_checked_at' => $provider->last_health_checked_at,
            'updated_at' => $provider->updated_at,
        ];
    }

    private function categoryCodes(): array
    {
        return collect(config('bill_payments.categories', []))->pluck('code')->all();
    }

    private function admin(Request $request): Admin
    {
        $admin = $request->user();
        abort_unless($admin instanceof Admin, 403);

        return $admin;
    }

    private function audit(
        Admin $admin,
        Request $request,
        string $action,
        string $entityType,
        string $entityId,
        ?array $before,
        ?array $after,
    ): void {
        BillPaymentAuditLog::query()->create([
            'actor_type' => 'admin',
            'actor_id' => $admin->id,
            'action' => $action,
            'entity_type' => $entityType,
            'entity_id' => $entityId,
            'before_state' => $before,
            'after_state' => $after,
            'request_id' => $request->header('X-Request-ID'),
        ]);
    }
}
