<?php

declare(strict_types=1);

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use App\Models\PublicStatusIncident;
use App\Models\PublicStatusIncidentUpdate;
use App\Models\PublicStatusMaintenance;
use App\Services\PublicStatusAlertService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class PublicStatusManagementController extends Controller
{
    private const COMPONENTS = ['website', 'web_app', 'mobile_api', 'authentication', 'wallets', 'deposits', 'withdrawals', 'trading', 'p2p', 'gift_cards', 'exapay', 'notifications', 'developer_api'];

    public function index(): JsonResponse
    {
        return response()->json(['data' => [
            'incidents' => PublicStatusIncident::query()->with('updates')->latest('started_at')->limit(100)->get(),
            'maintenance' => PublicStatusMaintenance::query()->latest('starts_at')->limit(100)->get(),
            'latest_checks' => \App\Models\PublicStatusCheck::query()->whereIn('id', function ($query) {
                $query->selectRaw('MAX(id)')->from('public_status_checks')->groupBy('component_key');
            })->get()->map(function (\App\Models\PublicStatusCheck $check): \App\Models\PublicStatusCheck {
                $check->setAttribute('is_fresh', $check->checked_at->greaterThanOrEqualTo(now()->subSeconds(max(30, (int) config('status.fresh_seconds', 300)))));
                return $check;
            }),
        ]]);
    }

    public function createIncident(Request $request): JsonResponse
    {
        $this->assertPermission($request, 'operations.config.manage');
        $data = $request->validate([
            'title' => ['required', 'string', 'max:180', 'not_regex:/[\r\n]/'], 'summary' => ['required', 'string', 'max:4000'],
            'severity' => ['required', Rule::in(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])],
            'status' => ['required', Rule::in(['INVESTIGATING', 'IDENTIFIED', 'MONITORING', 'RESOLVED'])],
            'components' => ['required', 'array', 'min:1', 'max:13'], 'components.*' => ['required', Rule::in(self::COMPONENTS)],
            'started_at' => ['required', 'date'], 'update' => ['required', 'string', 'min:8', 'max:4000'], 'publish' => ['sometimes', 'boolean'],
        ]);
        $admin = $request->user();
        $incident = PublicStatusIncident::query()->create([
            'incident_uuid' => (string) Str::uuid(), 'slug' => Str::slug($data['title']).'-'.Str::lower(Str::random(6)),
            'title' => $data['title'], 'summary' => $data['summary'], 'severity' => $data['severity'],
            'status' => $data['status'], 'components' => array_values(array_unique($data['components'])),
            'started_at' => $data['started_at'], 'resolved_at' => $data['status'] === 'RESOLVED' ? now() : null,
            'published_at' => ($data['publish'] ?? false) ? now() : null,
            'created_by_admin_id' => $admin instanceof Admin ? $admin->id : null,
            'updated_by_admin_id' => $admin instanceof Admin ? $admin->id : null,
        ]);
        $incident->updates()->create(['status' => $incident->status, 'message' => $data['update']]);
        if ($incident->published_at) app(PublicStatusAlertService::class)->notify('incident:'.$incident->incident_uuid.':created', 'Incident: '.$incident->title, $data['update'], '/status/incidents/'.$incident->slug);
        return response()->json(['data' => $incident->load('updates')], 201);
    }

    public function updateIncident(Request $request, PublicStatusIncident $incident): JsonResponse
    {
        $this->assertPermission($request, 'operations.config.manage');
        $data = $request->validate([
            'status' => ['required', Rule::in(['INVESTIGATING', 'IDENTIFIED', 'MONITORING', 'RESOLVED'])],
            'update' => ['required', 'string', 'min:8', 'max:4000'], 'publish' => ['sometimes', 'boolean'],
        ]);
        $incident->forceFill([
            'status' => $data['status'], 'resolved_at' => $data['status'] === 'RESOLVED' ? ($incident->resolved_at ?? now()) : null,
            'published_at' => ($data['publish'] ?? false) ? ($incident->published_at ?? now()) : $incident->published_at,
            'updated_by_admin_id' => $request->user() instanceof Admin ? $request->user()->id : null,
        ])->save();
        $update = $incident->updates()->create(['status' => $incident->status, 'message' => $data['update']]);
        if ($incident->published_at) app(PublicStatusAlertService::class)->notify('incident-update:'.$update->id, 'Incident update: '.$incident->title, $data['update'], '/status/incidents/'.$incident->slug);
        return response()->json(['data' => $incident->fresh()->load('updates')]);
    }

    public function createMaintenance(Request $request): JsonResponse
    {
        $this->assertPermission($request, 'operations.config.manage');
        $data = $request->validate([
            'title' => ['required', 'string', 'max:180', 'not_regex:/[\r\n]/'], 'summary' => ['required', 'string', 'max:4000'],
            'components' => ['required', 'array', 'min:1', 'max:13'], 'components.*' => ['required', Rule::in(self::COMPONENTS)],
            'starts_at' => ['required', 'date', 'after:now'], 'ends_at' => ['required', 'date', 'after:starts_at'],
        ]);
        $maintenance = PublicStatusMaintenance::query()->create([
            ...$data, 'maintenance_uuid' => (string) Str::uuid(), 'components' => array_values(array_unique($data['components'])),
            'published_at' => now(), 'created_by_admin_id' => $request->user() instanceof Admin ? $request->user()->id : null,
        ]);
        app(PublicStatusAlertService::class)->notify('maintenance:'.$maintenance->maintenance_uuid, 'Scheduled maintenance: '.$maintenance->title, $maintenance->summary);
        return response()->json(['data' => $maintenance], 201);
    }

    public function updateMaintenance(Request $request, PublicStatusMaintenance $maintenance): JsonResponse
    {
        $this->assertPermission($request, 'operations.config.manage');
        $data = $request->validate([
            'title' => ['sometimes', 'required', 'string', 'max:180'], 'summary' => ['sometimes', 'required', 'string', 'max:4000'],
            'components' => ['sometimes', 'required', 'array', 'min:1', 'max:13'], 'components.*' => ['required', Rule::in(self::COMPONENTS)],
            'starts_at' => ['sometimes', 'required', 'date', 'after:now'], 'ends_at' => ['sometimes', 'required', 'date'],
            'cancel' => ['sometimes', 'boolean'],
        ]);
        $startsAt = isset($data['starts_at']) ? \Illuminate\Support\Carbon::parse($data['starts_at']) : $maintenance->starts_at;
        $endsAt = isset($data['ends_at']) ? \Illuminate\Support\Carbon::parse($data['ends_at']) : $maintenance->ends_at;
        abort_if($endsAt->lessThanOrEqualTo($startsAt), 422, 'Maintenance end must be after its start.');
        $maintenance->forceFill([
            ...array_intersect_key($data, array_flip(['title', 'summary', 'starts_at', 'ends_at'])),
            'components' => isset($data['components']) ? array_values(array_unique($data['components'])) : $maintenance->components,
            'cancelled_at' => ($data['cancel'] ?? false) ? now() : $maintenance->cancelled_at,
        ])->save();
        if (isset($data['title']) || isset($data['summary']) || isset($data['starts_at']) || isset($data['ends_at']) || isset($data['components'])) {
            app(PublicStatusAlertService::class)->notify('maintenance-update:'.$maintenance->maintenance_uuid.':'.$maintenance->updated_at->timestamp, 'Maintenance update: '.$maintenance->title, $maintenance->summary);
        }
        if (($data['cancel'] ?? false) === true) {
            app(PublicStatusAlertService::class)->notify('maintenance-cancelled:'.$maintenance->maintenance_uuid, 'Maintenance cancelled: '.$maintenance->title, 'The scheduled maintenance has been cancelled.');
        }
        return response()->json(['data' => $maintenance->fresh()]);
    }

    private function assertPermission(Request $request, string $permission): void
    {
        abort_unless($request->user() instanceof Admin && $request->user()->hasPermission($permission), 403);
    }
}

