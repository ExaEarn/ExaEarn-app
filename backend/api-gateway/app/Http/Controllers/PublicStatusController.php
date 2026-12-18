<?php

declare(strict_types=1);

namespace App\Http\Controllers;

use App\Mail\StatusSubscriptionMail;
use App\Models\PublicStatusCheck;
use App\Models\PublicStatusIncident;
use App\Models\PublicStatusMaintenance;
use App\Models\PublicStatusSubscriber;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Str;

class PublicStatusController extends Controller
{
    private const COMPONENTS = [
        'website' => 'Website', 'web_app' => 'Web App', 'mobile_api' => 'Mobile API', 'authentication' => 'Authentication',
        'wallets' => 'Wallets', 'deposits' => 'Deposits', 'withdrawals' => 'Withdrawals', 'trading' => 'Trading',
        'p2p' => 'P2P', 'gift_cards' => 'Gift Cards', 'exapay' => 'ExaPay', 'notifications' => 'Notifications',
        'developer_api' => 'Developer API',
    ];

    public function show(Request $request): JsonResponse
    {
        $period = $request->query('period', '24h');
        abort_unless(in_array($period, ['24h', '7d', '30d'], true), 422);
        $now = now();
        $windowStart = match ($period) { '7d' => $now->copy()->subDays(7), '30d' => $now->copy()->subDays(30), default => $now->copy()->subDay() };
        $latestIds = DB::table('public_status_checks as samples')->joinSub(
            DB::table('public_status_checks')->select('component_key')->selectRaw('MAX(checked_at) as latest_checked_at')->groupBy('component_key'),
            'latest', fn ($join) => $join->on('samples.component_key', '=', 'latest.component_key')->on('samples.checked_at', '=', 'latest.latest_checked_at'),
        )->selectRaw('MAX(samples.id) as id')->groupBy('samples.component_key');
        $latestByComponent = PublicStatusCheck::query()->whereIn('id', $latestIds)->get()->keyBy('component_key');
        $freshSeconds = max(30, (int) config('status.fresh_seconds', 300));
        $uptimeStats = [];
        foreach (['24h' => 1, '7d' => 7, '30d' => 30] as $label => $days) {
            $uptimeStats[$label] = DB::table('public_status_checks')->where('checked_at', '>=', $now->copy()->subDays($days))
                ->select('component_key')->selectRaw('COUNT(*) as sample_count, SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) as operational_count', ['OPERATIONAL'])
                ->groupBy('component_key')->get()->keyBy('component_key');
        }
        $bucketCount = $period === '24h' ? 24 : ($period === '7d' ? 28 : 30);
        $bucketSeconds = max(1, (int) ($now->diffInSeconds($windowStart) / $bucketCount));
        $historyRows = DB::table('public_status_checks')->where('checked_at', '>=', $windowStart)->where('checked_at', '<=', $now)
            ->select('component_key')
            ->selectRaw('FLOOR(EXTRACT(EPOCH FROM checked_at::timestamptz - ?::timestamptz) / ?) as bucket, AVG(response_time_ms) as avg_latency, COUNT(*) as samples', [$windowStart->toIso8601String(), $bucketSeconds])
            ->groupBy('component_key', 'bucket')->get()->keyBy(fn ($row) => $row->component_key.':'.$row->bucket);
        $components = [];
        foreach (self::COMPONENTS as $key => $name) {
            $latest = $latestByComponent->get($key);
            $fresh = $latest && $latest->checked_at->greaterThanOrEqualTo($now->copy()->subSeconds($freshSeconds));
            $uptime = [];
            foreach (['24h', '7d', '30d'] as $label) {
                $stats = $uptimeStats[$label]->get($key);
                $expectedSamples = (int) floor(($days * 86400) / config('status.check_interval_seconds', 60));
                $minimumSamples = (int) ceil($expectedSamples * min(1, max(0.1, (float) config('status.uptime_coverage_threshold', 0.8))));
                $uptime[$label] = !$stats || (int) $stats->sample_count < $minimumSamples
                    ? null
                    : round(100 * (int) $stats->operational_count / (int) $stats->sample_count, 3);
            }
            $chart = [];
            for ($i = 0; $i < $bucketCount; $i++) {
                $start = $windowStart->copy()->addSeconds($i * $bucketSeconds);
                $bucket = $historyRows->get($key.':'.$i);
                $chart[] = ['at' => $start->toIso8601String(), 'response_time_ms' => $bucket && $bucket->avg_latency !== null ? (int) round((float) $bucket->avg_latency) : null, 'samples' => $bucket ? (int) $bucket->samples : 0];
            }
            $components[] = [
                'id' => $key, 'name' => $name,
                'status' => !$fresh ? 'UNMONITORED' : $latest->status,
                'checked_at' => $fresh ? $latest->checked_at->toIso8601String() : null,
                'uptime' => $uptime, 'history' => $chart,
            ];
        }
        $monitored = collect($components)->where('status', '!=', 'UNMONITORED');
        $overall = match (true) {
            $monitored->contains(fn ($component) => $component['status'] === 'MAJOR_OUTAGE') => 'MAJOR_OUTAGE',
            $monitored->contains(fn ($component) => $component['status'] === 'PARTIAL_OUTAGE') => 'PARTIAL_OUTAGE',
            $monitored->contains(fn ($component) => $component['status'] === 'DEGRADED') => 'DEGRADED',
            $monitored->contains(fn ($component) => $component['status'] === 'MAINTENANCE') => 'MAINTENANCE',
            $monitored->count() < count(self::COMPONENTS) => 'UNMONITORED',
            default => 'OPERATIONAL',
        };
        $incidents = PublicStatusIncident::query()->whereNotNull('published_at')->with('updates')->latest('started_at')->limit(50)->get();
        $maintenance = PublicStatusMaintenance::query()->whereNotNull('published_at')->whereNull('cancelled_at')->where('ends_at', '>=', $now)->orderBy('starts_at')->get();

        return response()->json(['data' => [
            'overall_status' => $overall,
            'monitoring_notice' => $monitored->count() < count(self::COMPONENTS)
                ? 'Live monitoring is connected for '.$monitored->count().' of '.count(self::COMPONENTS).' components. Remaining services are unmonitored, so overall status remains unmonitored until coverage is complete.'
                : null,
            'as_of' => $now->toIso8601String(), 'components' => $components,
            'incidents' => $incidents->map(fn (PublicStatusIncident $incident) => $this->incidentPayload($incident)),
            'maintenance' => $maintenance->map(fn (PublicStatusMaintenance $item) => [
                'id' => (string) $item->maintenance_uuid, 'title' => $item->title, 'summary' => $item->summary,
                'components' => $item->components, 'starts_at' => $item->starts_at->toIso8601String(), 'ends_at' => $item->ends_at->toIso8601String(),
            ]),
        ]]);
    }

    public function incident(string $slug): JsonResponse
    {
        $incident = PublicStatusIncident::query()->where('slug', $slug)->whereNotNull('published_at')->with('updates')->firstOrFail();
        return response()->json(['data' => $this->incidentPayload($incident)]);
    }

    public function ingest(Request $request): JsonResponse
    {
        $configured = (string) config('status.ingest_token', '');
        $provided = (string) $request->bearerToken();
        abort_if($configured === '' || $provided === '' || !hash_equals($configured, $provided), 401);
        $key = 'status-ingest:'.$request->ip();
        abort_if(RateLimiter::tooManyAttempts($key, 60), 429);
        RateLimiter::hit($key, 60);
        $data = $request->validate([
            'checks' => ['required', 'array', 'min:1', 'max:13'],
            'checks.*.component' => ['required', 'string', 'in:'.implode(',', array_keys(self::COMPONENTS))],
            'checks.*.status' => ['required', 'string', 'in:OPERATIONAL,DEGRADED,PARTIAL_OUTAGE,MAJOR_OUTAGE,MAINTENANCE'],
            'checks.*.response_time_ms' => ['nullable', 'integer', 'min:0', 'max:600000'],
            'checks.*.checked_at' => ['required', 'date', 'after_or_equal:-5 minutes', 'before_or_equal:+5 minutes'],
            'checks.*.source' => ['required', 'string', 'max:80', 'regex:/^[a-zA-Z0-9._:-]+$/'],
        ]);
        abort_if(count(array_unique(array_column($data['checks'], 'component'))) !== count($data['checks']), 422, 'Each component may appear only once per check batch.');
        $records = array_map(static fn (array $check): array => [
                'component_key' => $check['component'], 'status' => $check['status'],
                'response_time_ms' => $check['response_time_ms'] ?? null, 'checked_at' => Carbon::parse($check['checked_at']),
                'source' => $check['source'], 'created_at' => now(), 'updated_at' => now(),
            ], $data['checks']);
        $accepted = PublicStatusCheck::query()->insertOrIgnore($records);
        return response()->json(['data' => ['accepted' => $accepted]], 202);
    }

    public function subscribe(Request $request): JsonResponse
    {
        $key = 'status-subscribe:'.$request->ip();
        abort_if(RateLimiter::tooManyAttempts($key, 5), 429);
        RateLimiter::hit($key, 3600);
        $data = $request->validate(['email' => ['required', 'email:rfc', 'max:254'], 'consent' => ['accepted']]);
        $email = mb_strtolower(trim($data['email']));
        $emailHash = hash('sha256', $email);
        $verify = Str::random(48);
        $unsubscribe = Str::random(48);
        try {
            $subscriber = PublicStatusSubscriber::query()->updateOrCreate(['email_hash' => $emailHash], [
                'email' => Crypt::encryptString($email), 'verification_token_hash' => hash('sha256', $verify),
                'unsubscribe_token_hash' => hash('sha256', $unsubscribe), 'unsubscribe_token_encrypted' => Crypt::encryptString($unsubscribe),
                'verification_expires_at' => now()->addDay(), 'consented_at' => now(), 'verified_at' => null, 'unsubscribed_at' => null,
            ]);
        } catch (QueryException) {
            return response()->json(['message' => 'Unable to create this subscription. Please try again later.'], 503);
        }
        $publicUrl = rtrim((string) config('status.public_url', 'https://exaearn.com'), '/').'/status';
        Mail::to($email)->queue(new StatusSubscriptionMail($publicUrl.'?verify='.urlencode($verify), 'verify', $publicUrl.'?unsubscribe='.urlencode($unsubscribe)));
        return response()->json(['data' => ['accepted' => true]], 202);
    }

    public function verify(Request $request): JsonResponse
    {
        $data = $request->validate(['token' => ['required', 'string', 'size:48']]);
        $subscriber = PublicStatusSubscriber::query()->where('verification_token_hash', hash('sha256', $data['token']))->where('verification_expires_at', '>', now())->first();
        abort_unless($subscriber && !$subscriber->unsubscribed_at, 404);
        $subscriber->forceFill(['verified_at' => now(), 'verification_token_hash' => null, 'verification_expires_at' => null])->save();
        return response()->json(['data' => ['verified' => true]]);
    }

    public function unsubscribe(Request $request): JsonResponse
    {
        $data = $request->validate(['token' => ['required', 'string', 'size:48']]);
        $subscriber = PublicStatusSubscriber::query()->where('unsubscribe_token_hash', hash('sha256', $data['token']))->first();
        abort_unless($subscriber, 404);
        $subscriber->forceFill(['unsubscribed_at' => now(), 'verification_token_hash' => null, 'verification_expires_at' => null])->save();
        return response()->json(['data' => ['unsubscribed' => true]]);
    }

    private function incidentPayload(PublicStatusIncident $incident): array
    {
        return [
            'id' => (string) $incident->incident_uuid, 'slug' => $incident->slug, 'title' => $incident->title,
            'summary' => $incident->summary, 'severity' => $incident->severity, 'status' => $incident->status,
            'components' => $incident->components, 'started_at' => $incident->started_at->toIso8601String(),
            'resolved_at' => $incident->resolved_at?->toIso8601String(),
            'duration_seconds' => (int) $incident->started_at->diffInSeconds($incident->resolved_at ?? now()),
            'updates' => $incident->updates->map(fn ($update) => ['status' => $update->status, 'message' => $update->message, 'created_at' => $update->created_at->toIso8601String()]),
        ];
    }
}

