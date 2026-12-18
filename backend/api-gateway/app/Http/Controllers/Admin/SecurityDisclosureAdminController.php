<?php

declare(strict_types=1);

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use App\Models\SecurityDisclosureReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class SecurityDisclosureAdminController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $reports = SecurityDisclosureReport::query()
            ->when($request->query('status'), fn ($query, string $status) => $query->where('status', strtoupper($status)))
            ->latest()
            ->paginate(min(100, max(1, (int) $request->query('per_page', 25))));

        return response()->json(['data' => $reports]);
    }

    public function updateStatus(Request $request, SecurityDisclosureReport $report): JsonResponse
    {
        abort_unless($request->user() instanceof Admin && $request->user()->hasPermission('security.operations'), 403);
        $data = $request->validate([
            'status' => ['required', Rule::in(['RECEIVED', 'TRIAGED', 'UNDER_REVIEW', 'RESOLVED', 'CLOSED'])],
        ]);
        $report->forceFill(['status' => $data['status']])->save();

        return response()->json(['data' => $report->fresh()]);
    }
}

