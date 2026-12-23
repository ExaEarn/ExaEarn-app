<?php

declare(strict_types=1);

namespace App\Services\Custody;

use Illuminate\Support\Facades\Http;
use RuntimeException;

class RpcBlockchainProvider implements BlockchainProviderInterface
{
    public function providerId(): string
    {
        return 'configured_rpc';
    }

    public function providerState(string $network): string
    {
        $health = $this->healthCheck();
        return (($health['state'] ?? null) === 'HEALTHY') ? 'HEALTHY' : 'OFFLINE';
    }

    public function healthCheck(): array
    {
        $networks = (array) config('custody.network_rpc', []);
        $healthy = 0;
        $total = 0;
        foreach ($networks as $network => $settings) {
            $total++;
            try {
                $provider = $this->rpcUrl($network);
                if ($provider === '') {
                    continue;
                }
                $result = $this->jsonRpc($network, 'eth_chainId', []);
                $chainId = is_string($result) ? (int) hexdec(substr($result, 2)) : null;
                $expected = (int) (config("custody.networks.{$network}.chain_id") ?: 0);
                if ($expected > 0 && $chainId !== $expected) {
                    continue;
                }
                $healthy++;
            } catch (\Throwable) {
                continue;
            }
        }

        return ['state' => $healthy > 0 ? 'HEALTHY' : 'OFFLINE', 'healthy_networks' => $healthy, 'configured_networks' => $total];
    }

    public function getLatestBlock(string $network): array
    {
        $height = $this->jsonRpc($network, 'eth_blockNumber', []);
        return ['network' => strtolower($network), 'height' => is_string($height) ? (int) hexdec(substr($height, 2)) : 0];
    }

    public function getFinalizedHeight(string $network): int
    {
        $latest = $this->getLatestBlock($network);
        $required = (int) config("custody.networks.{$network}.finality_confirmations", 1);
        return max(0, ((int) $latest['height']) - $required);
    }

    public function validateAddress(string $network, string $address, ?string $memoTag = null): bool
    {
        $network = strtolower($network);
        $family = (string) config("custody.networks.{$network}.family");
        if ($network === 'xrpl' && ($memoTag === null || $memoTag === '') && (bool) config("custody.networks.{$network}.memo_required")) {
            return false;
        }

        return match ($family) {
            'evm' => preg_match('/^0x[a-fA-F0-9]{40}$/', $address) === 1,
            'utxo' => strlen($address) >= 26 && strlen($address) <= 90,
            'solana' => strlen($address) >= 32 && strlen($address) <= 44,
            'xrpl' => str_starts_with($address, 'r') && strlen($address) >= 25,
            'tron' => str_starts_with($address, 'T') && strlen($address) >= 30,
            'ton' => strlen($address) >= 20,
            default => false,
        };
    }

    public function getTransaction(string $network, string $txHash): array
    {
        $receipt = $this->jsonRpc($network, 'eth_getTransactionReceipt', [$txHash]);
        return is_array($receipt) ? $receipt : ['network' => strtolower($network), 'tx_hash' => $txHash, 'status' => 'NOT_FOUND'];
    }

    public function getTransactionStatus(string $network, string $txHash): array
    {
        $receipt = $this->getTransaction($network, $txHash);
        if (!is_array($receipt) || !isset($receipt['blockNumber'])) {
            return ['network' => strtolower($network), 'tx_hash' => $txHash, 'status' => 'CONFIRMING', 'confirmations' => 0];
        }
        $latest = $this->getLatestBlock($network);
        $block = is_string($receipt['blockNumber'] ?? null) ? (int) hexdec(substr($receipt['blockNumber'], 2)) : 0;
        $confirmations = max(0, ((int) $latest['height']) - $block + 1);
        $required = (int) config("custody.networks.{$network}.required_confirmations", 1);
        $success = ($receipt['status'] ?? null) === '0x1';
        return [
            'network' => strtolower($network),
            'tx_hash' => $txHash,
            'status' => !$success ? 'FAILED' : ($confirmations >= $required ? 'CONFIRMED' : 'CONFIRMING'),
            'confirmations' => $confirmations,
        ];
    }

    public function estimateNetworkFee(string $network, string $asset, string $amount): string
    {
        $gasPrice = $this->jsonRpc($network, 'eth_gasPrice', []);
        if (is_string($gasPrice) && str_starts_with($gasPrice, '0x')) {
            $wei = hexdec(substr($gasPrice, 2));
            return (string) round($wei / 1000000000000000000, 18);
        }
        return (string) config('custody.fees.default_network_fee', '0');
    }

    public function broadcastTransaction(string $network, array $signedTransaction): array
    {
        if ((string) config("custody.networks.".strtolower($network).".family") !== 'evm') {
            throw new RuntimeException('RPC broadcasting is not implemented for this network family.');
        }

        $serialized = $signedTransaction['serialized']
            ?? $signedTransaction['signed_transaction']['serialized']
            ?? null;
        if (!is_string($serialized) || !str_starts_with($serialized, '0x')) {
            throw new RuntimeException('RPC broadcasting requires a 0x-prefixed serialized signed transaction.');
        }
        $txHash = $this->jsonRpc($network, 'eth_sendRawTransaction', [$serialized]);
        if (!is_string($txHash) || !preg_match('/^0x[a-fA-F0-9]{64}$/', $txHash)) {
            throw new RuntimeException('RPC provider returned an invalid broadcast transaction hash.');
        }

        return ['tx_hash' => $txHash, 'status' => 'BROADCASTED', 'provider' => $this->providerId()];
    }

    public function getWalletBalance(string $network, string $asset, string $address): string
    {
        $balance = $this->jsonRpc($network, 'eth_getBalance', [$address, 'latest']);
        if (!is_string($balance) || !str_starts_with($balance, '0x')) {
            throw new RuntimeException('RPC provider returned an invalid wallet balance.');
        }
        return (string) bcdiv((string) hexdec(substr($balance, 2)), '1000000000000000000', 18);
    }

    public function getRequiredConfirmations(string $network, string $asset): int
    {
        return (int) config("custody.networks.{$network}.required_confirmations", 1);
    }

    private function rpcUrl(string $network): string
    {
        $network = strtolower($network);
        $config = (array) config("custody.network_rpc.{$network}", []);
        $primary = trim((string) ($config['primary'] ?? ''));
        if ($primary !== '') {
            return $primary;
        }
        $rpcVar = strtoupper($network).'_RPC_URL';
        return trim((string) env($rpcVar, ''));
    }

    private function jsonRpc(string $network, string $method, array $params): mixed
    {
        $payload = [
            'jsonrpc' => '2.0',
            'id' => 1,
            'method' => $method,
            'params' => $params,
        ];
        $settings = (array) config("custody.network_rpc.{$network}", []);
        $urls = array_values(array_unique(array_filter([
            (string) ($settings['primary'] ?? ''),
            (string) ($settings['backup'] ?? ''),
        ])));
        if (count($urls) === 0) {
            $fallback = $this->rpcUrl($network);
            if ($fallback !== '') {
                $urls[] = $fallback;
            }
        }
        if (count($urls) === 0) {
            throw new RuntimeException("No RPC endpoint is configured for {$network}.");
        }

        $lastError = null;
        foreach ($urls as $url) {
            try {
                $response = Http::timeout((int) config('custody.providers.default_timeout_seconds', 8))
                    ->acceptJson()
                    ->post($url, $payload);
                if (!$response->successful()) {
                    throw new RuntimeException("RPC {$method} returned HTTP {$response->status()}.");
                }
                $json = $response->json();
                if (!is_array($json) || array_key_exists('error', $json)) {
                    throw new RuntimeException('RPC provider returned an invalid JSON-RPC response.');
                }
                return $json['result'] ?? null;
            } catch (\Throwable $exception) {
                $lastError = $exception;
            }
        }
        throw new RuntimeException("All RPC endpoints failed for {$network}: ".($lastError?->getMessage() ?: 'unknown error'));
    }
}
