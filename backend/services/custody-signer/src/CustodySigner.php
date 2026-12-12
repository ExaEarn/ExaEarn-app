<?php

declare(strict_types=1);

namespace ExaEarn\CustodySigner;

use PDO;
use PDOException;
use RuntimeException;
use Throwable;

final class ProtocolException extends RuntimeException
{
    public function __construct(
        public readonly int $httpStatus,
        public readonly string $errorCode,
    ) {
        parent::__construct($errorCode);
    }
}

final class CustodySigner
{
    private string $hmacKeyFile;
    private string $replayDatabase;
    private string $policyFile;
    private int $clockSkewSeconds;

    public function __construct(
        ?string $hmacKeyFile = null,
        ?string $replayDatabase = null,
        ?string $policyFile = null,
        ?int $clockSkewSeconds = null,
    ) {
        $this->hmacKeyFile = $hmacKeyFile ?? (string) getenv('CUSTODY_HMAC_KEY_FILE');
        $this->replayDatabase = $replayDatabase ?? (string) getenv('CUSTODY_REPLAY_DATABASE');
        $this->policyFile = $policyFile ?? (string) getenv('CUSTODY_POLICY_FILE');
        $this->clockSkewSeconds = max(1, $clockSkewSeconds ?? (int) (getenv('CUSTODY_CLOCK_SKEW_SECONDS') ?: 30));
    }

    public function health(): array
    {
        $this->policy();
        $this->connectReplayDatabase();

        return [
            'state' => 'HEALTHY',
            'signing_enabled' => false,
            'signing_adapter_configured' => false,
        ];
    }

    public function verifyAndRecord(string $method, string $path, string $body, array $headers): void
    {
        if ($method !== 'POST' || $path !== '/v1/sign') {
            throw new ProtocolException(404, 'not_found');
        }
        if (strlen($body) > 32768) {
            throw new ProtocolException(413, 'request_too_large');
        }

        $timestamp = (string) ($headers['timestamp'] ?? '');
        $nonce = (string) ($headers['nonce'] ?? '');
        $signature = (string) ($headers['signature'] ?? '');
        if (!ctype_digit($timestamp) || abs(time() - (int) $timestamp) > $this->clockSkewSeconds) {
            throw new ProtocolException(401, 'stale_request');
        }
        $decodedNonce = base64_decode(strtr($nonce, '-_', '+/').'=', true);
        if (!preg_match('/^[A-Za-z0-9_-]{43}$/', $nonce) || $decodedNonce === false || strlen($decodedNonce) !== 32) {
            throw new ProtocolException(401, 'invalid_nonce');
        }
        if (!preg_match('/^[a-f0-9]{64}$/', $signature)) {
            throw new ProtocolException(401, 'invalid_signature');
        }

        $secret = $this->readSecret();
        $canonical = implode("\n", [$timestamp, $nonce, $method, $path, hash('sha256', $body)]);
        $expected = hash_hmac('sha256', $canonical, $secret);
        if (!hash_equals($expected, $signature)) {
            throw new ProtocolException(401, 'invalid_signature');
        }

        $database = $this->connectReplayDatabase();
        $database->exec('BEGIN IMMEDIATE');
        try {
            $expireBefore = time() - max(120, $this->clockSkewSeconds * 4);
            $delete = $database->prepare('DELETE FROM custody_request_nonces WHERE request_timestamp < :expiry');
            $delete->execute(['expiry' => $expireBefore]);

            $insert = $database->prepare('INSERT INTO custody_request_nonces (nonce, request_timestamp) VALUES (:nonce, :timestamp)');
            $insert->execute(['nonce' => $nonce, 'timestamp' => (int) $timestamp]);
            $database->exec('COMMIT');
        } catch (PDOException $exception) {
            $database->exec('ROLLBACK');
            if (str_contains(strtolower($exception->getMessage()), 'unique')) {
                throw new ProtocolException(409, 'replayed_request');
            }
            throw $exception;
        } catch (Throwable $exception) {
            $database->exec('ROLLBACK');
            throw $exception;
        }
    }

    public function validateIndependentPolicy(array $request, array $policy): void
    {
        if (!is_string($request['network'] ?? null) || !is_array($policy['networks'] ?? null)) {
            throw new ProtocolException(422, 'invalid_network_policy_request');
        }
        $network = strtolower($request['network']);
        $networkPolicy = $policy['networks'][$network] ?? null;
        if (!is_array($networkPolicy) || ($policy['signing_enabled'] ?? false) !== true || ($networkPolicy['withdrawals_enabled'] ?? false) !== true) {
            throw new ProtocolException(423, 'custody_policy_disabled');
        }
        if (($policy['transaction_decoder_installed'] ?? false) !== true) {
            throw new ProtocolException(501, 'independent_transaction_decoder_not_installed');
        }

        $transaction = $request['unsigned_transaction'] ?? null;
        if (!is_array($transaction)
            || !array_key_exists('chain_id', $transaction)
            || !is_string($transaction['asset'] ?? null)
            || !is_string($transaction['from_address'] ?? null)
            || !is_string($transaction['to_address'] ?? null)
            || !is_string($transaction['amount'] ?? null)
            || !is_string($transaction['network_fee'] ?? null)
            || !is_string($transaction['raw_transaction_base64'] ?? null)
            || $transaction['raw_transaction_base64'] === ''
            || base64_decode($transaction['raw_transaction_base64'], true) === false
            || (($networkPolicy['chain_id'] ?? null) === null && $transaction['chain_id'] !== null)
            || (($networkPolicy['chain_id'] ?? null) !== null && ($networkPolicy['chain_id'] ?? null) !== $transaction['chain_id'])) {
            throw new ProtocolException(422, 'transaction_not_fully_serialized');
        }

        $policyContext = $request['policy_context'] ?? null;
        $withdrawalId = is_array($policyContext) ? ($policyContext['withdrawal_id'] ?? null) : null;
        $allowedAssets = $networkPolicy['allowed_assets'] ?? null;
        if (!is_string($withdrawalId) || $withdrawalId === '' || !is_array($allowedAssets)
            || !in_array($transaction['asset'], $allowedAssets, true)) {
            throw new ProtocolException(403, 'asset_or_withdrawal_not_allowed');
        }
        $from = (string) $transaction['from_address'];
        $destination = (string) $transaction['to_address'];
        if (!in_array($from, (array) ($networkPolicy['allowed_from_addresses'] ?? []), true)
            || !in_array($destination, (array) ($networkPolicy['allowed_destinations'] ?? []), true)) {
            throw new ProtocolException(403, 'address_not_allowed_by_custody_policy');
        }
        $maximumAmount = $networkPolicy['maximum_amount'] ?? null;
        $maximumNetworkFee = $networkPolicy['maximum_network_fee'] ?? null;
        if (!is_string($maximumAmount) || !is_string($maximumNetworkFee)) {
            throw new RuntimeException('Custody transaction limits are missing from the network policy.');
        }
        if (!$this->decimalIsPositive($transaction['amount'])
            || !$this->decimalWithinLimit($transaction['amount'], $maximumAmount)
            || !$this->decimalWithinLimit($transaction['network_fee'], $maximumNetworkFee)) {
            throw new ProtocolException(403, 'amount_or_fee_exceeds_custody_policy');
        }

        $requiredApprovals = max(2, (int) ($policy['independent_approval_threshold'] ?? 2));
        $approvalKeys = (array) ($policy['approval_public_keys'] ?? []);
        $approvalPayload = json_encode([
            'network' => $network,
            'unsigned_transaction' => $transaction,
            'policy_context' => (array) ($request['policy_context'] ?? []),
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
        $validApprovers = [];
        foreach ((array) ($request['custody_approvals'] ?? []) as $approval) {
            if (!is_array($approval)) {
                continue;
            }
            $keyId = (string) ($approval['key_id'] ?? '');
            $signature = base64_decode((string) ($approval['signature'] ?? ''), true);
            $publicKey = $approvalKeys[$keyId] ?? null;
            if (!is_string($publicKey) || $signature === false) {
                continue;
            }
            $publicKeyResource = openssl_pkey_get_public($publicKey);
            if ($publicKeyResource === false) {
                throw new RuntimeException('An independent custody approval public key is invalid.');
            }
            $publicKeyDetails = openssl_pkey_get_details($publicKeyResource);
            $fingerprint = hash('sha256', (string) ($publicKeyDetails['key'] ?? ''));
            if (isset($validApprovers[$fingerprint])) {
                continue;
            }
            $verified = openssl_verify($approvalPayload, $signature, $publicKeyResource, OPENSSL_ALGO_SHA256);
            if ($verified === 1) {
                $validApprovers[$fingerprint] = true;
            } elseif ($verified === -1) {
                throw new RuntimeException('Unable to verify an independent custody approval signature.');
            }
        }
        if (count($validApprovers) < $requiredApprovals) {
            throw new ProtocolException(403, 'independent_custody_approval_required');
        }

        throw new ProtocolException(501, 'chain_signing_adapter_not_installed');
    }

    private function policy(): array
    {
        if ($this->policyFile === '' || !is_readable($this->policyFile)) {
            throw new RuntimeException('Custody policy file is missing or unreadable.');
        }

        $contents = file_get_contents($this->policyFile);
        if ($contents === false) {
            throw new RuntimeException('Custody policy file could not be read.');
        }

        $policy = json_decode($contents, true, 512, JSON_THROW_ON_ERROR);
        if (!is_array($policy) || ($policy['version'] ?? null) !== 1) {
            throw new RuntimeException('Custody policy file has an unsupported format.');
        }

        return $policy;
    }

    private function readSecret(): string
    {
        if ($this->hmacKeyFile === '' || !is_readable($this->hmacKeyFile)) {
            throw new RuntimeException('Custody request-authentication key file is missing or unreadable.');
        }

        $secret = file_get_contents($this->hmacKeyFile);
        if ($secret === false || strlen($secret) < 32) {
            throw new RuntimeException('Custody request-authentication key must contain at least 32 bytes.');
        }

        return $secret;
    }

    private function connectReplayDatabase(): PDO
    {
        if ($this->replayDatabase === '') {
            throw new RuntimeException('Custody replay-protection database path is not configured.');
        }
        $directory = dirname($this->replayDatabase);
        if (!is_dir($directory) || !is_writable($directory)) {
            throw new RuntimeException('Custody replay-protection database directory is not writable.');
        }

        $database = new PDO('sqlite:'.$this->replayDatabase, null, null, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_TIMEOUT => 5,
        ]);
        $database->exec('PRAGMA journal_mode=WAL');
        $database->exec('PRAGMA synchronous=FULL');
        $database->exec('CREATE TABLE IF NOT EXISTS custody_request_nonces (nonce TEXT PRIMARY KEY, request_timestamp INTEGER NOT NULL)');

        return $database;
    }

    private function decimalWithinLimit(string $value, string $limit): bool
    {
        if (!preg_match('/^(?:0|[1-9]\d*)(?:\.\d+)?$/', $value)
            || !preg_match('/^(?:0|[1-9]\d*)(?:\.\d+)?$/', $limit)) {
            return false;
        }

        [$valueWhole, $valueFraction] = array_pad(explode('.', $value, 2), 2, '');
        [$limitWhole, $limitFraction] = array_pad(explode('.', $limit, 2), 2, '');
        $scale = max(strlen($valueFraction), strlen($limitFraction));
        $valueInteger = ltrim($valueWhole.str_pad($valueFraction, $scale, '0'), '0') ?: '0';
        $limitInteger = ltrim($limitWhole.str_pad($limitFraction, $scale, '0'), '0') ?: '0';

        return strlen($valueInteger) < strlen($limitInteger)
            || (strlen($valueInteger) === strlen($limitInteger) && strcmp($valueInteger, $limitInteger) <= 0);
    }

    private function decimalIsPositive(string $value): bool
    {
        return preg_match('/^(?:0|[1-9]\d*)(?:\.\d+)?$/', $value) === 1
            && preg_match('/[1-9]/', $value) === 1;
    }
}
