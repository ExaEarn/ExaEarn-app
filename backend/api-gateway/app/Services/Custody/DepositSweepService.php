<?php

declare(strict_types=1);

namespace App\Services\Custody;

use App\Services\FinancialDecimal;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class DepositSweepService
{
    public function evaluate(string $asset, string $network, string $addressBalance, ?string $sourceWalletId = null): array
    {
        return DB::transaction(function () use ($asset, $addressBalance, $network, $sourceWalletId): array {
            $asset = strtoupper($asset);
            $network = strtolower($network);
            $assetConfig = DB::table('blockchain_assets')->where('asset', $asset)->where('network', $network)->first();
            $threshold = (string) ($assetConfig?->sweep_threshold ?? '0');
            $action = FinancialDecimal::compare($addressBalance, $threshold) >= 0 && FinancialDecimal::compare($addressBalance, '0') > 0
                ? 'SWEEP_TO_HOT'
                : 'CONSOLIDATE_LATER';

            if (FinancialDecimal::compare($addressBalance, (string) config('custody.limits.dust_threshold', '0.00000001')) <= 0) {
                $action = 'NO_ACTION';
            }

            $existing = DB::table('custody_sweeps')
                ->where('network', $network)
                ->where('asset', $asset)
                ->where('from_custody_wallet_id', $sourceWalletId)
                ->where('amount', FinancialDecimal::normalize($addressBalance))
                ->whereIn('status', ['PLANNED', 'RETRYABLE', 'EXECUTION_BLOCKED', 'BROADCASTED', 'CONFIRMING'])
                ->lockForUpdate()
                ->first();
            if ($existing) {
                return (array) $existing;
            }

            $sweepId = (string) Str::uuid();
            DB::table('custody_sweeps')->insert([
                'sweep_id' => $sweepId,
                'network' => $network,
                'asset' => $asset,
                'from_custody_wallet_id' => $sourceWalletId,
                'amount' => FinancialDecimal::normalize($addressBalance),
                'action' => $action,
                'status' => $action === 'NO_ACTION' ? 'SKIPPED' : 'PLANNED',
                'metadata' => json_encode(['threshold' => $threshold], JSON_THROW_ON_ERROR),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            return (array) DB::table('custody_sweeps')->where('sweep_id', $sweepId)->first();
        });
    }

    public function execute(string $sweepId): array
    {
        if (!(bool) config('custody.production_enabled', false)) {
            throw new RuntimeException('Automatic sweeping is disabled until production custody is independently approved.');
        }
        $sweep = DB::table('custody_sweeps')->where('sweep_id', $sweepId)->lockForUpdate()->first();
        if (!$sweep) {
            throw new RuntimeException('Sweep not found.');
        }
        if (!in_array($sweep->status, ['PLANNED', 'RETRYABLE'], true)) {
            return (array) $sweep;
        }
        if ($sweep->action !== 'SWEEP_TO_HOT') {
            throw new RuntimeException('Sweep is not approved for execution.');
        }

        $source = $sweep->from_custody_wallet_id
            ? DB::table('custody_wallets')->where('id', $sweep->from_custody_wallet_id)->first()
            : null;
        $destination = DB::table('custody_wallets')
            ->where('network', $sweep->network)
            ->where('classification', 'HOT')
            ->where('status', 'ACTIVE')
            ->orderBy('id')
            ->first();
        if (!$source || !$destination) {
            throw new RuntimeException('Sweep source or approved hot destination is unavailable.');
        }

        DB::table('custody_sweeps')->where('id', $sweep->id)->update([
            'to_custody_wallet_id' => $destination->id,
            'status' => 'EXECUTION_BLOCKED',
            'metadata' => json_encode([
                'reason' => 'Network-specific sweep transaction construction/signing/broadcast is not authorized here.',
                'source_wallet_id' => $source->wallet_id,
                'destination_wallet_id' => $destination->wallet_id,
            ], JSON_THROW_ON_ERROR),
            'updated_at' => now(),
        ]);

        throw new RuntimeException('Automatic sweeping requires a network-specific signed transaction and approved custody signer.');
    }
}
