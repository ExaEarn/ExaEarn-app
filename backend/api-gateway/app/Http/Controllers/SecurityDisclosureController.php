<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Models\SecurityDisclosureReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class SecurityDisclosureController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['nullable', 'string', 'max:120'],
            'email' => ['required', 'email:rfc', 'max:254'],
            'affected_url' => ['nullable', 'url', 'max:2048'],
            'component' => ['nullable', 'string', 'max:300'],
            'severity' => ['required', Rule::in(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL', 'UNSURE'])],
            'description' => ['required', 'string', 'min:40', 'max:10000'],
            'website' => ['nullable', 'string', 'max:200'],
        ]);

        if (empty($data['affected_url']) && empty($data['component'])) {
            return response()->json(['message' => 'Provide an affected URL or component.'], 422);
        }

        // Honeypot submissions receive a generic acknowledgement and are not stored.
        if (!empty($data['website'])) {
            return response()->json(['data' => ['reference' => null, 'received' => true]], 202);
        }

        do {
            $reference = 'EXA-SEC-'.strtoupper(Str::random(8));
        } while (SecurityDisclosureReport::query()->where('reference', $reference)->exists());

        $report = SecurityDisclosureReport::query()->create([
            'report_uuid' => (string) Str::uuid(),
            'reference' => $reference,
            'contact_name' => $data['name'] ?? null,
            'contact_email' => strtolower($data['email']),
            'affected_component' => trim(implode("\n", array_filter([
                isset($data['affected_url']) ? 'URL: '.$data['affected_url'] : null,
                isset($data['component']) ? 'Component: '.$data['component'] : null,
            ]))),
            'severity' => $data['severity'],
            'description' => $data['description'],
            'status' => 'RECEIVED',
            'reporter_ip_hash' => $request->ip() ? hash_hmac('sha256', $request->ip(), (string) config('app.key')) : null,
        ]);

        return response()->json(['data' => ['reference' => $report->reference, 'received' => true]], 201);
    }
}

