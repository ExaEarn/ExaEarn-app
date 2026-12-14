<?php

declare(strict_types=1);

namespace App\Services\Custody;

use Illuminate\Support\Facades\DB;

class BlockchainProviderManager
{
    public function __construct(
        private readonly DevelopmentBlockchainProvider $developmentProvider,
        private readonly RpcBlockchainProvider $rpcProvider,
    )
    {
    }

    public function providerFor(string $network): BlockchainProviderInterface
    {
        $rpcUrl = (string) config("custody.network_rpc.{$network}.primary", '');
        $rpcEnabled = $rpcUrl !== '' && (bool) config('custody.production_enabled', false);
        $provider = $rpcEnabled ? $this->rpcProvider : $this->developmentProvider;
        DB::table('blockchain_providers')->updateOrInsert(
            ['provider_id' => $provider->providerId().':'.$network],
            [
                'network' => strtolower($network),
                'name' => $rpcEnabled ? 'Configured RPC provider' : 'Development provider',
                'type' => $rpcEnabled ? 'rpc' : 'development',
                'state' => $provider->providerState($network),
                'priority' => 999,
                'capabilities' => json_encode(['broadcast' => app()->environment(['local', 'testing'])], JSON_THROW_ON_ERROR),
                'updated_at' => now(),
                'created_at' => now(),
            ]
        );

        return $provider;
    }

    public function health(): array
    {
        return (array) DB::table('blockchain_providers')->orderBy('network')->get()->map(fn ($row) => (array) $row)->all();
    }
}
