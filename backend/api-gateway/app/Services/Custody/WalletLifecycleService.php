<?php

declare(strict_types=1);

namespace App\Services\Custody;

use Illuminate\Support\Facades\DB;
use RuntimeException;

class WalletLifecycleService
{
    public function enroll(array $wallet): array
    {
        $network = strtolower((string) ($wallet['network'] ?? ''));
        $walletId = trim((string) ($wallet['wallet_id'] ?? ''));
        $address = trim((string) ($wallet['address'] ?? ''));
        $publicKey = trim((string) ($wallet['public_key'] ?? ''));
        $keyId = trim((string) ($wallet['key_id'] ?? ''));
        $classification = strtoupper((string) ($wallet['classification'] ?? ''));
        if ($network === '' || $walletId === '' || $address === '' || $publicKey === '' || $keyId === '') {
            throw new RuntimeException('Wallet enrollment requires network, wallet, address, public key and key identifier.');
        }
        if (!in_array($classification, ['HOT', 'WARM', 'COLD', 'USER_DEPOSIT'], true)) {
            throw new RuntimeException('Invalid wallet classification.');
        }

        return DB::transaction(function () use ($address, $classification, $keyId, $network, $publicKey, $wallet, $walletId): array {
            $key = DB::table('custody_key_enrollments')
                ->where('key_reference', $keyId)
                ->lockForUpdate()
                ->first();
            if ($key) {
                throw new RuntimeException('Key reference is already enrolled.');
            }
            $duplicatePublicKey = DB::table('custody_key_enrollments')
                ->where('network', $network)
                ->where('public_key', $publicKey)
                ->exists();
            if ($duplicatePublicKey) {
                throw new RuntimeException('Public key is already enrolled on this network.');
            }

            DB::table('custody_key_enrollments')->insert([
                'key_reference' => $keyId,
                'provider' => (string) config('custody.signing.provider', 'development_local'),
                'network' => $network,
                'public_key' => $publicKey,
                'key_spec' => $wallet['key_spec'] ?? null,
                'status' => 'PENDING',
                'metadata' => json_encode([
                    'wallet_id' => $walletId,
                    'enrolled_by' => $wallet['approved_by'][0] ?? null,
                ], JSON_THROW_ON_ERROR),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $existing = DB::table('custody_wallets')->where('wallet_id', $walletId)->lockForUpdate()->first();
            if ($existing) {
                throw new RuntimeException('Wallet identifier is already enrolled.');
            }

            $pk = DB::table('custody_wallets')->insertGetId([
                'wallet_id' => $walletId,
                'classification' => $classification,
                'network' => $network,
                'asset' => isset($wallet['asset']) ? strtoupper((string) $wallet['asset']) : null,
                'address' => $address,
                'label' => $wallet['label'] ?? null,
                'status' => 'PENDING_ENROLLMENT',
                'policy' => json_encode($wallet['policy'] ?? [], JSON_THROW_ON_ERROR),
                'metadata' => json_encode([
                    'public_key' => $publicKey,
                    'key_id' => $keyId,
                    'approved_by' => is_array($wallet['approved_by'] ?? null)
                        ? ($wallet['approved_by'][0] ?? null)
                        : ($wallet['approved_by'] ?? null),
                ], JSON_THROW_ON_ERROR),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            DB::table('custody_wallet_events')->insert([
                'custody_wallet_id' => $pk,
                'event_type' => 'WALLET_PENDING_ENROLLMENT',
                'before_state' => null,
                'after_state' => json_encode(['status' => 'PENDING_ENROLLMENT'], JSON_THROW_ON_ERROR),
                'metadata' => json_encode(['key_id' => $keyId], JSON_THROW_ON_ERROR),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            return (array) DB::table('custody_wallets')->where('id', $pk)->first();
        });
    }

    public function activate(string $walletId, array $approvedBy): array
    {
        $approverIds = array_values(array_unique(array_filter(array_map('intval', $approvedBy))));
        if (count($approverIds) < 2) {
            throw new RuntimeException('Wallet activation requires dual approval.');
        }

        return DB::transaction(function () use ($approverIds, $walletId): array {
            $pk = DB::table('custody_wallets')->where('wallet_id', $walletId)->lockForUpdate()->first();
            if (!$pk) {
                throw new RuntimeException('Custody wallet not found.');
            }
            if ($pk->status === 'ACTIVE') {
                throw new RuntimeException('Wallet is already active.');
            }
            if ($pk->status !== 'PENDING_ENROLLMENT') {
                throw new RuntimeException('Wallet is not awaiting independent activation.');
            }

            $metadata = json_decode((string) ($pk->metadata ?? '{}'), true) ?: [];
            $enrollerId = isset($metadata['approved_by']) ? (int) $metadata['approved_by'] : null;
            $distinct = array_values(array_filter($approverIds, static fn (int $id): bool => $id !== $enrollerId));
            if (count($distinct) < 2) {
                throw new RuntimeException('The wallet enroller cannot satisfy both activation approvals.');
            }

            DB::table('custody_wallets')->where('id', $pk->id)->update([
                'status' => 'ACTIVE',
                'updated_at' => now(),
            ]);
            DB::table('custody_key_enrollments')
                ->where('key_reference', (string) ($metadata['key_id'] ?? ''))
                ->update(['status' => 'ACTIVE', 'updated_at' => now()]);
            DB::table('custody_wallet_events')->insert([
                'custody_wallet_id' => $pk->id,
                'event_type' => 'WALLET_ACTIVATED',
                'before_state' => json_encode(['status' => $pk->status], JSON_THROW_ON_ERROR),
                'after_state' => json_encode(['status' => 'ACTIVE'], JSON_THROW_ON_ERROR),
                'metadata' => json_encode([
                    'approved_by' => $distinct,
                    'enroller_id' => $enrollerId,
                ], JSON_THROW_ON_ERROR),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            return (array) DB::table('custody_wallets')->where('id', $pk->id)->first();
        });
    }

    public function suspend(string $walletId, string $reason): array
    {
        if ($reason === '') {
            throw new RuntimeException('Suspension reason is required.');
        }
        $wallet = DB::table('custody_wallets')->where('wallet_id', $walletId)->lockForUpdate()->first();
        if (!$wallet) {
            throw new RuntimeException('Custody wallet not found.');
        }
        DB::table('custody_wallets')->where('id', $wallet->id)->update([
            'status' => 'SUSPENDED',
            'updated_at' => now(),
        ]);
        DB::table('custody_wallet_events')->insert([
            'custody_wallet_id' => $wallet->id,
            'event_type' => 'WALLET_SUSPENDED',
            'before_state' => json_encode(['status' => $wallet->status], JSON_THROW_ON_ERROR),
            'after_state' => json_encode(['status' => 'SUSPENDED'], JSON_THROW_ON_ERROR),
            'metadata' => json_encode(['reason' => $reason], JSON_THROW_ON_ERROR),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return (array) DB::table('custody_wallets')->where('id', $wallet->id)->first();
    }
}
