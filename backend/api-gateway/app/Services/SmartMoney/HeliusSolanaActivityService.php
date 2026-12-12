<?php

declare(strict_types=1);

namespace App\Services\SmartMoney;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class HeliusSolanaActivityService
{
    public function activity(): array
    {
        $apiKey = trim((string) config('services.helius.api_key'));
        $wallets = array_slice(array_values(array_unique(array_filter(
            (array) config('services.helius.solana_wallets', []),
            static fn ($wallet): bool => is_string($wallet) && self::validAddress(trim($wallet)),
        ))), 0, max(1, (int) config('services.helius.max_wallets', 10)));

        if ($apiKey === '' || $wallets === []) {
            return $this->emptyResponse($apiKey === '' ? 'helius_key_required' : 'tracked_wallets_required');
        }

        $transactions = [];
        $health = 'healthy';
        foreach ($wallets as $wallet) {
            $response = $this->transactionsForWallet($wallet, $apiKey);
            if ($response['stale']) {
                $health = 'stale';
            }
            foreach ($response['data'] as $transaction) {
                if (!is_array($transaction) || empty($transaction['signature'])) {
                    continue;
                }
                $transactions[] = $this->normalizeTransaction($wallet, $transaction);
            }
        }

        $transactions = array_values(array_filter($transactions, static fn (array $row): bool =>
            $row['timestamp'] !== null && $row['type'] !== 'UNKNOWN'
        ));
        usort($transactions, static fn (array $a, array $b): int =>
            ($b['timestamp'] ?? 0) <=> ($a['timestamp'] ?? 0)
        );

        $whales = array_values(array_filter($transactions, static fn (array $row): bool =>
            (float) ($row['native_sol_amount'] ?? 0) >= (float) config('services.helius.whale_threshold_sol', 10)
        ));

        return [
            'network' => 'solana',
            'provider' => 'Helius',
            'status' => $health,
            'tracked_wallet_count' => count($wallets),
            'updated_at' => now()->toISOString(),
            'whale_threshold' => [
                'amount' => (float) config('services.helius.whale_threshold_sol', 10),
                'asset' => 'SOL',
                'method' => 'confirmed native SOL transfer total; token quantities are not converted to USD',
            ],
            'whale_activity' => $whales,
            'on_chain_activity' => $transactions,
            'verified_smart_money' => [],
            'verification' => [
                'status' => 'insufficient_evidence',
                'confidence' => null,
                'criteria' => [
                    'Requires complete historical swap inventory and realized P&L after fees.',
                    'Requires at least 180 days of history and 50 independently valued swaps.',
                    'Requires positive realized P&L and consistent profitable periods.',
                ],
                'message' => 'No wallets are classified as Smart Money until historical profitability can be independently verified.',
            ],
            'networks' => [
                'solana' => ['provider' => 'Helius', 'status' => $health],
                'ethereum' => ['provider' => 'Alchemy', 'status' => 'not_configured'],
                'bnb' => ['provider' => 'Alchemy', 'status' => 'not_configured'],
                'base' => ['provider' => 'Alchemy', 'status' => 'not_configured'],
            ],
            'source' => 'Helius Enhanced Transactions API',
            'stale' => $health === 'stale',
        ];
    }

    public function health(): array
    {
        $data = $this->activity();

        return [
            'provider' => 'Helius',
            'network' => 'solana',
            'status' => $data['status'],
            'tracked_wallet_count' => $data['tracked_wallet_count'],
            'reason' => $data['verification']['message'] ?? $data['reason'] ?? null,
            'updated_at' => $data['updated_at'],
        ];
    }

    public static function validAddress(string $address): bool
    {
        return preg_match('/^[1-9A-HJ-NP-Za-km-z]{32,44}$/', $address) === 1;
    }

    private function emptyResponse(string $reason): array
    {
        return [
            'network' => 'solana',
            'provider' => 'Helius',
            'status' => 'not_configured',
            'reason' => $reason,
            'tracked_wallet_count' => 0,
            'updated_at' => now()->toISOString(),
            'whale_threshold' => [
                'amount' => (float) config('services.helius.whale_threshold_sol', 10),
                'asset' => 'SOL',
            ],
            'whale_activity' => [],
            'on_chain_activity' => [],
            'verified_smart_money' => [],
            'verification' => [
                'status' => 'insufficient_evidence',
                'confidence' => null,
                'criteria' => [
                    'Requires complete historical swap inventory and realized P&L after fees.',
                    'Requires at least 180 days of history and 50 independently valued swaps.',
                    'Requires positive realized P&L and consistent profitable periods.',
                ],
                'message' => 'No wallets are classified as Smart Money until historical profitability can be independently verified.',
            ],
            'networks' => [
                'solana' => ['provider' => 'Helius', 'status' => 'not_configured'],
                'ethereum' => ['provider' => 'Alchemy', 'status' => 'not_configured'],
                'bnb' => ['provider' => 'Alchemy', 'status' => 'not_configured'],
                'base' => ['provider' => 'Alchemy', 'status' => 'not_configured'],
            ],
            'source' => 'Helius Enhanced Transactions API',
            'stale' => false,
        ];
    }

    private function transactionsForWallet(string $wallet, string $apiKey): array
    {
        $store = Cache::store((string) config('services.helius.cache_store'));
        $cacheKey = 'market-intelligence:helius:solana:' . hash('sha256', $wallet);
        $staleKey = $cacheKey . ':stale';
        $cached = $store->get($cacheKey);
        if (is_array($cached)) {
            return $cached + ['stale' => false];
        }

        $url = rtrim((string) config('services.helius.base_url'), '/')
            . '/v0/addresses/' . rawurlencode($wallet) . '/transactions';
        try {
            $response = Http::acceptJson()
                ->timeout((int) config('services.helius.timeout_seconds', 10))
                ->get($url, [
                    'api-key' => $apiKey,
                    'limit' => 100,
                    'commitment' => 'finalized',
                    'token-accounts' => 'balanceChanged',
                    'sort-order' => 'desc',
                ]);
        } catch (ConnectionException $exception) {
            return $this->staleOrFail($store->get($staleKey), $exception);
        }

        if (!$response->successful() || !is_array($response->json())) {
            return $this->staleOrFail(
                $store->get($staleKey),
                new RuntimeException('Helius returned HTTP ' . $response->status() . '.'),
            );
        }

        $record = ['data' => $response->json(), 'fetched_at' => now()->toISOString()];
        $store->put($cacheKey, $record, (int) config('services.helius.cache_ttl_seconds', 30));
        $store->put($staleKey, $record, (int) config('services.helius.stale_ttl_seconds', 300));

        return $record + ['stale' => false];
    }

    private function normalizeTransaction(string $wallet, array $transaction): array
    {
        $type = strtoupper((string) ($transaction['type'] ?? 'UNKNOWN'));
        $swap = $transaction['events']['swap'] ?? null;
        $isSwap = $type === 'SWAP' && is_array($swap);
        $nativeAmountLamportsIn = 0;
        $nativeAmountLamportsOut = 0;
        foreach ((array) ($transaction['nativeTransfers'] ?? []) as $transfer) {
            if (!is_array($transfer)) {
                continue;
            }
            $amount = max(0, (int) ($transfer['amount'] ?? 0));
            if (($transfer['toUserAccount'] ?? null) === $wallet) {
                $nativeAmountLamportsIn += $amount;
            }
            if (($transfer['fromUserAccount'] ?? null) === $wallet) {
                $nativeAmountLamportsOut += $amount;
            }
        }
        $timestamp = is_numeric($transaction['timestamp'] ?? null) ? (int) $transaction['timestamp'] : null;
        $signature = (string) $transaction['signature'];
        $hasTransfers = $nativeAmountLamportsIn > 0
            || $nativeAmountLamportsOut > 0
            || !empty($transaction['tokenTransfers']);
        $tokenInputs = $isSwap ? $this->normalizeSwapAmounts((array) ($swap['tokenInputs'] ?? [])) : [];
        $tokenOutputs = $isSwap ? $this->normalizeSwapAmounts((array) ($swap['tokenOutputs'] ?? [])) : [];

        return [
            'wallet_address' => $wallet,
            'signature' => $signature,
            'explorer_url' => 'https://solscan.io/tx/' . rawurlencode($signature),
            'timestamp' => $timestamp,
            'timestamp_iso' => $timestamp === null ? null : gmdate('c', $timestamp),
            'type' => $isSwap ? 'SWAP' : ($type === 'UNKNOWN' && !$hasTransfers ? 'UNKNOWN' : 'TRANSFER'),
            'classification' => $isSwap ? $this->swapClassification($tokenInputs, $tokenOutputs) : 'transfer',
            'token_inputs' => $tokenInputs,
            'token_outputs' => $tokenOutputs,
            'token_transfers' => $this->normalizeTransfers((array) ($transaction['tokenTransfers'] ?? []), $wallet),
            'native_sol_amount' => max($nativeAmountLamportsIn, $nativeAmountLamportsOut) > 0
                ? max($nativeAmountLamportsIn, $nativeAmountLamportsOut) / 1_000_000_000
                : null,
            'native_sol_direction' => $this->nativeDirection($wallet, (array) ($transaction['nativeTransfers'] ?? [])),
            'slot' => isset($transaction['slot']) ? (int) $transaction['slot'] : null,
            'commitment' => 'finalized',
            'source' => 'Helius Enhanced Transactions API',
        ];
    }

    private function normalizeSwapAmounts(array $amounts): array
    {
        return array_values(array_filter(array_map(static function ($amount): ?array {
            if (!is_array($amount)) {
                return null;
            }
            return [
                'mint' => $amount['mint'] ?? null,
                'symbol' => $amount['symbol'] ?? $amount['tokenSymbol'] ?? null,
                'amount' => $amount['tokenAmount'] ?? null,
            ];
        }, $amounts)));
    }

    private function normalizeTransfers(array $transfers, string $wallet): array
    {
        return array_values(array_filter(array_map(static function ($transfer) use ($wallet): ?array {
            if (!is_array($transfer)) {
                return null;
            }
            $from = $transfer['fromUserAccount'] ?? null;
            $to = $transfer['toUserAccount'] ?? null;
            if ($from !== $wallet && $to !== $wallet) {
                return null;
            }
            return [
                'mint' => $transfer['mint'] ?? null,
                'symbol' => $transfer['symbol'] ?? $transfer['tokenSymbol'] ?? null,
                'amount' => $transfer['tokenAmount'] ?? null,
                'direction' => $from === $wallet ? 'outflow' : 'inflow',
            ];
        }, $transfers)));
    }

    private function swapClassification(array $inputs, array $outputs): string
    {
        $inputIsQuote = $this->containsQuoteAsset($inputs);
        $outputIsQuote = $this->containsQuoteAsset($outputs);
        if ($inputIsQuote && !$outputIsQuote) {
            return 'purchase';
        }
        if (!$inputIsQuote && $outputIsQuote) {
            return 'sale';
        }

        return 'swap';
    }

    private function containsQuoteAsset(array $tokens): bool
    {
        $quoteSymbols = ['SOL', 'WSOL', 'USDC', 'USDT'];
        $quoteMints = [
            'So11111111111111111111111111111111111111112',
            'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        ];
        foreach ($tokens as $token) {
            if (in_array(strtoupper((string) ($token['symbol'] ?? '')), $quoteSymbols, true)) {
                return true;
            }
            if (in_array((string) ($token['mint'] ?? ''), $quoteMints, true)) {
                return true;
            }
        }

        return false;
    }

    private function nativeDirection(string $wallet, array $transfers): string
    {
        $incoming = 0;
        $outgoing = 0;
        foreach ($transfers as $transfer) {
            if (!is_array($transfer)) {
                continue;
            }
            $amount = max(0, (int) ($transfer['amount'] ?? 0));
            if (($transfer['toUserAccount'] ?? null) === $wallet) {
                $incoming += $amount;
            }
            if (($transfer['fromUserAccount'] ?? null) === $wallet) {
                $outgoing += $amount;
            }
        }
        if ($incoming > 0 && $outgoing > 0) {
            return 'inflow_and_outflow';
        }
        if ($incoming > 0) {
            return 'inflow';
        }
        if ($outgoing > 0) {
            return 'outflow';
        }

        return 'none';
    }

    private function staleOrFail(mixed $stale, \Throwable $exception): array
    {
        if (is_array($stale) && isset($stale['data'], $stale['fetched_at'])) {
            return $stale + ['stale' => true];
        }

        throw new RuntimeException('Helius Solana activity is temporarily unavailable.', 0, $exception);
    }
}
