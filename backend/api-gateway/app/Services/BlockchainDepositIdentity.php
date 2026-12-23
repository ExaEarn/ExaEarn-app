<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\Transaction;
use RuntimeException;

class BlockchainDepositIdentity
{
    private const EVENT_FIELDS = [
        'event_identifier',
        'event_id',
        'log_index',
        'event_index',
        'output_index',
        'vout',
    ];

    public static function key(string $txHash, array $metadata): string
    {
        $network = strtolower(trim((string) ($metadata['network'] ?? $metadata['chain'] ?? '')));
        $event = self::eventIdentity($metadata);

        if ($network === '' || trim($txHash) === '' || $event === null) {
            throw new RuntimeException('Blockchain deposits require a network, transaction hash, and event/output identity.');
        }

        return hash('sha256', $network . "\0" . strtolower(trim($txHash)) . "\0" . $event);
    }

    public static function eventIdentity(array $metadata): ?string
    {
        foreach (self::EVENT_FIELDS as $field) {
            $value = $metadata[$field] ?? null;
            if (is_scalar($value) && trim((string) $value) !== '') {
                return $field . ':' . strtolower(trim((string) $value));
            }
        }

        return null;
    }

    public static function assertPayloadMatches(
        Transaction $transaction,
        int $userId,
        string $currency,
        string $amount,
        string $txHash,
        array $metadata,
        ?string $reference = null
    ): void {
        $incomingKey = self::key($txHash, $metadata);
        $existingKey = $transaction->deposit_event_key
            ?? self::key((string) $transaction->tx_hash, is_array($transaction->metadata) ? $transaction->metadata : []);

        $matches = hash_equals((string) $existingKey, $incomingKey)
            && (int) $transaction->user_id === $userId
            && strtoupper((string) $transaction->currency) === strtoupper($currency)
            && bccomp((string) $transaction->amount, $amount, 8) === 0
            && ($transaction->reference === null || $reference === null || (string) $transaction->reference === $reference);

        foreach (['from_address', 'to_address', 'contract_address', 'token_contract', 'asset', 'asset_type', 'destination_tag'] as $field) {
            $existingValue = data_get($transaction->metadata, $field);
            $incomingValue = $metadata[$field] ?? null;
            if ($existingValue !== null && $incomingValue !== null) {
                $matches = $matches && strcasecmp(trim((string) $existingValue), trim((string) $incomingValue)) === 0;
            }
        }

        if (!$matches) {
            throw new RuntimeException('Blockchain deposit event conflicts with an existing transaction.');
        }
    }
}
