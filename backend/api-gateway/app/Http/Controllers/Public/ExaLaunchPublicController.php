<?php

declare(strict_types=1);

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Models\ExaLaunchDistributionProvider;
use App\Models\ExaLaunchDistributionRecord;
use App\Models\ExaLaunchLaunch;
use App\Models\ExaLaunchProject;
use App\Models\ExaLaunchToken;
use App\Services\ExaLaunchDistributionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExaLaunchPublicController extends Controller
{
    public function __construct(private readonly ExaLaunchDistributionService $distribution)
    {
    }

    public function capabilities(): JsonResponse
    {
        return response()->json(['data' => [
            'platform' => [
                'name' => 'ExaLaunch',
                'tagline' => 'Create. Launch. Grow.',
                'network' => 'SOLANA',
                'state' => (bool) config('exalaunch.enabled', true) ? 'AVAILABLE' : 'DISABLED',
            ],
            'launch_modes' => [
                ['code' => 'EXPRESS', 'state' => (bool) config('exalaunch.sandbox_enabled', true) ? 'SIMULATION_ONLY' : 'DISABLED'],
                ['code' => 'PRO', 'state' => 'COMING_SOON'],
                ['code' => 'FAIR', 'state' => 'COMING_SOON'],
                ['code' => 'VERIFIED', 'state' => 'COMING_SOON'],
            ],
            'deployment' => (bool) config('exalaunch.deployment_enabled', false) ? 'AVAILABLE' : 'SIGNING_BLOCKED',
            'distribution' => 'READ_ONLY_OPERATIONAL',
            'raydium' => 'SECURITY_REVIEW_REQUIRED',
            'meteora' => 'SECURITY_REVIEW_REQUIRED',
        ]]);
    }

    public function statistics(): JsonResponse
    {
        return response()->json(['data' => [
            'total_tokens_launched' => ExaLaunchToken::query()->whereNotNull('mint_address')->count(),
            'active_launches' => ExaLaunchLaunch::query()
                ->whereIn('status', ['SUBMITTED', 'CONFIRMING', 'FINALIZED', 'COMPLETED'])
                ->count(),
            'graduated_tokens' => 0,
            'verified_trading_volume' => null,
            'active_creators' => ExaLaunchProject::query()->distinct('owner_user_id')->count('owner_user_id'),
        ]]);
    }

    public function tokens(Request $request): JsonResponse
    {
        $query = ExaLaunchToken::query()
            ->whereNotNull('mint_address')
            ->whereHas('project', fn ($project) => $project->whereJsonContains('project_metadata', ['public_visibility' => true]))
            ->with(['project:id,public_id,name,slug,status,network,project_metadata']);
        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function ($builder) use ($search): void {
                $builder->where('mint_address', $search)
                    ->orWhere('name', 'ilike', '%' . $search . '%')
                    ->orWhere('symbol', 'ilike', '%' . $search . '%');
            });
        }

        $page = $query->latest()->paginate((int) $request->integer('per_page', 24))->withQueryString();
        $page->getCollection()->transform(fn (ExaLaunchToken $token): array => $this->tokenSummary($token));

        return response()->json(['data' => $page]);
    }

    public function pulse(Request $request): JsonResponse
    {
        $query = ExaLaunchToken::query()
            ->whereNotNull('mint_address')
            ->whereHas('project', fn ($project) => $project->whereJsonContains('project_metadata', ['public_visibility' => true]))
            ->with(['project:id,public_id,name,slug,status,network,project_metadata']);

        $newlyLaunched = (clone $query)->latest()->limit(12)->get()->map(fn (ExaLaunchToken $token): array => $this->tokenSummary($token));
        $nearGraduation = collect();
        $graduated = collect();
        $trending = collect();

        return response()->json(['data' => [
            'newly_launched' => $newlyLaunched,
            'trending' => $trending,
            'near_graduation' => $nearGraduation,
            'graduated' => $graduated,
            'freshness' => [
                'source' => 'EXALAUNCH_DATABASE',
                'observed_at' => now()->toISOString(),
                'market_data_available' => false,
            ],
            'warnings' => [
                'Prices, volumes, liquidity, rankings and graduation progress require authoritative protocol or market-data evidence.',
            ],
        ]]);
    }

    public function token(string $network, string $address): JsonResponse
    {
        abort_unless(strtoupper($network) === 'SOLANA', 404);
        abort_unless($this->isSolanaMint($address), 404);
        $token = ExaLaunchToken::query()
            ->where('mint_address', $address)
            ->whereHas('project', fn ($project) => $project->whereJsonContains('project_metadata', ['public_visibility' => true]))
            ->with(['project:id,public_id,name,slug,status,network,project_metadata'])
            ->firstOrFail();

        $records = ExaLaunchDistributionRecord::query()
            ->where('project_id', $token->project_id)
            ->with('provider')
            ->get()
            ->map(fn (ExaLaunchDistributionRecord $record): array => [
                'provider' => $record->provider->name,
                'provider_code' => $record->provider->code,
                'token_visibility_status' => $record->token_visibility_status,
                'external_url' => $record->external_url,
                'last_checked_at' => $record->last_checked_at,
            ]);

        return response()->json(['data' => [
            'token' => $this->tokenSummary($token),
            'passport' => [
                'network' => $token->project->network,
                'standard' => $token->standard,
                'total_supply' => $token->total_supply,
                'decimals' => $token->decimals,
                'mint_address' => $token->mint_address,
                'authorities' => $token->authorities,
                'metadata' => $token->metadata,
                'created_at' => $token->created_at,
            ],
            'distribution' => $records,
        ]]);
    }

    public function passport(string $network, string $address): JsonResponse
    {
        $payload = $this->token($network, $address)->getData(true);
        return response()->json(['data' => $payload['data']['passport'] ?? []]);
    }

    public function security(string $network, string $address): JsonResponse
    {
        abort_unless(strtoupper($network) === 'SOLANA', 404);
        abort_unless($this->isSolanaMint($address), 404);
        $token = ExaLaunchToken::query()
            ->where('mint_address', $address)
            ->whereHas('project', fn ($project) => $project->whereJsonContains('project_metadata', ['public_visibility' => true]))
            ->firstOrFail();

        return response()->json(['data' => [
            'state' => 'UNKNOWN',
            'findings' => [],
            'last_verified_at' => null,
            'disclaimer' => 'No security finding has been independently verified. Unknown does not mean passed.',
            'mint_address' => $token->mint_address,
        ]]);
    }

    public function providers(): JsonResponse
    {
        $this->distribution->providers();
        return response()->json(['data' => ExaLaunchDistributionProvider::query()
            ->orderBy('category')
            ->orderBy('name')
            ->get(['code', 'name', 'category', 'network', 'integration_status', 'verification_mode', 'credentials_required', 'last_checked_at'])
            ->all()]);
    }

    public function distribution(string $network, string $address): JsonResponse
    {
        abort_unless(strtoupper($network) === 'SOLANA', 404);
        abort_unless($this->isSolanaMint($address), 404);
        $token = ExaLaunchToken::query()
            ->where('mint_address', $address)
            ->whereHas('project', fn ($project) => $project->whereJsonContains('project_metadata', ['public_visibility' => true]))
            ->firstOrFail();
        return response()->json(['data' => ExaLaunchDistributionRecord::query()
            ->where('project_id', $token->project_id)
            ->with('provider')
            ->get()
            ->map(fn (ExaLaunchDistributionRecord $record): array => [
                'provider' => $record->provider->name,
                'provider_code' => $record->provider->code,
                'integration_status' => $record->provider->integration_status,
                'token_visibility_status' => $record->token_visibility_status,
                'external_url' => $record->external_url,
                'last_checked_at' => $record->last_checked_at,
            ])]);
    }

    private function tokenSummary(ExaLaunchToken $token): array
    {
        $metadata = is_array($token->metadata) ? $token->metadata : [];
        $projectMetadata = is_array($token->project?->project_metadata) ? $token->project->project_metadata : [];
        return [
            'name' => $token->name,
            'symbol' => $token->symbol,
            'mint_address' => $token->mint_address,
            'network' => $token->project?->network ?? 'SOLANA',
            'standard' => $token->standard,
            'total_supply' => $token->total_supply,
            'decimals' => $token->decimals,
            'status' => $token->status,
            'logo_url' => $metadata['logo_url'] ?? null,
            'project' => [
                'public_id' => $token->project?->public_id,
                'name' => $token->project?->name,
                'slug' => $token->project?->slug,
                'description' => $projectMetadata['public_description'] ?? null,
                'website_url' => $projectMetadata['public_website_url'] ?? null,
            ],
            'market' => [
                'price_usd' => null,
                'market_cap_usd' => null,
                'fdv_usd' => null,
                'volume_24h_usd' => null,
                'liquidity_usd' => null,
                'graduation_progress' => null,
            ],
        ];
    }

    private function isSolanaMint(string $mint): bool
    {
        return preg_match('/^[1-9A-HJ-NP-Za-km-z]{32,44}$/', $mint) === 1;
    }
}
