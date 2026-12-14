<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Jobs\SignWithdrawalJob;
use App\Models\User;
use App\Models\WithdrawRequest;
use App\Services\Treasury\HotWalletService;
use App\Services\Treasury\TreasuryService;
use App\Services\Treasury\WithdrawalSigner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use RuntimeException;
use Tests\TestCase;

class TreasurySecurityControlsTest extends TestCase
{
    use RefreshDatabase;

    public function test_withdrawal_signer_must_differ_from_approver_when_multisig_is_required(): void
    {
        config()->set('treasury.security.multi_sig_required', true);
        $approver = User::factory()->create(['role' => 'admin']);
        $request = WithdrawRequest::query()->create([
            'user_id' => User::factory()->create()->id,
            'asset' => 'USDT',
            'amount' => '10',
            'address' => '0x1111111111111111111111111111111111111111',
            'status' => 'pending',
        ]);

        $service = app(TreasuryService::class);
        $approved = $service->approveWithdraw($request->id, $approver->id);
        $this->assertSame($approver->id, (int) $approved->approved_by);

        $signer = \Mockery::mock(WithdrawalSigner::class);
        $signer->shouldNotReceive('dispatchSignJob');
        $this->app->instance(WithdrawalSigner::class, $signer);

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('A different administrator must sign this withdrawal.');
        app(TreasuryService::class)->signWithdraw($request->id, $approver->id);
    }

    public function test_a_different_administrator_can_sign_an_approved_withdrawal(): void
    {
        config()->set('treasury.security.multi_sig_required', true);
        $approver = User::factory()->create(['role' => 'admin']);
        $signerAdmin = User::factory()->create(['role' => 'admin']);
        $request = WithdrawRequest::query()->create([
            'user_id' => User::factory()->create()->id,
            'asset' => 'USDT',
            'amount' => '10',
            'address' => '0x1111111111111111111111111111111111111111',
            'status' => 'pending',
        ]);
        $signer = \Mockery::mock(WithdrawalSigner::class);
        $signer->shouldReceive('dispatchSignJob')->once()->withArgs(
            fn (WithdrawRequest $approvedRequest, int $adminId): bool => $approvedRequest->is($request)
                && $adminId === $signerAdmin->id
        );
        $this->app->instance(WithdrawalSigner::class, $signer);

        $service = app(TreasuryService::class);
        $service->approveWithdraw($request->id, $approver->id);
        $service->signWithdraw($request->id, $signerAdmin->id);

        $this->assertSame('approved', $request->fresh()->status);
    }

    public function test_queued_signing_job_rejects_the_approving_administrator(): void
    {
        config()->set('treasury.security.multi_sig_required', true);
        $approver = User::factory()->create(['role' => 'admin']);
        $request = WithdrawRequest::query()->create([
            'user_id' => User::factory()->create()->id,
            'asset' => 'USDT',
            'amount' => '10',
            'address' => '0x1111111111111111111111111111111111111111',
            'status' => 'approved',
            'approved_by' => $approver->id,
        ]);

        $signer = \Mockery::mock(WithdrawalSigner::class);
        $signer->shouldNotReceive('signAndSend');

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('A different administrator must sign this withdrawal.');
        (new SignWithdrawalJob($request->id, $approver->id))->handle($signer);
    }

    public function test_hot_wallet_does_not_return_a_synthetic_transaction_hash(): void
    {
        $wallet = new \App\Models\TreasuryWallet(['address' => '0x1111111111111111111111111111111111111111']);

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Hot-wallet transaction broadcasting is unavailable; withdrawal signing is disabled until a production signer is configured.');
        app(HotWalletService::class)->sendTransaction(
            $wallet,
            '0x2222222222222222222222222222222222222222',
            '1',
            'USDT',
        );
    }
}
