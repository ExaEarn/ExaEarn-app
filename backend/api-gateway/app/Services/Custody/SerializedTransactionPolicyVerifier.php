<?php

declare(strict_types=1);

namespace App\Services\Custody;

use App\Services\FinancialDecimal;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class SerializedTransactionPolicyVerifier
{
    public function verify(array $unsignedTransaction, array $policyContext = []): array
    {
        $network = strtolower((string) ($unsignedTransaction['network'] ?? ''));
        $asset = strtoupper((string) ($unsignedTransaction['asset'] ?? ''));
        $withdrawalId = (string) ($unsignedTransaction['withdrawal_id'] ?? '');
        $amount = (string) ($unsignedTransaction['amount'] ?? '0');
        $networkFee = (string) ($unsignedTransaction['network_fee'] ?? '0');
        $fromAddress = trim((string) ($unsignedTransaction['from_address'] ?? ''));
        $toAddress = trim((string) ($unsignedTransaction['to_address'] ?? ''));

        if ($network === '' || $asset === '' || $withdrawalId === '' || $fromAddress === '' || $toAddress === '') {
            throw new RuntimeException('Serialized transaction intent is incomplete.');
        }
        if (FinancialDecimal::compare($amount, '0') <= 0) {
            throw new RuntimeException('Serialized transaction amount must be greater than zero.');
        }
        if (FinancialDecimal::compare($networkFee, '0') < 0) {
            throw new RuntimeException('Serialized transaction fee cannot be negative.');
        }
        if (FinancialDecimal::compare($networkFee, (string) config('custody.fees.max_network_fee', '1000')) > 0) {
            throw new RuntimeException('Serialized transaction network fee exceeds policy.');
        }

        $networkConfig = app(CustodyRegistryService::class)->network($network);
        $assetConfig = app(CustodyRegistryService::class)->asset($asset, $network);
        if (strtoupper((string) ($networkConfig['state'] ?? 'DEGRADED')) !== 'OPERATIONAL'
            || !(bool) $networkConfig['withdrawal_enabled']
            || !(bool) $assetConfig['withdrawal_enabled']) {
            throw new RuntimeException('The serialized transaction is outside an enabled network/asset policy.');
        }
        if (FinancialDecimal::compare($amount, (string) $assetConfig['maximum_withdrawal']) > 0) {
            throw new RuntimeException('Serialized transaction amount exceeds the asset withdrawal limit.');
        }

        $withdrawal = DB::table('custody_withdrawals')
            ->where('withdrawal_id', $withdrawalId)
            ->lockForUpdate()
            ->first();
        if (!$withdrawal) {
            throw new RuntimeException('Serialized transaction withdrawal intent does not exist.');
        }
        if ((string) $withdrawal->asset !== $asset
            || (string) $withdrawal->network !== $network
            || (string) $withdrawal->amount !== FinancialDecimal::normalize($amount)
            || (string) $withdrawal->network_fee !== FinancialDecimal::normalize($networkFee)
            || (string) $withdrawal->destination_address !== $toAddress
            || (string) ($withdrawal->memo_tag ?? '') !== (string) ($unsignedTransaction['memo_tag'] ?? '')) {
            throw new RuntimeException('Serialized transaction does not match the authorized withdrawal intent.');
        }

        $intentDigest = hash('sha256', json_encode([
            'withdrawal_id' => $withdrawalId,
            'network' => $network,
            'asset' => $asset,
            'from_address' => $fromAddress,
            'to_address' => $toAddress,
            'memo_tag' => $unsignedTransaction['memo_tag'] ?? null,
            'amount' => FinancialDecimal::normalize($amount),
            'network_fee' => FinancialDecimal::normalize($networkFee),
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));

        $declaredDigest = (string) ($unsignedTransaction['intent_digest'] ?? '');
        if ($declaredDigest !== '' && !hash_equals($intentDigest, $declaredDigest)) {
            throw new RuntimeException('Serialized transaction intent digest mismatch.');
        }

        $serializedPayload = (string) ($unsignedTransaction['serialized_transaction'] ?? '');
        if ($serializedPayload !== '' && preg_match('/^[a-fA-F0-9]+$/', $serializedPayload) !== 1) {
            throw new RuntimeException('Serialized transaction must use hexadecimal bytes.');
        }
        if ($serializedPayload !== ''
            && (string) ($policyContext['withdrawal_id'] ?? '') !== $withdrawalId) {
            throw new RuntimeException('Policy approval is not bound to the withdrawal intent.');
        }

        return [
            'verified' => true,
            'intent_digest' => $intentDigest,
            'network' => $network,
            'asset' => $asset,
            'withdrawal_id' => $withdrawalId,
        ];
    }
}
