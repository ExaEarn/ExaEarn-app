<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;
use App\Services\TransactionGuardService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SendFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_send_meta_returns_only_the_authenticated_users_wallet_balances(): void
    {
        $sender = User::factory()->create();
        Wallet::query()->create(['user_id' => $sender->id, 'currency' => 'USDT', 'available_balance' => '75.25000000', 'locked_balance' => '0']);

        $this->actingAs($sender)->getJson('/api/wallet/send/meta')
            ->assertOk()
            ->assertJsonFragment(['symbol' => 'USDT', 'available_balance' => '75.25000000'])
            ->assertJsonPath('data.methods.0.id', 'internal')
            ->assertJsonPath('data.methods.1.enabled', false)
            ->assertJsonPath('data.methods.2.enabled', false);
    }

    public function test_internal_send_verifies_recipient_and_is_idempotent(): void
    {
        $sender = User::factory()->create();
        $recipient = User::factory()->create();
        Wallet::query()->create(['user_id' => $sender->id, 'currency' => 'USDT', 'available_balance' => '100.00000000', 'locked_balance' => '0']);
        Wallet::query()->create(['user_id' => $recipient->id, 'currency' => 'USDT', 'available_balance' => '0', 'locked_balance' => '0']);

        $this->mock(TransactionGuardService::class, function ($mock): void {
            $mock->shouldReceive('guardWithdrawal')->once()->andReturn([]);
        });

        $this->actingAs($sender);
        $lookup = $this->postJson('/api/wallet/send/recipient-lookup', [
            'identifier_type' => 'email',
            'identifier' => $recipient->email,
        ])->assertOk()->assertJsonPath('data.display_name', $recipient->name);
        $token = $lookup->json('data.recipient_token');

        $this->postJson('/api/wallet/send/preview', ['currency' => 'USDT', 'amount' => '25.5'])
            ->assertOk()->assertJsonPath('data.fee', '0')->assertJsonPath('data.total', '25.5');

        $headers = ['Idempotency-Key' => 'send-test-key-00000001'];
        $payload = ['currency' => 'USDT', 'amount' => '25.5', 'recipient_token' => $token];
        $first = $this->postJson('/api/wallet/send/internal-transfer', $payload, $headers)
            ->assertCreated()->assertJsonPath('data.status', 'completed');
        $retry = $this->postJson('/api/wallet/send/internal-transfer', $payload, $headers)->assertCreated();
        $this->postJson('/api/wallet/send/internal-transfer', array_merge($payload, ['amount' => '26']), $headers)->assertConflict();

        self::assertSame($first->json('data.reference'), $retry->json('data.reference'));
        self::assertSame('74.50000000', Wallet::query()->where('user_id', $sender->id)->value('available_balance'));
        self::assertSame('25.50000000', Wallet::query()->where('user_id', $recipient->id)->value('available_balance'));
        self::assertSame(1, Transaction::query()->where('user_id', $sender->id)->where('type', 'internal_transfer')->count());
    }

    public function test_recipient_token_is_bound_to_sender_and_expires(): void
    {
        $sender = User::factory()->create();
        $other = User::factory()->create();
        $recipient = User::factory()->create();
        $this->actingAs($sender);
        $token = $this->postJson('/api/wallet/send/recipient-lookup', ['identifier_type' => 'email', 'identifier' => $recipient->email])->json('data.recipient_token');
        $this->actingAs($other)->postJson('/api/wallet/send/internal-transfer', [
            'currency' => 'USDT', 'amount' => '1', 'recipient_token' => $token,
        ], ['Idempotency-Key' => 'send-test-key-00000002'])->assertUnprocessable();

        $expiredToken = encrypt(['id' => $recipient->id, 'sender_id' => $sender->id, 'issued_at' => now()->subMinutes(11)->timestamp]);
        $this->actingAs($sender)->postJson('/api/wallet/send/internal-transfer', [
            'currency' => 'USDT', 'amount' => '1', 'recipient_token' => $expiredToken,
        ], ['Idempotency-Key' => 'send-test-key-00000003'])->assertUnprocessable();
    }
}
