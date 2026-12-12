<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\ExaLaunchDistributionProvider;
use App\Models\ExaLaunchDistributionRecord;
use App\Models\ExaLaunchDistributionVerification;
use App\Models\ExaLaunchProject;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class ExaLaunchDistributionService
{
    private const AUTOMATED = ['DEXSCREENER', 'JUPITER', 'GECKOTERMINAL', 'BIRDEYE', 'SOLSCAN'];

    private const PROVIDERS = [
        ['code' => 'DEXSCREENER', 'name' => 'DEX Screener', 'category' => 'MARKET_ANALYTICS'],
        ['code' => 'AXIOM', 'name' => 'Axiom Trade', 'category' => 'TRADING_TERMINAL'],
        ['code' => 'GMGN', 'name' => 'GMGN', 'category' => 'TRADING_TERMINAL'],
        ['code' => 'PHOTON', 'name' => 'Photon', 'category' => 'TRADING_TERMINAL'],
        ['code' => 'BIRDEYE', 'name' => 'Birdeye', 'category' => 'MARKET_ANALYTICS'],
        ['code' => 'GECKOTERMINAL', 'name' => 'GeckoTerminal', 'category' => 'MARKET_ANALYTICS'],
        ['code' => 'DEXTOOLS', 'name' => 'DEXTools', 'category' => 'MARKET_ANALYTICS'],
        ['code' => 'JUPITER', 'name' => 'Jupiter', 'category' => 'DEX_AGGREGATOR'],
        ['code' => 'RAYDIUM', 'name' => 'Raydium', 'category' => 'DEX'],
        ['code' => 'METEORA', 'name' => 'Meteora', 'category' => 'DEX'],
        ['code' => 'PHANTOM', 'name' => 'Phantom', 'category' => 'WALLET'],
        ['code' => 'SOLFLARE', 'name' => 'Solflare', 'category' => 'WALLET'],
        ['code' => 'SOLSCAN', 'name' => 'Solscan', 'category' => 'EXPLORER'],
        ['code' => 'COINMARKETCAP', 'name' => 'CoinMarketCap', 'category' => 'LISTING_PLATFORM'],
        ['code' => 'COINGECKO', 'name' => 'CoinGecko', 'category' => 'LISTING_PLATFORM'],
        ['code' => 'BULLX', 'name' => 'BullX', 'category' => 'TRADING_TERMINAL'],
        ['code' => 'OKX_DEX', 'name' => 'OKX DEX', 'category' => 'DEX_AGGREGATOR'],
        ['code' => 'DEFINED', 'name' => 'Defined', 'category' => 'MARKET_ANALYTICS'],
    ];

    public function providers(): array
    {
        foreach (self::PROVIDERS as $provider) {
            $code = $provider['code'];
            $integrationStatus = in_array($code, ['DEXSCREENER', 'JUPITER', 'GECKOTERMINAL'], true)
                ? 'CONFIGURED'
                : (in_array($code, ['BIRDEYE', 'SOLSCAN'], true)
                    ? 'CREDENTIALS_REQUIRED'
                    : 'MANUAL_VERIFICATION_REQUIRED');
            ExaLaunchDistributionProvider::query()->firstOrCreate(
                ['code' => $code],
                [
                    'name' => $provider['name'],
                    'category' => $provider['category'],
                    'network' => 'SOLANA',
                    'integration_status' => $integrationStatus,
                    'verification_mode' => 'MANUAL',
                    'credentials_required' => in_array($code, ['BIRDEYE', 'SOLSCAN'], true),
                    'capabilities' => [
                        'api' => false,
                        'indexing' => false,
                        'trading' => false,
                        'listing_application' => false,
                    ],
                ],
            );
        }

        return ExaLaunchDistributionProvider::query()
            ->orderBy('category')
            ->orderBy('name')
            ->get()
            ->all();
    }

    public function records(User $user, ExaLaunchProject $project): array
    {
        $this->assertOwner($user, $project);
        return ExaLaunchDistributionRecord::query()
            ->where('project_id', $project->id)
            ->with(['provider', 'verifications' => fn ($query) => $query->latest()->limit(10)])
            ->orderByDesc('updated_at')
            ->get()
            ->all();
    }

    public function requestVerification(
        User $user,
        ExaLaunchProject $project,
        string $providerCode,
        array $payload,
    ): ExaLaunchDistributionVerification {
        $this->assertOwner($user, $project);
        $this->providers();
        $provider = ExaLaunchDistributionProvider::query()->where('code', strtoupper($providerCode))->firstOrFail();
        if (!in_array($provider->integration_status, ['UNCONFIGURED', 'UNVERIFIED', 'MANUAL', 'MANUAL_VERIFICATION_REQUIRED', 'CONFIGURED', 'CONNECTION_VERIFIED'], true)) {
            throw new RuntimeException('Provider verification is not available in manual mode.');
        }
        $status = strtoupper((string) $payload['status']);
        if (!in_array($status, ['AWAITING_DEPLOYMENT', 'AWAITING_LIQUIDITY', 'AWAITING_INDEXING', 'DETECTED', 'TRADING_AVAILABLE', 'APPLICATION_REQUIRED', 'APPLICATION_SUBMITTED', 'UNDER_REVIEW', 'NOT_SUPPORTED', 'VERIFICATION_FAILED', 'UNKNOWN'], true)) {
            throw new RuntimeException('Unsupported distribution status.');
        }
        $url = trim((string) ($payload['external_url'] ?? ''));
        if ($url !== '' && !filter_var($url, FILTER_VALIDATE_URL)) {
            throw new RuntimeException('External URL is invalid.');
        }

        return DB::transaction(function () use ($project, $provider, $user, $status, $url, $payload): ExaLaunchDistributionVerification {
            $record = ExaLaunchDistributionRecord::query()->firstOrCreate(
                ['project_id' => $project->id, 'provider_id' => $provider->id],
                [
                    'public_id' => (string) Str::uuid(),
                    'status' => 'UNKNOWN',
                ],
            );

            return ExaLaunchDistributionVerification::query()->create([
                'record_id' => $record->id,
                'requested_by' => $user->id,
                'status' => 'PENDING',
                'requested_status' => $status,
                'external_url' => $url ?: null,
                'evidence' => $payload['evidence'] ?? [],
            ]);
        });
    }

    private function assertOwner(User $user, ExaLaunchProject $project): void
    {
        if ((int) $project->owner_user_id !== (int) $user->id) {
            abort(404);
        }
    }
}
