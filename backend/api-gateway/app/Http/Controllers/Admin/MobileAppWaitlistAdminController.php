<?php

declare(strict_types=1);

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\MobileAppWaitlistEntry;
use App\Services\AdminAuditService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

class MobileAppWaitlistAdminController extends Controller
{
    public function __construct(private readonly AdminAuditService $audit) {}

    public function index(Request $request): JsonResponse
    {
        $request->validate([
            'platform' => ['nullable', Rule::in(['android', 'iphone'])],
            'status' => ['nullable', Rule::in(['active', 'unsubscribed', 'suppressed'])],
            'q' => ['nullable', 'string', 'max:120'],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $entries = $this->filteredQuery($request)
            ->latest('id')
            ->paginate(min(100, max(1, (int) $request->query('per_page', 25))));

        $counts = MobileAppWaitlistEntry::query()
            ->selectRaw('platform, status, count(*) as total')
            ->groupBy('platform', 'status')
            ->get()
            ->mapWithKeys(fn ($row): array => [$row->platform.'.'.$row->status => (int) $row->total]);

        $countries = MobileAppWaitlistEntry::query()
            ->whereNotNull('country')
            ->where('country', '!=', '')
            ->selectRaw('country, count(*) as total')
            ->groupBy('country')
            ->orderByDesc('total')
            ->limit(30)
            ->get();

        return response()->json(['data' => [
            'entries' => $entries,
            'total' => MobileAppWaitlistEntry::query()->count(),
            'counts' => $counts,
            'country_distribution' => $countries,
        ]]);
    }

    public function export(Request $request): StreamedResponse
    {
        $request->validate([
            'platform' => ['nullable', Rule::in(['android', 'iphone'])],
            'status' => ['nullable', Rule::in(['active', 'unsubscribed', 'suppressed'])],
            'q' => ['nullable', 'string', 'max:120'],
        ]);
        $this->audit->log($request->user(), 'admin.mobile_app_waitlist.export', [
            'platform' => $request->query('platform'),
            'status' => $request->query('status'),
        ], $request);

        return response()->streamDownload(function () use ($request): void {
            $output = fopen('php://output', 'w');
            fputcsv($output, ['Name', 'Email', 'Platform', 'Country', 'Phone', 'Status', 'Email verified', 'Registered at']);
            $this->filteredQuery($request)->orderBy('id')->chunkById(500, function ($entries) use ($output): void {
                foreach ($entries as $entry) {
                    fputcsv($output, [
                        $this->safeCsvCell($entry->full_name),
                        $this->safeCsvCell($entry->email),
                        $entry->platform,
                        $this->safeCsvCell($entry->country),
                        $this->safeCsvCell($entry->phone),
                        $entry->status,
                        $entry->email_verified_at ? 'verified' : 'unverified',
                        $entry->created_at?->toIso8601String(),
                    ]);
                }
            });
            fclose($output);
        }, 'exaearn-mobile-app-waitlist.csv', ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function updateStatus(Request $request, int $id): JsonResponse
    {
        $payload = $request->validate([
            'status' => ['required', 'in:active,unsubscribed,suppressed'],
        ]);
        $entry = MobileAppWaitlistEntry::query()->findOrFail($id);
        if ($entry->status !== 'active' && $payload['status'] === 'active') {
            return response()->json(['message' => 'An opted-out or suppressed entry cannot be reactivated.'], 422);
        }

        $previousStatus = $entry->status;
        $entry->forceFill(['status' => $payload['status']])->save();
        $this->audit->log($request->user(), 'admin.mobile_app_waitlist.status_updated', [
            'entry_id' => $entry->id,
            'previous_status' => $previousStatus,
            'status' => $entry->status,
        ], $request);

        return response()->json(['data' => [
            'id' => $entry->id,
            'status' => $entry->status,
        ]]);
    }

    private function filteredQuery(Request $request): Builder
    {
        return MobileAppWaitlistEntry::query()
            ->when($request->query('platform'), fn (Builder $query, string $platform) => $query->where('platform', $platform))
            ->when($request->query('status'), fn (Builder $query, string $status) => $query->where('status', $status))
            ->when(trim((string) $request->query('q')) !== '', function (Builder $query) use ($request): void {
                $term = '%'.addcslashes(trim((string) $request->query('q')), '%_\\').'%';
                $query->where(function (Builder $search) use ($term): void {
                    $search->where('full_name', 'like', $term)
                        ->orWhere('email', 'like', $term)
                        ->orWhere('country', 'like', $term);
                });
            });
    }

    private function safeCsvCell(?string $value): string
    {
        $value = trim((string) $value);

        return preg_match('/^[\s]*[=+\-@]/u', $value) === 1 ? "'".$value : $value;
    }
}
