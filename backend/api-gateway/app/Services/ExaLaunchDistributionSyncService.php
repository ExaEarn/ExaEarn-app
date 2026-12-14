<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\ExaLaunchDistributionProvider;
use App\Models\ExaLaunchDistributionRecord;
use App\Models\ExaLaunchProject;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;

class ExaLaunchDistributionSyncService
{
    private const AUTOMATED_PROVIDERS = ['DEXSCREENER', 'JUPITER', 'GECKOTERMINAL', 'BIRDEYE', 'SOLSCAN'];

    public function sync(User $user, ExaLaunchProject $project, string $providerCode): ExaLaunchDistributionRecord
    {
        if ((int) $project->owner_user_id !== (int) $user->id) {
            abort(404);
        }
        app(ExaLaunchDistributionService::class)->providers();
        $provider = ExaLaunchDistributionProvider::query()->where('code', strtoupper($providerCode))->firstOrFail();
        $mint = (string) ($project->token?->mint_address ?? '');
        if (!$this->isSolanaMint($mint)) {
            throw new RuntimeException('A verified Solana mint address is required before provider synchronization.');
        }

        $cacheKey = 'exalaunch:distribution:' . strtolower($provider->code) . ':' . $mint;
        return Cache::remember($cacheKey, now()->addSeconds(60), function () use ($project, $provider, $mint): ExaLaunchDistributionRecord {
            if (!in_array($provider->code, self::AUTOMATED_PROVIDERS, true)) {
                $provider->update([
                    'integration_status' => 'MANUAL_VERIFICATION_REQUIRED',
                    'last_checked_at' => now(),
                    'last_error' => null,
                ]);
                return $this->record($project, $provider, [
                    'token_visibility_status' => 'NOT_CHECKED',
                    'status' => 'UNKNOWN',
                    'provider_payload' => ['mode' => 'MANUAL_VERIFICATION_REQUIRED'],
                ]);
            }

            try {
                $payload = match ($provider->code) {
                    'DEXSCREENER' => $this->syncDexScreener($mint),
                    'JUPITER' => $this->syncJupiter($mint),
                    'GECKOTERMINAL' => $this->syncGeckoTerminal($mint),
                    'BIRDEYE' => $this->syncBirdeye($mint),
                    'SOLSCAN' => $this->syncSolscan($project, $mint),
                    default => throw new RuntimeException('Provider adapter is not implemented.'),
                };
                $provider->update([
                    'integration_status' => $payload['provider_status'],
                    'last_checked_at' => now(),
                    'last_error' => null,
                ]);
                return $this->record($project, $provider, $payload);
            } catch (RuntimeException $exception) {
                $provider->update([
                    'integration_status' => str_contains($exception->getMessage(), 'credentials')
                        ? 'CREDENTIALS_REQUIRED'
                        : 'TEMPORARILY_UNAVAILABLE',
                    'last_checked_at' => now(),
                    'last_error' => $exception->getMessage(),
                ]);
                return $this->record($project, $provider, [
                    'token_visibility_status' => 'STALE',
                    'status' => 'UNKNOWN',
                    'provider_payload' => ['error' => $exception->getMessage()],
                ]);
            }
        });
    }

    private function syncDexScreener(string $mint): array
    {
        $response = $this->http()->timeout(10)->retry([250, 500], 2)->acceptJson()
            ->get("https://api.dexscreener.com/latest/dex/tokens/{$mint}");
        if (!$response->ok()) {
            throw new RuntimeException('DEX Screener request failed.');
        }
        $pairs = collect($response->json('pairs', []))
            ->filter(fn ($pair) => ($pair['chainId'] ?? '') === 'solana')
            ->filter(fn ($pair) => ($pair['baseToken']['address'] ?? '') === $mint || ($pair['quoteToken']['address'] ?? '') === $mint)
            ->values();
        if ($pairs->isEmpty()) {
            return $this->visibility('NOT_DETECTED', 'UNKNOWN', ['pairs' => []], 'CONNECTION_VERIFIED');
        }

        $best = $pairs->sortByDesc(fn ($pair) => (float) ($pair['liquidity']['usd'] ?? 0))->first();
        $txns = (int) (($best['txns']['h24']['buys'] ?? 0) + ($best['txns']['h24']['sells'] ?? 0));
        $createdAt = isset($best['pairCreatedAt']) ? now()->setTimestamp((int) $best['pairCreatedAt'] / 1000) : null;
        return [
            'provider_status' => 'CONNECTION_VERIFIED',
            'token_visibility_status' => 'MARKET_DETECTED',
            'status' => 'MARKET_DETECTED',
            'external_url' => $best['url'] ?? null,
            'price_usd' => $this->decimal($best['priceUsd'] ?? null),
            'liquidity_usd' => $this->decimal($best['liquidity']['usd'] ?? null),
            'volume_24h_usd' => $this->decimal($best['volume']['h24'] ?? null),
            'market_cap_usd' => $this->decimal($best['marketCap'] ?? null),
            'fdv_usd' => $this->decimal($best['fdv'] ?? null),
            'txns_24h' => $txns,
            'pair_created_at' => $createdAt,
            'provider_payload' => ['pair_count' => $pairs->count(), 'pair_address' => $best['pairAddress'] ?? null],
        ];
    }

    private function syncJupiter(string $mint): array
    {
        $headers = $this->jupiterHeaders();
        $response = $this->http()->timeout(10)->retry([250, 500], 2)->withHeaders($headers)->acceptJson()
            ->get('https://api.jup.ag/tokens/v2/search', ['query' => $mint]);
        if (!$response->ok()) {
            throw new RuntimeException('Jupiter token lookup failed.');
        }
        $token = collect($response->json())->first(fn ($item) => ($item['id'] ?? '') === $mint);
        if (!$token) {
            return $this->visibility('NOT_DETECTED', 'UNKNOWN', ['token' => null], 'CONNECTION_VERIFIED');
        }

        $buy = $this->jupiterQuote($mint, 'So11111111111111111111111111111111111111112', '1000000000', $headers);
        $sell = $this->jupiterQuote('So11111111111111111111111111111111111111112', $mint, '1000000000', $headers);
        $trading = $buy && $sell;
        return [
            'provider_status' => 'CONNECTION_VERIFIED',
            'token_visibility_status' => $trading ? 'TRADING_AVAILABLE' : 'TOKEN_DETECTED',
            'status' => $trading ? 'TRADING_AVAILABLE' : 'TOKEN_DETECTED',
            'price_usd' => $this->decimal($token['usdPrice'] ?? null),
            'liquidity_usd' => $this->decimal($token['liquidity'] ?? null),
            'market_cap_usd' => $this->decimal($token['mcap'] ?? null),
            'fdv_usd' => $this->decimal($token['fdv'] ?? null),
            'txns_24h' => (int) (($token['stats24h']['numBuys'] ?? 0) + ($token['stats24h']['numSells'] ?? 0)),
            'provider_payload' => [
                'is_verified' => $token['isVerified'] ?? null,
                'buy_route' => $buy,
                'sell_route' => $sell,
            ],
        ];
    }

    private function jupiterQuote(string $input, string $output, string $amount, array $headers): bool
    {
        $response = $this->http()->timeout(10)->withHeaders($headers)->acceptJson()
            ->get('https://api.jup.ag/swap/v2/order', [
                'inputMint' => $input,
                'outputMint' => $output,
                'amount' => $amount,
            ]);
        return $response->ok() && is_string($response->json('outAmount')) && $response->json('outAmount') !== '0';
    }

    private function jupiterHeaders(): array
    {
        $key = trim((string) config('exalaunch.distribution.jupiter_api_key', ''));
        return $key !== '' ? ['x-api-key' => $key] : [];
    }

    private function syncGeckoTerminal(string $mint): array
    {
        $response = $this->http()->timeout(10)->retry([250, 500], 2)->acceptJson()
            ->get("https://api.geckoterminal.com/api/v2/networks/solana/tokens/{$mint}");
        if (!$response->ok()) {
            throw new RuntimeException('GeckoTerminal request failed.');
        }
        $data = $response->json('data');
        if (($data['attributes']['address'] ?? '') !== $mint) {
            throw new RuntimeException('GeckoTerminal response did not match the requested mint.');
        }
        $pools = $data['relationships']['top_pools']['data'] ?? [];
        $attributes = $data['attributes'] ?? [];
        return [
            'provider_status' => 'CONNECTION_VERIFIED',
            'token_visibility_status' => $pools ? 'MARKET_DETECTED' : 'TOKEN_DETECTED',
            'status' => $pools ? 'MARKET_DETECTED' : 'TOKEN_DETECTED',
            'external_url' => $pools ? 'https://www.geckoterminal.com/solana/tokens/' . $mint : null,
            'price_usd' => $this->decimal($attributes['price_usd'] ?? null),
            'liquidity_usd' => $this->decimal($attributes['total_reserve_in_usd'] ?? null),
            'volume_24h_usd' => $this->decimal($attributes['volume_usd']['h24'] ?? null),
            'market_cap_usd' => $this->decimal($attributes['market_cap_usd'] ?? null),
            'fdv_usd' => $this->decimal($attributes['fdv_usd'] ?? null),
            'provider_payload' => ['top_pool_count' => count($pools)],
        ];
    }

    private function syncBirdeye(string $mint): array
    {
        $key = trim((string) config('exalaunch.distribution.birdeye_api_key', ''));
        if ($key === '') {
            throw new RuntimeException('Birdeye credentials are required.');
        }
        $response = $this->http()->timeout(10)->withHeaders(['X-API-KEY' => $key])->acceptJson()
            ->get('https://public-api.birdeye.so/defi/token_overview', ['address' => $mint]);
        if (!$response->ok()) {
            throw new RuntimeException('Birdeye request failed.');
        }
        $data = $response->json('data');
        if (($data['address'] ?? '') !== $mint) {
            throw new RuntimeException('Birdeye response did not match the requested mint.');
        }
        return [
            'provider_status' => 'CONNECTION_VERIFIED',
            'token_visibility_status' => 'TOKEN_DETECTED',
            'status' => 'TOKEN_DETECTED',
            'price_usd' => $this->decimal($data['price'] ?? null),
            'liquidity_usd' => $this->decimal($data['liquidity'] ?? null),
            'volume_24h_usd' => $this->decimal($data['v24hUSD'] ?? null),
            'market_cap_usd' => $this->decimal($data['marketCap'] ?? null),
            'provider_payload' => ['source' => 'BIRDEYE'],
        ];
    }

    private function syncSolscan(ExaLaunchProject $project, string $mint): array
    {
        $account = $this->solanaRpc('getAccountInfo', [$mint, ['encoding' => 'jsonParsed', 'commitment' => 'finalized']]);
        $accountValue = $account['value'] ?? null;
        if (!is_array($accountValue)) {
            return $this->visibility('NOT_DETECTED', 'UNKNOWN', [
                'source' => 'SOLANA_RPC',
                'mint_exists' => false,
            ], 'CONNECTION_VERIFIED');
        }

        $owner = (string) ($accountValue['owner'] ?? '');
        if ($owner !== 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
            && $owner !== 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb') {
            throw new RuntimeException('Solana account is not a supported SPL token mint.');
        }

        $supply = $this->solanaRpc('getTokenSupply', [$mint, ['commitment' => 'finalized']]);
        $signatures = $this->solanaRpc('getSignaturesForAddress', [$mint, ['limit' => 1000, 'commitment' => 'finalized']]);
        $signatureRows = is_array($signatures) ? $signatures : [];
        $creationSignature = !empty($signatureRows) ? (string) ($signatureRows[count($signatureRows) - 1]['signature'] ?? '') : null;
        $creationTransaction = $creationSignature !== null && $creationSignature !== ''
            ? $this->solanaRpc('getTransaction', [$creationSignature, ['encoding' => 'jsonParsed', 'maxSupportedTransactionVersion' => 0]])
            : null;

        $metadata = $this->heliusAsset($mint);
        $launchEvidence = $this->launchEvidence($project);
        return [
            'provider_status' => 'CONNECTION_VERIFIED',
            'token_visibility_status' => 'TOKEN_DETECTED',
            'status' => 'TOKEN_DETECTED',
            'external_url' => 'https://solscan.io/token/' . $mint,
            'provider_payload' => [
                'source' => 'SOLANA_RPC',
                'mint_exists' => true,
                'mint_owner' => $owner,
                'token_supply' => $supply['value']['amount'] ?? null,
                'token_supply_decimals' => $supply['value']['decimals'] ?? null,
                'creation_signature' => $creationSignature,
                'creation_transaction_verified' => is_array($creationTransaction),
                'metadata' => $metadata,
                'launch_evidence' => $launchEvidence,
                'solscan_api_indexing' => trim((string) config('exalaunch.distribution.solscan_api_key', '')) !== ''
                    ? 'CREDENTIALS_CONFIGURED'
                    : 'NOT_CONFIGURED',
            ],
        ];
    }

    private function solanaRpc(string $method, array $params): array
    {
        $url = trim((string) config('crypto.chains.solana.rpc_url', ''));
        if ($url === '') {
            throw new RuntimeException('Solana RPC URL is not configured.');
        }
        $response = $this->http()->timeout(10)->retry([250, 500], 2)->acceptJson()
            ->post($url, [
                'jsonrpc' => '2.0',
                'id' => 'exalaunch-distribution',
                'method' => $method,
                'params' => $params,
            ]);
        if (!$response->ok() || !is_array($response->json('result'))) {
            throw new RuntimeException("Solana RPC {$method} failed.");
        }
        return $response->json('result');
    }

    private function heliusAsset(string $mint): array
    {
        $key = trim((string) config('services.helius.api_key', ''));
        if ($key === '') {
            return [
                'status' => 'RPC_ONLY',
                'verified' => false,
                'reason' => 'HELIUS_CREDENTIALS_REQUIRED',
            ];
        }
        $url = rtrim((string) config('services.helius.base_url', ''), '/') . '/?api-key=' . rawurlencode($key);
        $response = $this->http()->timeout(10)->retry([250, 500], 2)->acceptJson()
            ->post($url, [
                'jsonrpc' => '2.0',
                'id' => 'exalaunch-distribution',
                'method' => 'getAsset',
                'params' => ['id' => $mint],
            ]);
        if (!$response->ok() || !is_array($response->json('result'))) {
            return [
                'status' => 'TEMPORARILY_UNAVAILABLE',
                'verified' => false,
            ];
        }
        $asset = $response->json('result');
        return [
            'status' => 'VERIFIED',
            'verified' => ($asset['id'] ?? '') === $mint,
            'content' => $asset['content'] ?? null,
            'authority' => $asset['authorities'] ?? [],
        ];
    }

    private function launchEvidence(ExaLaunchProject $project): array
    {
        $evidence = [];
        foreach ($project->launches()->latest()->limit(20)->get() as $launch) {
            $response = is_array($launch->provider_response) ? $launch->provider_response : [];
            $signature = $response['transaction_signature']
                ?? $response['signature']
                ?? $response['migration_transaction']
                ?? $response['graduation_transaction']
                ?? null;
            if (!is_string($signature) || trim($signature) === '') {
                continue;
            }
            $transaction = $this->solanaRpc('getTransaction', [$signature, ['encoding' => 'jsonParsed', 'maxSupportedTransactionVersion' => 0]]);
            $evidence[] = [
                'provider' => $launch->provider,
                'status' => $launch->status,
                'signature' => $signature,
                'verified' => is_array($transaction),
            ];
        }
        return $evidence;
    }

    private function visibility(string $visibility, string $status, array $payload, string $providerStatus): array
    {
        return [
            'provider_status' => $providerStatus,
            'token_visibility_status' => $visibility,
            'status' => $status,
            'provider_payload' => $payload,
        ];
    }

    private function record(ExaLaunchProject $project, ExaLaunchDistributionProvider $provider, array $payload): ExaLaunchDistributionRecord
    {
        $record = ExaLaunchDistributionRecord::query()->firstOrCreate(
            ['project_id' => $project->id, 'provider_id' => $provider->id],
            ['public_id' => (string) Str::uuid(), 'status' => 'UNKNOWN'],
        );
        $record->update([
            'status' => $payload['status'] ?? 'UNKNOWN',
            'token_visibility_status' => $payload['token_visibility_status'] ?? 'NOT_CHECKED',
            'external_url' => $payload['external_url'] ?? null,
            'price_usd' => $payload['price_usd'] ?? null,
            'liquidity_usd' => $payload['liquidity_usd'] ?? null,
            'volume_24h_usd' => $payload['volume_24h_usd'] ?? null,
            'market_cap_usd' => $payload['market_cap_usd'] ?? null,
            'fdv_usd' => $payload['fdv_usd'] ?? null,
            'txns_24h' => $payload['txns_24h'] ?? null,
            'pair_created_at' => $payload['pair_created_at'] ?? null,
            'last_checked_at' => now(),
            'last_verified_at' => in_array($payload['token_visibility_status'] ?? '', ['TOKEN_DETECTED', 'MARKET_DETECTED', 'TRADING_AVAILABLE', 'ATTRIBUTION_VERIFIED'], true) ? now() : null,
            'provider_payload' => $payload['provider_payload'] ?? [],
        ]);
        return $record->fresh(['provider', 'verifications']);
    }

    private function decimal(mixed $value): ?string
    {
        if ($value === null || $value === '') return null;
        return is_numeric($value) ? FinancialDecimal::normalize((string) $value) : null;
    }

    private function http()
    {
        $bundle = trim((string) config('exalaunch.distribution.ca_bundle', ''));
        return $bundle !== '' ? Http::withOptions(['verify' => $bundle]) : Http::withOptions(['verify' => true]);
    }

    private function isSolanaMint(string $mint): bool
    {
        return preg_match('/^[1-9A-HJ-NP-Za-km-z]{32,44}$/', $mint) === 1;
    }
}
