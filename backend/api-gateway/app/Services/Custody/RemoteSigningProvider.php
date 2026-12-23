<?php

declare(strict_types=1);

namespace App\Services\Custody;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

class RemoteSigningProvider implements SigningProviderInterface
{
    public function providerId(): string
    {
        return 'external_signer';
    }

    public function supportsNetwork(string $network): bool
    {
        $network = strtolower($network);
        $capabilities = (array) config('custody.signing.network_capabilities', []);
        $capability = $capabilities[$network] ?? null;

        return (string) config("custody.networks.{$network}.family") === 'evm'
            && is_array($capability)
            && ($capability['verified'] ?? false) === true
            && ($capability['algorithm'] ?? null) === 'ECDSA'
            && ($capability['curve'] ?? null) === 'secp256k1'
            && ($capability['hash'] ?? null) === 'keccak256'
            && is_string($capability['derivation_path'] ?? null)
            && $capability['derivation_path'] !== ''
            && ($capability['signature_encoding'] ?? null) === 'rlp-eip155'
            && ($capability['transaction_format'] ?? null) === 'evm-raw-transaction';
    }

    public function healthCheck(): array
    {
        try {
            $response = $this->send('GET', '/v1/health', []);
        } catch (ConnectionException $exception) {
            Log::warning('Isolated custody signer is unreachable.', ['exception' => $exception::class]);

            return ['state' => 'OFFLINE', 'signing_enabled' => false];
        }

        if (!$response->successful()) {
            return ['state' => 'OFFLINE', 'signing_enabled' => false, 'http_status' => $response->status()];
        }

        $health = $response->json();
        if (!is_array($health)) {
            return ['state' => 'OFFLINE', 'signing_enabled' => false];
        }

        $supportedNetworks = [];
        $advertisedNetworks = (array) data_get($health, 'capabilities.networks', []);
        foreach ((array) config('custody.signing.network_capabilities', []) as $network => $expected) {
            $advertised = $advertisedNetworks[$network] ?? null;
            if ($this->supportsNetwork((string) $network)
                && is_array($advertised)
                && ($advertised['algorithm'] ?? null) === ($expected['algorithm'] ?? null)
                && ($advertised['curve'] ?? null) === ($expected['curve'] ?? null)
                && ($advertised['hash'] ?? null) === ($expected['hash'] ?? null)
                && ($advertised['derivation_path'] ?? null) === ($expected['derivation_path'] ?? null)
                && ($advertised['signature_encoding'] ?? null) === ($expected['signature_encoding'] ?? null)
                && ($advertised['transaction_format'] ?? null) === ($expected['transaction_format'] ?? null)
                && ($advertised['verified'] ?? false) === true
                && ($expected['verified'] ?? false) === true) {
                $supportedNetworks[] = (string) $network;
            }
        }
        $providerMatches = ($health['provider'] ?? null) === $this->providerId();
        $signingEnabled = ($health['signing_enabled'] ?? false) === true
            && $providerMatches
            && count($supportedNetworks) > 0;

        return [
            'state' => ($health['state'] ?? null) === 'HEALTHY' ? 'HEALTHY' : 'OFFLINE',
            'signing_enabled' => $signingEnabled,
            'supported_networks' => $supportedNetworks,
        ];
    }

    public function getPublicKey(string $network, string $walletReference): string
    {
        if (!$this->supportsNetwork($network)) {
            throw new RuntimeException('The external signer has no verified key adapter for this network.');
        }

        $path = '/v1/wallets/'.rawurlencode($network).'/'.rawurlencode($walletReference).'/public-key';
        $response = $this->send('GET', $path, []);
        $response->throw();

        $publicKey = $response->json('public_key');
        if (!is_string($publicKey) || $publicKey === '') {
            throw new RuntimeException('The isolated custody signer returned an invalid public key response.');
        }

        return $publicKey;
    }

    public function signTransaction(string $network, array $unsignedTransaction, array $policyContext = []): array
    {
        $network = strtolower($network);
        if (!$this->supportsNetwork($network)) {
            throw new RuntimeException('The external signer has no verified transaction adapter for this network.');
        }

        $health = $this->healthCheck();
        if (($health['state'] ?? null) !== 'HEALTHY'
            || ($health['signing_enabled'] ?? false) !== true
            || !in_array($network, (array) ($health['supported_networks'] ?? []), true)) {
            throw new RuntimeException('The external signer is not authorized and healthy for this network.');
        }

        $response = $this->send('POST', '/v1/sign', [
            'network' => $network,
            'unsigned_transaction' => $unsignedTransaction,
            'policy_context' => $policyContext,
        ]);
        $response->throw();

        $result = $response->json();
        if (!is_array($result)
            || !is_array($result['signed_transaction'] ?? null)
            || ($result['provider'] ?? null) !== $this->providerId()) {
            throw new RuntimeException('The isolated custody signer returned an invalid signing response.');
        }
        $serialized = $result['signed_transaction']['serialized'] ?? null;
        if (!is_string($serialized) || !preg_match('/^0x(?:[a-fA-F0-9]{2})+$/', $serialized)) {
            throw new RuntimeException('The external signer did not return a serialized EVM transaction.');
        }

        return $result;
    }

    private function send(string $method, string $path, array $payload): Response
    {
        $config = (array) config('custody.remote_signer', []);
        $baseUrl = rtrim((string) ($config['url'] ?? ''), '/');
        if (!str_starts_with($baseUrl, 'https://') || parse_url($baseUrl, PHP_URL_HOST) === false) {
            throw new RuntimeException('The isolated custody signer must be configured with an HTTPS URL.');
        }

        $caFile = $this->requiredReadableFile($config, 'ca_file');
        $certificateFile = $this->requiredReadableFile($config, 'client_certificate_file');
        $keyFile = $this->requiredReadableFile($config, 'client_key_file');
        $hmacKeyFile = $this->requiredReadableFile($config, 'hmac_key_file');
        $secret = file_get_contents($hmacKeyFile);
        if ($secret === false || strlen($secret) < 32) {
            throw new RuntimeException('The custody signer HMAC key file must contain at least 32 bytes.');
        }

        $timestamp = (string) time();
        $nonce = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $body = $method === 'POST'
            ? json_encode($payload, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)
            : '';
        $bodyHash = hash('sha256', $body);
        $canonical = implode("\n", [$timestamp, $nonce, $method, $path, $bodyHash]);
        $signature = hash_hmac('sha256', $canonical, $secret);

        $client = Http::acceptJson()
            ->withHeaders([
                'X-ExaEarn-Timestamp' => $timestamp,
                'X-ExaEarn-Nonce' => $nonce,
                'X-ExaEarn-Signature' => $signature,
            ])
            ->withOptions([
                'verify' => $caFile,
                'cert' => $certificateFile,
                'ssl_key' => $keyFile,
                'allow_redirects' => false,
            ])
            ->timeout(max(1, (int) ($config['timeout_seconds'] ?? 5)));

        return $client->withBody($body, 'application/json')->send($method, $baseUrl.$path);
    }

    private function requiredReadableFile(array $config, string $key): string
    {
        $path = (string) ($config[$key] ?? '');
        if ($path === '' || !is_file($path) || !is_readable($path)) {
            throw new RuntimeException("Custody signer configuration file [{$key}] is missing or unreadable.");
        }

        return $path;
    }
}
