<?php

declare(strict_types=1);

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const EVENT_FIELDS = [
        'event_identifier',
        'event_id',
        'log_index',
        'event_index',
        'output_index',
        'vout',
    ];

    public function up(): void
    {
        $eventKeys = [];
        $missingIdentityCount = 0;
        $duplicateIdentityCount = 0;

        DB::table('transactions')
            ->where('type', 'deposit')
            ->whereNotNull('tx_hash')
            ->orderBy('id')
            ->chunkById(500, function ($transactions) use (&$eventKeys, &$missingIdentityCount, &$duplicateIdentityCount): void {
                foreach ($transactions as $transaction) {
                    $metadata = $this->decodeMetadata($transaction->metadata);
                    $eventKey = $this->makeEventKey((string) $transaction->tx_hash, $metadata);

                    if ($eventKey === null) {
                        $missingIdentityCount++;
                        continue;
                    }

                    if (isset($eventKeys[$eventKey])) {
                        $duplicateIdentityCount++;
                    } else {
                        $eventKeys[$eventKey] = (int) $transaction->id;
                    }
                }
            });

        if ($missingIdentityCount > 0) {
            throw new RuntimeException(
                "Customer deposit identity preflight blocked: {$missingIdentityCount} existing deposit(s) with a transaction hash lack network/event-output metadata. Resolve these records before applying this migration."
            );
        }

        if ($duplicateIdentityCount > 0) {
            throw new RuntimeException(
                "Customer deposit identity preflight blocked: {$duplicateIdentityCount} duplicate network/transaction/event identities already exist. Reconcile these records before applying this migration."
            );
        }

        Schema::table('transactions', function (Blueprint $table): void {
            $table->string('deposit_event_key', 64)->nullable()->after('tx_hash');
        });

        DB::table('transactions')
            ->where('type', 'deposit')
            ->whereNotNull('tx_hash')
            ->orderBy('id')
            ->chunkById(500, function ($transactions): void {
                foreach ($transactions as $transaction) {
                    $eventKey = $this->makeEventKey(
                        (string) $transaction->tx_hash,
                        $this->decodeMetadata($transaction->metadata)
                    );

                    DB::table('transactions')
                        ->where('id', $transaction->id)
                        ->update(['deposit_event_key' => $eventKey]);
                }
            });

        Schema::table('transactions', function (Blueprint $table): void {
            $table->unique('deposit_event_key', 'transactions_deposit_event_key_unique');
        });
    }

    public function down(): void
    {
        Schema::table('transactions', function (Blueprint $table): void {
            $table->dropUnique('transactions_deposit_event_key_unique');
            $table->dropColumn('deposit_event_key');
        });
    }

    private function decodeMetadata(mixed $metadata): array
    {
        if (is_array($metadata)) {
            return $metadata;
        }

        if (is_object($metadata)) {
            return (array) $metadata;
        }

        if (!is_string($metadata) || $metadata === '') {
            return [];
        }

        $decoded = json_decode($metadata, true);

        return is_array($decoded) ? $decoded : [];
    }

    private function makeEventKey(string $txHash, array $metadata): ?string
    {
        $network = strtolower(trim((string) ($metadata['network'] ?? $metadata['chain'] ?? '')));
        if ($network === '' || trim($txHash) === '') {
            return null;
        }

        foreach (self::EVENT_FIELDS as $field) {
            $value = $metadata[$field] ?? null;
            if (is_scalar($value) && trim((string) $value) !== '') {
                return hash('sha256', $network . "\0" . strtolower(trim($txHash)) . "\0" . $field . ':' . strtolower(trim((string) $value)));
            }
        }

        return null;
    }
};
