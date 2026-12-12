<?php

declare(strict_types=1);

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use App\Models\PaymentMethodRegistry;
use App\Services\AdminAuditService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class PaymentMethodRegistryAdminController extends Controller
{
    private const MODES = ['p2p', 'express', 'block_trade'];
    private const STATUSES = ['DISABLED', 'PENDING_APPROVAL', 'TEMPORARILY_UNAVAILABLE', 'RESTRICTED', 'ACTIVE'];

    public function __construct(private readonly AdminAuditService $audit)
    {
    }

    public function index(): JsonResponse
    {
        return response()->json([
            'data' => PaymentMethodRegistry::query()
                ->orderBy('provider_name')
                ->orderBy('method_type')
                ->get()
                ->map(fn (PaymentMethodRegistry $method) => $this->recordData($method)),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $admin = $this->admin($request);
        $payload = $this->validatedConfiguration($request);
        $method = PaymentMethodRegistry::query()->create($payload + [
            'status' => 'PENDING_APPROVAL',
            'provider_approval_status' => 'PENDING',
            'created_by_admin_id' => $admin->id,
            'last_modified_by_admin_id' => $admin->id,
        ]);

        $this->audit->log($admin, 'payment_methods.registry_created', [
            'registry_id' => $method->id,
            'method_type' => $method->method_type,
        ], $request);

        return response()->json(['data' => $this->recordData($method)], 201);
    }

    public function update(Request $request, int $registryId): JsonResponse
    {
        $method = PaymentMethodRegistry::query()->findOrFail($registryId);
        abort_unless(
            $method->status !== 'ACTIVE' && $method->provider_approval_status !== 'APPROVED',
            409,
            'Approved provider configuration is immutable. Create a new payment method entry instead.'
        );

        $admin = $this->admin($request);
        $payload = $this->validatedConfiguration($request, true);
        $method->fill($payload + [
            'status' => 'PENDING_APPROVAL',
            'provider_approval_status' => 'PENDING',
            'provider_approval_reference' => null,
            'approved_by_admin_id' => null,
            'reviewed_by_admin_id' => null,
            'approved_at' => null,
            'last_modified_by_admin_id' => $admin->id,
        ])->save();

        $this->audit->log($admin, 'payment_methods.registry_updated', [
            'registry_id' => $method->id,
            'method_type' => $method->method_type,
        ], $request);

        return response()->json(['data' => $this->recordData($method->fresh())]);
    }

    public function approve(Request $request, int $registryId): JsonResponse
    {
        $payload = $request->validate([
            'approved' => ['required', 'accepted'],
            'reviewReference' => ['required', 'string', 'min:3', 'max:160'],
        ]);
        $admin = $this->admin($request);
        $method = PaymentMethodRegistry::query()->findOrFail($registryId);

        abort_unless($method->provider_approval_status === 'PENDING', 409, 'Only pending provider approvals can be reviewed.');
        abort_unless(
            (int) ($method->last_modified_by_admin_id ?? $method->created_by_admin_id) !== (int) $admin->id,
            403,
            'The provider configuration author cannot approve it.'
        );

        $method->update([
            'provider_approval_status' => 'APPROVED',
            'provider_approval_reference' => $payload['reviewReference'],
            'approved_by_admin_id' => $admin->id,
            'reviewed_by_admin_id' => $admin->id,
            'approved_at' => now(),
        ]);

        $this->audit->log($admin, 'payment_methods.provider_approved', [
            'registry_id' => $method->id,
            'method_type' => $method->method_type,
            'review_reference' => $payload['reviewReference'],
            'author_admin_id' => $method->created_by_admin_id,
        ], $request);

        return response()->json(['data' => $this->recordData($method->fresh())]);
    }

    public function reject(Request $request, int $registryId): JsonResponse
    {
        $payload = $request->validate([
            'reviewReference' => ['required', 'string', 'min:3', 'max:160'],
        ]);
        $admin = $this->admin($request);
        $method = PaymentMethodRegistry::query()->findOrFail($registryId);

        abort_unless($method->provider_approval_status === 'PENDING', 409, 'Only pending provider approvals can be reviewed.');
        abort_unless(
            (int) ($method->last_modified_by_admin_id ?? $method->created_by_admin_id) !== (int) $admin->id,
            403,
            'The provider configuration author cannot reject their own submission.'
        );

        $method->update([
            'status' => 'RESTRICTED',
            'provider_approval_status' => 'REJECTED',
            'provider_approval_reference' => $payload['reviewReference'],
            'reviewed_by_admin_id' => $admin->id,
        ]);

        $this->audit->log($admin, 'payment_methods.provider_rejected', [
            'registry_id' => $method->id,
            'method_type' => $method->method_type,
            'review_reference' => $payload['reviewReference'],
            'author_admin_id' => $method->created_by_admin_id,
        ], $request);

        return response()->json(['data' => $this->recordData($method->fresh())]);
    }

    public function setStatus(Request $request, int $registryId): JsonResponse
    {
        $payload = $request->validate([
            'status' => ['required', Rule::in(self::STATUSES)],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);
        $admin = $this->admin($request);
        $method = PaymentMethodRegistry::query()->findOrFail($registryId);

        if ($payload['status'] === 'ACTIVE') {
            abort_unless(
                $method->provider_approval_status === 'APPROVED'
                    && $method->provider_approval_reference !== null
                    && count($method->countries ?? []) > 0
                    && count($method->currencies ?? []) > 0
                    && count($method->supported_modes ?? []) > 0
                    && count($method->capabilities ?? []) > 0,
                409,
                'Provider approval and complete country, currency, mode, and capability details are required before activation.'
            );
        }

        $method->update([
            'status' => $payload['status'],
            'activated_by_admin_id' => $payload['status'] === 'ACTIVE' ? $admin->id : $method->activated_by_admin_id,
        ]);

        $this->audit->log($admin, 'payment_methods.registry_status_changed', [
            'registry_id' => $method->id,
            'method_type' => $method->method_type,
            'status' => $payload['status'],
            'reason' => $payload['reason'],
            'provider_approval_status' => $method->provider_approval_status,
        ], $request);

        return response()->json(['data' => $this->recordData($method->fresh())]);
    }

    private function validatedConfiguration(Request $request, bool $partial = false): array
    {
        $required = $partial ? 'sometimes' : 'required';
        $methodTypeUnique = Rule::unique('payment_method_registry', 'method_type');
        if ($partial) {
            $methodTypeUnique->ignore($request->route('registryId'));
        }

        $payload = $request->validate([
            'methodType' => [$required, 'string', 'max:64', $methodTypeUnique],
            'providerName' => [$required, 'string', 'max:120'],
            'displayName' => [$required, 'string', 'max:120'],
            'logoUrl' => ['nullable', 'url', 'max:2048'],
            'countries' => [$required, 'array'],
            'countries.*' => ['string', 'regex:/^[A-Za-z]{2,3}$/', 'max:8'],
            'currencies' => [$required, 'array'],
            'currencies.*' => ['string', 'regex:/^[A-Za-z0-9]{3,16}$/', 'max:16'],
            'supportedModes' => [$required, 'array'],
            'supportedModes.*' => ['string', Rule::in(self::MODES)],
            'capabilities' => [$required, 'array'],
            'requirements' => ['sometimes', 'array'],
            'limits' => ['sometimes', 'array'],
            'fees' => ['sometimes', 'array'],
        ]);

        $normalized = [];
        foreach ([
            'methodType' => 'method_type',
            'providerName' => 'provider_name',
            'displayName' => 'display_name',
            'logoUrl' => 'logo_url',
            'supportedModes' => 'supported_modes',
        ] as $input => $column) {
            if (array_key_exists($input, $payload)) {
                $normalized[$column] = $payload[$input];
            }
        }

        foreach (['countries', 'currencies', 'capabilities', 'requirements', 'limits', 'fees'] as $field) {
            if (array_key_exists($field, $payload)) {
                $normalized[$field] = in_array($field, ['countries', 'currencies'], true)
                    ? array_map('strtoupper', $payload[$field])
                    : $payload[$field];
            }
        }

        return $normalized;
    }

    private function recordData(PaymentMethodRegistry $method): array
    {
        return [
            'id' => $method->id,
            'methodType' => $method->method_type,
            'providerName' => $method->provider_name,
            'displayName' => $method->display_name,
            'logoUrl' => $method->logo_url,
            'countries' => $method->countries ?? [],
            'currencies' => $method->currencies ?? [],
            'supportedModes' => $method->supported_modes ?? [],
            'capabilities' => $method->capabilities ?? [],
            'requirements' => $method->requirements ?? [],
            'limits' => $method->limits ?? [],
            'fees' => $method->fees ?? [],
            'status' => $method->status,
            'providerApprovalStatus' => $method->provider_approval_status,
            'providerApprovalReference' => $method->provider_approval_reference,
            'createdByAdminId' => $method->created_by_admin_id,
            'lastModifiedByAdminId' => $method->last_modified_by_admin_id,
            'approvedByAdminId' => $method->approved_by_admin_id,
            'reviewedByAdminId' => $method->reviewed_by_admin_id,
            'approvedAt' => $method->approved_at?->toISOString(),
            'activatedByAdminId' => $method->activated_by_admin_id,
        ];
    }

    private function admin(Request $request): Admin
    {
        $admin = $request->user();
        abort_unless($admin instanceof Admin, 403, 'Admin credentials required.');

        return $admin;
    }
}
