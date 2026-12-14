<?php

declare(strict_types=1);

namespace App\Services\Options;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class BinanceOptionsMarketDataService
{
    private const UNDERLYINGS = ['BTC', 'ETH'];
    private const INTERVALS = ['1m', '3m', '5m', '15m', '30m', '1h', '4h', '1d'];

    public function market(string $underlying): array
    {
        $underlying = $this->normalizeUnderlying($underlying);
        $exchangeInfo = $this->fetch('exchange-info', '/eapi/v1/exchangeInfo', [], 60);
        $tickers = $this->fetch('tickers', '/eapi/v1/ticker', [], 10);
        $marks = $this->fetch('marks', '/eapi/v1/mark', [], 10);
        $tickerBySymbol = $this->indexBySymbol($tickers['data']);
        $markBySymbol = $this->indexBySymbol($marks['data']);
        $contracts = [];

        foreach ((array) ($exchangeInfo['data']['optionSymbols'] ?? []) as $symbol) {
            if (
                !is_array($symbol)
                || ($symbol['underlying'] ?? null) !== $underlying . 'USDT'
                || ($symbol['status'] ?? null) !== 'TRADING'
                || (int) ($symbol['expiryDate'] ?? 0) <= (int) floor(microtime(true) * 1000)
            ) {
                continue;
            }

            $contractSymbol = (string) ($symbol['symbol'] ?? '');
            $ticker = $tickerBySymbol[$contractSymbol] ?? [];
            $mark = $markBySymbol[$contractSymbol] ?? [];
            $contracts[] = [
                'symbol' => $contractSymbol,
                'underlying' => $underlying,
                'type' => ($symbol['side'] ?? '') === 'CALL' ? 'CALL' : 'PUT',
                'strike_price' => $symbol['strikePrice'] ?? null,
                'expiration' => (int) $symbol['expiryDate'],
                'quote_asset' => $symbol['quoteAsset'] ?? 'USDT',
                'bid_price' => $ticker['bidPrice'] ?? null,
                'ask_price' => $ticker['askPrice'] ?? null,
                'last_price' => $ticker['lastPrice'] ?? null,
                'mark_price' => $mark['markPrice'] ?? null,
                'implied_volatility' => $this->usableNumber($mark['markIV'] ?? null),
                'greeks' => [
                    'delta' => $this->usableNumber($mark['delta'] ?? null),
                    'gamma' => $this->usableNumber($mark['gamma'] ?? null),
                    'theta' => $this->usableNumber($mark['theta'] ?? null, true),
                    'vega' => $this->usableNumber($mark['vega'] ?? null),
                ],
                'underlying_price' => $ticker['exercisePrice'] ?? null,
                'volume_24h' => $ticker['volume'] ?? null,
                'volume_quote_24h' => $ticker['amount'] ?? null,
                'open_interest' => null,
                'source' => 'Binance Options',
            ];
        }

        usort($contracts, static fn (array $a, array $b): int =>
            [$a['expiration'], (float) $a['strike_price'], $a['type']]
            <=> [$b['expiration'], (float) $b['strike_price'], $b['type']]
        );

        return [
            'underlying' => $underlying,
            'contracts' => $contracts,
            'updated_at' => max($exchangeInfo['fetched_at'], $tickers['fetched_at'], $marks['fetched_at']),
            'stale' => $exchangeInfo['stale'] || $tickers['stale'] || $marks['stale'],
            'source' => 'Binance Options',
            'execution_enabled' => false,
        ];
    }

    public function openInterest(string $underlying, string $expiration): array
    {
        $underlying = $this->normalizeUnderlying($underlying);
        if (!preg_match('/^\d{6}$/', $expiration)) {
            throw new \InvalidArgumentException('Expiration must use Binance YYMMDD format.');
        }

        $exchangeInfo = $this->fetch('exchange-info', '/eapi/v1/exchangeInfo', [], 60);
        $validExpirations = [];
        foreach ((array) ($exchangeInfo['data']['optionSymbols'] ?? []) as $symbol) {
            if (($symbol['underlying'] ?? null) === $underlying . 'USDT' && isset($symbol['expiryDate'])) {
                $validExpirations[gmdate('ymd', (int) ($symbol['expiryDate'] / 1000))] = true;
            }
        }
        if (!isset($validExpirations[$expiration])) {
            throw new \InvalidArgumentException('Expiration is not available for this underlying.');
        }

        $result = $this->fetch(
            'open-interest-' . $underlying . '-' . $expiration,
            '/eapi/v1/openInterest',
            ['underlyingAsset' => $underlying, 'expiration' => $expiration],
            15,
        );

        return [
            'underlying' => $underlying,
            'expiration' => $expiration,
            'contracts' => array_values(array_filter((array) $result['data'], static fn ($row): bool =>
                is_array($row) && isset($row['symbol'])
            )),
            'updated_at' => $result['fetched_at'],
            'stale' => $result['stale'],
            'source' => 'Binance Options',
        ];
    }

    public function orderBook(string $symbol, int $limit = 20): array
    {
        $symbol = $this->assertKnownSymbol($symbol);
        $limit = max(5, min(100, $limit));
        $result = $this->fetch(
            'depth-' . $symbol . '-' . $limit,
            '/eapi/v1/depth',
            ['symbol' => $symbol, 'limit' => $limit],
            5,
        );

        return [
            'symbol' => $symbol,
            'bids' => $result['data']['bids'] ?? [],
            'asks' => $result['data']['asks'] ?? [],
            'updated_at' => $result['fetched_at'],
            'stale' => $result['stale'],
            'source' => 'Binance Options',
        ];
    }

    public function candles(string $symbol, string $interval, int $limit = 100): array
    {
        $symbol = $this->assertKnownSymbol($symbol);
        if (!in_array($interval, self::INTERVALS, true)) {
            throw new \InvalidArgumentException('Unsupported candle interval.');
        }

        $limit = max(1, min(500, $limit));
        $result = $this->fetch(
            'klines-' . $symbol . '-' . $interval . '-' . $limit,
            '/eapi/v1/klines',
            ['symbol' => $symbol, 'interval' => $interval, 'limit' => $limit],
            15,
        );

        return [
            'symbol' => $symbol,
            'candles' => array_values(array_filter((array) $result['data'], static fn ($row): bool =>
                is_array($row) && count($row) >= 6
            )),
            'updated_at' => $result['fetched_at'],
            'stale' => $result['stale'],
            'source' => 'Binance Options',
        ];
    }

    public function health(): array
    {
        $result = $this->fetch('exchange-info', '/eapi/v1/exchangeInfo', [], 60);

        return [
            'provider' => 'Binance Options',
            'status' => $result['stale'] ? 'stale' : 'healthy',
            'updated_at' => $result['fetched_at'],
        ];
    }

    private function normalizeUnderlying(string $underlying): string
    {
        $underlying = strtoupper(trim($underlying));
        if (str_ends_with($underlying, 'USDT')) {
            $underlying = substr($underlying, 0, -4);
        }
        if (!in_array($underlying, self::UNDERLYINGS, true)) {
            throw new \InvalidArgumentException('Only BTC and ETH options are currently supported.');
        }

        return $underlying;
    }

    private function assertKnownSymbol(string $symbol): string
    {
        $symbol = strtoupper(trim($symbol));
        if (!preg_match('/^(BTC|ETH)-\d{6}-\d+-[CP]$/', $symbol)) {
            throw new \InvalidArgumentException('Only Binance BTC and ETH option contracts are supported.');
        }

        $exchangeInfo = $this->fetch('exchange-info', '/eapi/v1/exchangeInfo', [], 60);
        foreach ((array) ($exchangeInfo['data']['optionSymbols'] ?? []) as $item) {
            if (($item['symbol'] ?? null) === $symbol && ($item['status'] ?? null) === 'TRADING') {
                return $symbol;
            }
        }

        throw new \InvalidArgumentException('The option contract is not active on Binance.');
    }

    private function indexBySymbol(array $rows): array
    {
        $indexed = [];
        foreach ($rows as $row) {
            if (is_array($row) && isset($row['symbol'])) {
                $indexed[(string) $row['symbol']] = $row;
            }
        }

        return $indexed;
    }

    private function usableNumber(mixed $value, bool $allowNegative = false): mixed
    {
        if (!is_numeric($value) || (!$allowNegative && (float) $value < 0)) {
            return null;
        }

        return $value;
    }

    private function fetch(string $key, string $path, array $query, int $ttl): array
    {
        $store = Cache::store((string) config('services.options_market.cache_store'));
        $cacheKey = 'market-intelligence:binance-options:' . $key . ':' . hash('sha256', json_encode($query, JSON_THROW_ON_ERROR));
        $staleKey = $cacheKey . ':stale';
        $cached = $store->get($cacheKey);
        if (is_array($cached)) {
            return $cached + ['stale' => false];
        }

        $url = rtrim((string) config('services.options_market.url'), '/') . $path;
        try {
            $response = Http::acceptJson()
                ->timeout((int) config('services.options_market.timeout_seconds', 8))
                ->get($url, $query);
        } catch (ConnectionException $exception) {
            return $this->staleOrFail($store->get($staleKey), $exception);
        }

        if (!$response->successful()) {
            return $this->staleOrFail($store->get($staleKey), new RuntimeException(
                'Binance Options returned HTTP ' . $response->status() . '.',
            ));
        }

        $data = $response->json();
        if (!is_array($data) || isset($data['code'])) {
            return $this->staleOrFail($store->get($staleKey), new RuntimeException('Binance Options returned an invalid response.'));
        }

        $record = ['data' => $data, 'fetched_at' => now()->toISOString()];
        $store->put($cacheKey, $record, $ttl);
        $store->put($staleKey, $record, (int) config('services.options_market.stale_ttl_seconds', 120));

        return $record + ['stale' => false];
    }

    private function staleOrFail(mixed $stale, \Throwable $exception): array
    {
        if (is_array($stale) && isset($stale['data'], $stale['fetched_at'])) {
            return $stale + ['stale' => true];
        }

        throw new RuntimeException('Binance Options market data is temporarily unavailable.', 0, $exception);
    }
}
