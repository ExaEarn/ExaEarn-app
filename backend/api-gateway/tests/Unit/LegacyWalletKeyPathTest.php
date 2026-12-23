<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Http\Controllers\Admin\AdminSettingController;
use App\Models\TreasuryWallet;
use App\Services\CryptoTreasuryService;
use App\Services\Treasury\HotWalletService;
use Illuminate\Http\Request;
use RuntimeException;
use Tests\TestCase;

class LegacyWalletKeyPathTest extends TestCase
{
    public function test_admin_database_key_write_path_is_disabled(): void
    {
        $response = app(AdminSettingController::class)->updateWalletKey(Request::create('/'), 1);

        $this->assertSame(410, $response->getStatusCode());
        $this->assertSame('disabled', $response->getData(true)['status']);
    }

    public function test_application_services_cannot_decrypt_wallet_keys_or_broadcast_transactions(): void
    {
        $wallet = new TreasuryWallet();

        try {
            app(HotWalletService::class)->decryptPrivateKey($wallet);
            $this->fail('Legacy treasury wallet key decryption unexpectedly succeeded.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('decryption is disabled', $exception->getMessage());
        }

        $treasury = app(CryptoTreasuryService::class);
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Legacy application private-key decryption is disabled');
        $treasury->decryptPrivateKey('encrypted-test-value');
    }

    public function test_legacy_treasury_broadcast_cannot_return_a_success_shaped_hash(): void
    {
        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Legacy treasury transaction broadcasting is disabled');

        app(CryptoTreasuryService::class)->sendTransaction('base', 'ETH', 'destination', '1');
    }
}
