<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class MarketIntelligenceDataTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        Config::set('cache.default', 'array');
        Config::set('services.options_market.cache_store', 'array');
        Config::set('services.helius.cache_store', 'array');
    }

    public function test_options_market_returns_live_provider_fields_and_never_enables_execution(): void
    {
        Http::fake([
            'eapi.binance.com/eapi/v1/exchangeInfo*' => Http::response([
                'optionSymbols' => [
                    [
                        'symbol' => 'BTC-261225-85000-C',
                        'underlying' => 'BTCUSDT',
                        'side' => 'CALL',
                        'strikePrice' => '85000',
                        'expiryDate' => (int) (strtotime('2026-12-25 UTC') * 1000),
                        'status' => 'TRADING',
                        'quoteAsset' => 'USDT',
                    ],
                    [
                        'symbol' => 'SOL-261225-100-C',
                        'underlying' => 'SOLUSDT',
                        'side' => 'CALL',
                        'strikePrice' => '100',
                        'expiryDate' => (int) (strtotime('2026-12-25 UTC') * 1000),
                        'status' => 'TRADING',
                    ],
                ],
            ]),
            'eapi.binance.com/eapi/v1/ticker*' => Http::response([
                ['symbol' => 'BTC-261225-85000-C', 'bidPrice' => '45', 'askPrice' => '50', 'lastPrice' => '49', 'volume' => '21.4', 'amount' => '981', 'exercisePrice' => '46450'],
            ]),
            'eapi.binance.com/eapi/v1/mark*' => Http::response([
                ['symbol' => 'BTC-261225-85000-C', 'markPrice' => '47', 'markIV' => '0.5', 'delta' => '0.3', 'gamma' => '0.02', 'theta' => '-8.6', 'vega' => '2.1'],
            ]),
        ]);

        $this->getJson('/api/v1/options/market?underlying=BTC')
            ->assertOk()
            ->assertJsonPath('data.execution_enabled', false)
            ->assertJsonPath('data.contracts.0.symbol', 'BTC-261225-85000-C')
            ->assertJsonPath('data.contracts.0.greeks.theta', '-8.6')
            ->assertJsonPath('data.contracts.0.bid_price', '45')
            ->assertJsonCount(1, 'data.contracts');

        $this->postJson('/api/v1/options/orders', ['symbol' => 'BTC-261225-85000-C', 'side' => 'BUY'])
            ->assertForbidden()
            ->assertJsonPath('execution_enabled', false)
            ->assertJsonPath('message', 'Options trading coming soon.');
        $this->deleteJson('/api/v1/options/orders/any-order-id')
            ->assertForbidden()
            ->assertJsonPath('execution_enabled', false);
    }

    public function test_smart_money_does_not_invent_activity_without_helius_configuration(): void
    {
        Config::set('services.helius.api_key', '');
        Config::set('services.helius.solana_wallets', []);
        Http::preventStrayRequests();

        $this->getJson('/api/v1/smart-money/solana/activity')
            ->assertOk()
            ->assertJsonPath('data.status', 'not_configured')
            ->assertJsonPath('data.reason', 'helius_key_required')
            ->assertJsonPath('data.whale_activity', [])
            ->assertJsonPath('data.on_chain_activity', [])
            ->assertJsonPath('data.verified_smart_money', [])
            ->assertJsonPath('data.verification.confidence', null);
    }

    public function test_helius_activity_distinguishes_swaps_transfers_and_qualifying_whales(): void
    {
        $wallet = '11111111111111111111111111111111';
        Config::set('services.helius.api_key', 'test-server-key');
        Config::set('services.helius.solana_wallets', [$wallet]);
        Config::set('services.helius.whale_threshold_sol', 10);
        Http::fake([
            'api-mainnet.helius-rpc.com/v0/addresses/*/transactions*' => Http::response([
                [
                    'signature' => 'swap-signature',
                    'timestamp' => 1796600000,
                    'slot' => 123,
                    'type' => 'SWAP',
                    'events' => ['swap' => [
                        'tokenInputs' => [['mint' => 'usdc-mint', 'symbol' => 'USDC', 'tokenAmount' => 100]],
                        'tokenOutputs' => [['mint' => 'asset-mint', 'symbol' => 'ASSET', 'tokenAmount' => 2]],
                    ]],
                    'nativeTransfers' => [],
                    'tokenTransfers' => [],
                ],
                [
                    'signature' => 'large-transfer-signature',
                    'timestamp' => 1796599000,
                    'slot' => 122,
                    'type' => 'TRANSFER',
                    'nativeTransfers' => [[
                        'fromUserAccount' => $wallet,
                        'toUserAccount' => '22222222222222222222222222222222',
                        'amount' => 15000000000,
                    ]],
                    'tokenTransfers' => [],
                ],
            ]),
        ]);

        $response = $this->getJson('/api/v1/smart-money/solana/activity')
            ->assertOk()
            ->assertJsonPath('data.status', 'healthy')
            ->assertJsonPath('data.on_chain_activity.0.classification', 'purchase')
            ->assertJsonPath('data.on_chain_activity.1.native_sol_direction', 'outflow')
            ->assertJsonPath('data.whale_activity.0.signature', 'large-transfer-signature')
            ->assertJsonPath('data.verified_smart_money', []);

        $this->assertStringNotContainsString('test-server-key', $response->getContent());
    }
}
