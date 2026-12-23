<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\DepositAddress;
use App\Models\Transaction;
use App\Models\User;
use App\Services\BlockchainDepositIdentity;
use Illuminate\Foundation\Testing\DatabaseTruncation;
use Tests\TestCase;

class CustomerBlockchainDepositIntegrityTest extends TestCase
{
    use DatabaseTruncation;

    public function test_replayed_webhook_for_the_same_chain_event_is_idempotent(): void
    {
        [$user, $payload] = $this->depositPayload();

        $this->withHeader('X-Webhook-Secret', 'deposit-test-secret')
            ->postJson('/api/webhooks/deposits', $payload)
            ->assertCreated()
            ->assertJsonPath('status', 'accepted');

        $this->withHeader('X-Webhook-Secret', 'deposit-test-secret')
            ->postJson('/api/webhooks/deposits', $payload)
            ->assertOk()
            ->assertJsonPath('status', 'duplicate');

        $this->assertSame(1, Transaction::query()->where('type', 'deposit')->count());
        $this->assertEquals(10, (float) $user->wallets()->where('currency', 'USDC')->value('available_balance'));
    }

    public function test_same_transaction_hash_can_credit_distinct_outputs_but_conflicting_replays_are_rejected(): void
    {
        [$user, $payload] = $this->depositPayload();
        $headers = ['X-Webhook-Secret' => 'deposit-test-secret'];

        $this->withHeaders($headers)->postJson('/api/webhooks/deposits', $payload)->assertCreated();

        $secondOutput = array_replace($payload, [
            'amount' => '4.00000000',
            'event_identifier' => 'log-1',
        ]);
        $this->withHeaders($headers)->postJson('/api/webhooks/deposits', $secondOutput)->assertCreated();

        $conflictingReplay = array_replace($payload, ['amount' => '11.00000000']);
        $this->withHeaders($headers)
            ->postJson('/api/webhooks/deposits', $conflictingReplay)
            ->assertStatus(409)
            ->assertJsonPath('status', 'conflict');

        $this->assertSame(2, Transaction::query()->where('type', 'deposit')->count());
        $this->assertEquals(14, (float) $user->wallets()->where('currency', 'USDC')->value('available_balance'));
    }

    public function test_webhook_without_event_or_output_identity_is_rejected(): void
    {
        [, $payload] = $this->depositPayload();
        unset($payload['event_identifier']);

        $this->withHeader('X-Webhook-Secret', 'deposit-test-secret')
            ->postJson('/api/webhooks/deposits', $payload)
            ->assertUnprocessable()
            ->assertJsonPath('status', 'rejected');

        $this->assertSame(0, Transaction::query()->where('type', 'deposit')->count());
    }

    public function test_transaction_controller_deposit_webhook_uses_the_same_event_identity(): void
    {
        [$user] = $this->depositPayload();
        config()->set('services.node.webhook_secret', 'direct-deposit-test-secret');
        $payload = [
            'user_id' => $user->id,
            'currency' => 'USDC',
            'amount' => '10.00000000',
            'tx_hash' => '0xDirectDepositTx',
            'metadata' => [
                'network' => 'ethereum',
                'event_identifier' => 'log-0',
            ],
        ];

        $first = $this->withHeader('X-Webhook-Token', 'direct-deposit-test-secret')
            ->postJson('/api/transactions/deposit-webhook', $payload)
            ->assertCreated();
        $second = $this->withHeader('X-Webhook-Token', 'direct-deposit-test-secret')
            ->postJson('/api/transactions/deposit-webhook', $payload)
            ->assertCreated();

        $this->assertSame($first->json('data.transaction_id'), $second->json('data.transaction_id'));
        $this->assertSame(1, Transaction::query()->where('type', 'deposit')->count());
        $this->assertEquals(10, (float) $user->wallets()->where('currency', 'USDC')->value('available_balance'));
    }

    private function depositPayload(): array
    {
        config()->set('wallet.node.secret', 'deposit-test-secret');
        config()->set('wallet.confirmations.ethereum', 1);

        $user = User::factory()->create();
        DepositAddress::query()->create([
            'user_id' => $user->id,
            'currency' => 'USDC',
            'address' => '0xCustomerDepositAddress',
            'network' => 'ethereum',
            'status' => 'active',
            'metadata' => [],
        ]);

        return [
            $user,
            [
                'user_id' => $user->id,
                'currency' => 'USDC',
                'amount' => '10.00000000',
                'tx_hash' => '0xCustomerDepositTx',
                'network' => 'ethereum',
                'confirmations' => 12,
                'block_number' => 12345,
                'event_identifier' => 'log-0',
                'metadata' => ['to_address' => '0xCustomerDepositAddress'],
            ],
        ];
    }
}
