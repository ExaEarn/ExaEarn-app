<?php

declare(strict_types=1);

namespace App\Services\Treasury;

use App\Models\TreasuryWallet;
use RuntimeException;

class HotWalletService
{
    public function getBalance(TreasuryWallet $wallet, string $asset): string
    {
        return (string) $wallet->metadata['balances'][strtoupper($asset)] ?? '0';
    }

    public function sendTransaction(TreasuryWallet $wallet, string $toAddress, string $amount, string $asset): string
    {
        throw new RuntimeException('Hot-wallet transaction broadcasting is unavailable; withdrawal signing is disabled until a production signer is configured.');
    }

    public function decryptPrivateKey(TreasuryWallet $wallet): string
    {
        throw new RuntimeException('Application-database wallet key decryption is disabled; use an approved isolated signing provider.');
    }
}
