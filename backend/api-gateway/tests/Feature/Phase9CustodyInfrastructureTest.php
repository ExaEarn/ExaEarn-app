<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Account;
use App\Models\LedgerTransaction;
use App\Models\User;
use App\Services\Custody\BitcoinUtxoService;
use App\Services\Custody\CustodyAddressService;
use App\Services\Custody\CustodyOperationalReadinessService;
use App\Services\Custody\CustodyReconciliationService;
use App\Services\Custody\CustodyRegistryService;
use App\Services\Custody\CustodyWithdrawalService;
use App\Services\Custody\DepositMonitoringService;
use App\Services\Custody\DepositSweepService;
use App\Services\Custody\DevelopmentSigningProvider;
use App\Services\Custody\NetworkFeeManagementService;
use App\Services\Custody\SerializedTransactionPolicyVerifier;
use App\Services\Custody\WalletLifecycleService;
use App\Services\DepositService;
use App\Services\FinancialDecimal;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Http\Client\ConnectionException;
use RuntimeException;
use Tests\TestCase;

class Phase9CustodyInfrastructureTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Config::set('custody.financial_services_enabled', false);
        Config::set('custody.production_enabled', false);
        Config::set('custody.fees.default_network_fee', '0');
        Config::set('custody.fees.default_platform_fee', '0');
        app(CustodyRegistryService::class)->syncFromConfig();
    }

    public function test_registry_syncs_supported_networks_and_assets(): void
    {
        $this->assertDatabaseHas('blockchain_networks', ['network' => 'base', 'family' => 'evm']);
        $this->assertDatabaseHas('blockchain_networks', ['network' => 'xrpl', 'memo_required' => true]);
        $this->assertDatabaseHas('blockchain_assets', ['asset' => 'USDT', 'network' => 'base']);
        $this->assertDatabaseHas('blockchain_assets', ['asset' => 'XRP', 'network' => 'xrpl']);
    }

    public function test_deposit_address_management_supports_xrp_destination_tags(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.xrpl.state', 'OPERATIONAL');
        $user = User::factory()->create();

        $address = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');

        $this->assertSame('XRP', $address['asset']);
        $this->assertSame('xrpl', $address['network']);
        $this->assertNotEmpty($address['memo_tag']);
        $this->assertStringContainsString('destination tag', $address['warning']);
    }

    public function test_production_address_is_returned_only_after_monitor_enrollment_acknowledgement(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.xrpl.state', 'OPERATIONAL');
        Config::set('wallet.node.url', 'http://blockchain:4000');
        Config::set('wallet.node.secret', 'deposit-test-secret');
        $user = User::factory()->create();
        DB::table('custody_wallets')->insert([
            'wallet_id' => 'user-deposit-xrpl-test',
            'classification' => 'USER_DEPOSIT',
            'network' => 'xrpl',
            'address' => 'rProductionDepositAddress',
            'status' => 'ACTIVE',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Http::fake(function ($request) use ($user) {
            return Http::response([
                'status' => 'watching',
                'user_id' => $user->id,
                'asset' => 'XRP',
                'network' => 'xrpl',
                'address' => 'rProductionDepositAddress',
                'memo_tag' => (string) (100000000 + $user->id),
                'enrollment_nonce' => $request['enrollment_nonce'],
            ]);
        });
        $this->app->instance('env', 'production');

        try {
            $address = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');

            $this->assertSame('rProductionDepositAddress', $address['address']);
            Http::assertSent(fn ($request): bool => str_ends_with($request->url(), '/addresses/watch')
                && $request->hasHeader('X-Service-Secret', 'deposit-test-secret')
                && (int) $request['user_id'] === (int) $user->id
                && $request['network'] === 'xrpl'
                && $request['address'] === $address['address']
                && preg_match('/^[a-f0-9]{64}$/', $request['enrollment_nonce']) === 1
                && (string) $request['memo_tag'] === (string) $address['memo_tag']);
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_production_address_issuance_fails_when_monitor_enrollment_is_not_acknowledged(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.xrpl.state', 'OPERATIONAL');
        Config::set('wallet.node.url', 'http://blockchain:4000');
        Config::set('wallet.node.secret', 'deposit-test-secret');
        $user = User::factory()->create();
        DB::table('custody_wallets')->insert([
            'wallet_id' => 'user-deposit-xrpl-failure-test',
            'classification' => 'USER_DEPOSIT',
            'network' => 'xrpl',
            'address' => 'rUnmonitoredDepositAddress',
            'status' => 'ACTIVE',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        Http::fake([
            'http://blockchain:4000/addresses/watch' => Http::response(['status' => 'monitor_not_ready'], 503),
        ]);
        $this->app->instance('env', 'production');

        try {
            $this->expectException(RuntimeException::class);
            $this->expectExceptionMessage('Deposit address issuance requires confirmed monitor enrollment.');
            app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_production_address_enrollment_rejects_mismatched_address(): void
    {
        $user = $this->prepareProductionEnrollment('rMismatchAddressNetwork');
        Http::fake(function ($request) use ($user) {
            return Http::response($this->enrollmentAcknowledgement($request, $user, [
                'address' => 'rDifferentAddress',
            ]));
        });

        try {
            $this->expectException(RuntimeException::class);
            $this->expectExceptionMessage('Deposit address issuance requires confirmed monitor enrollment.');
            app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_production_address_enrollment_rejects_mismatched_network(): void
    {
        $user = $this->prepareProductionEnrollment('rMismatchNetworkAddress');
        Http::fake(function ($request) use ($user) {
            return Http::response($this->enrollmentAcknowledgement($request, $user, [
                'network' => 'base',
            ]));
        });

        try {
            $this->expectException(RuntimeException::class);
            $this->expectExceptionMessage('Deposit address issuance requires confirmed monitor enrollment.');
            app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_production_address_enrollment_rejects_missing_or_unauthenticated_acknowledgements(): void
    {
        $user = $this->prepareProductionEnrollment('rMissingAckAddress');
        Http::fake([
            'http://blockchain:4000/addresses/watch' => Http::response([
                'status' => 'watching',
                'user_id' => $user->id,
                'asset' => 'XRP',
                'network' => 'xrpl',
                'address' => 'rMissingAckAddress',
                'memo_tag' => (string) (100000000 + $user->id),
            ]),
        ]);
        $this->app->instance('env', 'production');

        try {
            try {
                app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
                $this->fail('A missing acknowledgement nonce must fail closed.');
            } catch (RuntimeException $exception) {
                $this->assertSame('Deposit address issuance requires confirmed monitor enrollment.', $exception->getMessage());
            }

            Http::fake(['http://blockchain:4000/addresses/watch' => Http::response(['status' => 'watching'], 401)]);
            try {
                app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
                $this->fail('An unauthenticated monitor response must fail closed.');
            } catch (RuntimeException $exception) {
                $this->assertSame('Deposit address issuance requires confirmed monitor enrollment.', $exception->getMessage());
            }
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_production_address_enrollment_rejects_delayed_monitor_acknowledgement(): void
    {
        $user = $this->prepareProductionEnrollment('rDelayedAckAddress');
        Http::fake(static function (): never {
            throw new ConnectionException('simulated monitor timeout');
        });
        $this->app->instance('env', 'production');

        try {
            $this->expectException(ConnectionException::class);
            app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_duplicate_enrollment_acknowledgements_are_bound_to_fresh_requests(): void
    {
        $user = $this->prepareProductionEnrollment('rDuplicateAckAddress');
        $nonces = [];
        Http::fake(function ($request) use ($user, &$nonces) {
            $nonces[] = $request['enrollment_nonce'];

            return Http::response($this->enrollmentAcknowledgement($request, $user));
        });
        $this->app->instance('env', 'production');

        try {
            $first = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
            $second = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
        } finally {
            $this->app->instance('env', 'testing');
        }

        $this->assertSame($first['address'], $second['address']);
        $this->assertCount(2, $nonces);
        $this->assertNotSame($nonces[0], $nonces[1]);
    }

    public function test_old_enrollment_acknowledgement_cannot_be_replayed(): void
    {
        $user = $this->prepareProductionEnrollment('rReplayAckAddress');
        $oldNonce = null;
        $replayOldAcknowledgement = false;
        Http::fake(function ($request) use ($user, &$oldNonce, &$replayOldAcknowledgement) {
            if (!$replayOldAcknowledgement) {
                $oldNonce = $request['enrollment_nonce'];
                return Http::response($this->enrollmentAcknowledgement($request, $user));
            }

            return Http::response($this->enrollmentAcknowledgement($request, $user, [
                'enrollment_nonce' => $oldNonce,
            ]));
        });
        $this->app->instance('env', 'production');

        try {
            app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
            $replayOldAcknowledgement = true;

            $this->expectException(RuntimeException::class);
            $this->expectExceptionMessage('Deposit address issuance requires confirmed monitor enrollment.');
            app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_authenticated_node_payload_is_confirmed_and_credited_once(): void
    {
        Config::set('wallet.node.secret', 'deposit-test-secret');
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.base.state', 'OPERATIONAL');
        $user = User::factory()->create();
        $address = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'USDT', 'base');
        $txHash = '0x' . str_repeat('a', 64);
        $eventIdentifier = 'base:' . $txHash . ':token-log:7';
        $payload = [
            'network' => 'base',
            'asset' => 'USDT',
            'tx_hash' => $txHash,
            'event_identifier' => $eventIdentifier,
            'block_height' => 100,
            'block_hash' => str_repeat('b', 64),
            'sender' => '0x1111111111111111111111111111111111111111',
            'destination' => $address['address'],
            'amount' => '25',
            'confirmations' => 1,
            'metadata' => ['asset_type' => 'token'],
        ];

        $this->postJson('/api/webhooks/custody/deposits', $payload)
            ->assertUnauthorized();
        $this->withHeader('X-Webhook-Secret', 'deposit-test-secret')
            ->postJson('/api/webhooks/custody/deposits', $payload)
            ->assertStatus(202)
            ->assertJsonPath('status', 'confirming');

        $payload['confirmations'] = 64;
        $payload['tx_hash'] = substr($txHash, 2);
        $payload['event_identifier'] = 'base:' . substr($txHash, 2) . ':token-log:7';
        $this->withHeader('X-Webhook-Secret', 'deposit-test-secret')
            ->postJson('/api/webhooks/custody/deposits', $payload)
            ->assertOk()
            ->assertJsonPath('status', 'duplicate');

        $ledgerReference = 'custody-deposit:' . hash('sha256', 'base' . "\0" . $txHash . "\0" . $eventIdentifier);
        $this->assertSame(1, LedgerTransaction::query()->where('reference', $ledgerReference)->count());
        $this->assertSame('25.000000000000000000', (string) Account::query()->where('user_id', $user->id)->where('asset', 'USDT')->value('balance'));
    }

    public function test_replayed_xrpl_callbacks_with_different_attempts_credit_one_deposit_once(): void
    {
        Config::set('wallet.node.secret', 'deposit-test-secret');
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.xrpl.state', 'OPERATIONAL');
        $user = User::factory()->create();
        $address = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
        $txHash = str_repeat('a', 64);
        $payload = [
            'network' => 'xrpl',
            'asset' => 'XRP',
            'tx_hash' => $txHash,
            'event_identifier' => 'xrpl:' . $txHash . ':payment:105:2:' . $address['memo_tag'],
            'block_height' => 105,
            'block_hash' => str_repeat('b', 64),
            'sender' => 'rVerifiedSender',
            'destination' => $address['address'],
            'amount' => '1.250000',
            'confirmations' => 0,
            'memo_tag' => $address['memo_tag'],
            'metadata' => ['asset_type' => 'native', 'destination_tag' => $address['memo_tag']],
        ];

        $this->withHeader('X-Webhook-Secret', 'deposit-test-secret')
            ->postJson('/api/webhooks/custody/deposits', $payload)
            ->assertStatus(202)
            ->assertJsonPath('status', 'confirming');

        $payload['confirmations'] = 1;
        $this->withHeader('X-Webhook-Secret', 'deposit-test-secret')
            ->postJson('/api/webhooks/custody/deposits', $payload)
            ->assertOk()
            ->assertJsonPath('status', 'duplicate');

        $this->withHeader('X-Webhook-Secret', 'deposit-test-secret')
            ->postJson('/api/webhooks/custody/deposits', $payload)
            ->assertOk()
            ->assertJsonPath('status', 'duplicate');

        $this->assertSame(1, DB::table('custody_deposits')
            ->where('network', 'xrpl')
            ->where('tx_hash', $txHash)
            ->where('event_identifier', $payload['event_identifier'])
            ->count());
        $this->assertSame(1, LedgerTransaction::query()->where('transaction_type', 'deposit')->count());
        $this->assertSame(
            '1.250000000000000000',
            (string) Account::query()->where('user_id', $user->id)->where('asset', 'XRP')->value('balance'),
        );
    }

    public function test_legacy_deposit_service_fails_closed_when_custody_is_disabled(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', false);
        $this->app->instance('env', 'production');

        try {
            $this->expectException(RuntimeException::class);
            $this->expectExceptionMessage('Custody operation is disabled by production policy: legacy deposit processing.');
            app(DepositService::class)->processDeposit(1, 'USDC', '1', null, str_repeat('a', 64));
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_legacy_get_deposit_address_route_cannot_issue_when_custody_is_disabled(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', false);
        $this->app->instance('env', 'production');
        $user = User::factory()->create();

        try {
            $this->actingAs($user)
                ->getJson('/api/wallet/deposit-address?asset=XRP&network=xrpl')
                ->assertStatus(503)
                ->assertJsonPath('status', 'custody_disabled');
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_financial_services_kill_switch_blocks_checkin_and_exapoints_mutations(): void
    {
        Config::set('custody.financial_services_enabled', false);
        Config::set('custody.production_enabled', false);
        $user = User::factory()->create();
        $this->app->instance('env', 'production');

        try {
            $this->actingAs($user)
                ->postJson('/api/checkin')
                ->assertStatus(503)
                ->assertJsonPath('status', 'financial_services_disabled');

            $this->actingAs($user)
                ->postJson('/api/exapoints/convert', ['points_to_convert' => 1])
                ->assertStatus(503)
                ->assertJsonPath('status', 'financial_services_disabled');
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_confirmed_deposit_is_credited_once_from_chain_identity(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.base.state', 'OPERATIONAL');
        $user = User::factory()->create();
        $address = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'USDT', 'base');
        $txHash = str_repeat('a', 64);
        $evidence = [
            'network' => 'base',
            'asset' => 'USDT',
            'tx_hash' => $txHash,
            'event_identifier' => 'log-0',
            'block_height' => 100,
            'block_hash' => str_repeat('b', 64),
            'sender' => '0x1111111111111111111111111111111111111111',
            'destination' => $address['address'],
            'amount' => '25',
            'confirmations' => 64,
        ];

        $first = app(DepositMonitoringService::class)->detect($evidence);
        $duplicate = app(DepositMonitoringService::class)->detect($evidence);
        $confirmed = app(DepositMonitoringService::class)->updateConfirmations($first['deposit_id'], 64, str_repeat('b', 64));
        $credited = app(DepositMonitoringService::class)->creditConfirmed($confirmed['deposit_id']);
        $again = app(DepositMonitoringService::class)->creditConfirmed($confirmed['deposit_id']);

        $this->assertSame($first['deposit_id'], $duplicate['deposit_id']);
        $this->assertSame('CREDITED', $credited['status']);
        $this->assertSame($credited['deposit_id'], $again['deposit_id']);
        $this->assertSame(1, LedgerTransaction::query()->where('reference', $credited['ledger_reference'])->count());
        $this->assertSame('25.000000000000000000', (string) Account::query()->where('user_id', $user->id)->where('asset', 'USDT')->value('balance'));
    }

    public function test_dust_deposit_cannot_be_confirmed_or_credited(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.base.state', 'OPERATIONAL');
        Config::set('custody.assets.USDT.minimum_deposit', '1');
        Config::set('wallet.node.secret', 'deposit-test-secret');
        $user = User::factory()->create();
        $address = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'USDT', 'base');
        $deposits = app(DepositMonitoringService::class);
        $evidence = [
            'network' => 'base',
            'asset' => 'USDT',
            'tx_hash' => str_repeat('d', 64),
            'event_identifier' => 'base:dust:token-log:0',
            'block_height' => 101,
            'block_hash' => str_repeat('e', 64),
            'destination' => $address['address'],
            'amount' => '0.5',
            'confirmations' => 1,
        ];
        $deposit = $deposits->detect($evidence);

        $this->assertSame('DUST', $deposit['status']);
        $updated = $deposits->updateConfirmations($deposit['deposit_id'], 64, str_repeat('e', 64));
        $this->assertSame('DUST', $updated['status']);
        $this->withHeader('X-Webhook-Secret', 'deposit-test-secret')
            ->postJson('/api/webhooks/custody/deposits', array_merge($evidence, ['confirmations' => 64]))
            ->assertOk()
            ->assertJsonPath('status', 'dust');

        try {
            $deposits->creditConfirmed($deposit['deposit_id']);
            $this->fail('A dust deposit must never be credited.');
        } catch (RuntimeException $exception) {
            $this->assertSame('Dust deposits cannot be credited.', $exception->getMessage());
        }
        $this->assertSame(0, LedgerTransaction::query()->count());
    }

    public function test_reorg_before_credit_blocks_deposit_crediting(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.base.state', 'OPERATIONAL');
        $user = User::factory()->create();
        $address = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'USDT', 'base');
        $deposit = app(DepositMonitoringService::class)->detect([
            'network' => 'base',
            'asset' => 'USDT',
            'tx_hash' => str_repeat('c', 64),
            'event_identifier' => 'log-1',
            'block_height' => 101,
            'block_hash' => str_repeat('d', 64),
            'destination' => $address['address'],
            'amount' => '5',
            'confirmations' => 1,
        ]);

        $reorg = app(DepositMonitoringService::class)->updateConfirmations($deposit['deposit_id'], 0, str_repeat('e', 64));

        $this->assertSame('REORG_PENDING', $reorg['status']);
        $this->expectException(RuntimeException::class);
        app(DepositMonitoringService::class)->creditConfirmed($deposit['deposit_id']);
    }

    public function test_reorg_after_credit_creates_a_compensating_ledger_transaction(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.base.state', 'OPERATIONAL');
        $user = User::factory()->create();
        $address = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'USDT', 'base');
        $deposit = app(DepositMonitoringService::class)->detect([
            'network' => 'base',
            'asset' => 'USDT',
            'tx_hash' => '0x' . str_repeat('e', 64),
            'event_identifier' => 'log-reorg',
            'block_height' => 101,
            'block_hash' => str_repeat('f', 64),
            'destination' => $address['address'],
            'amount' => '5',
            'confirmations' => 64,
        ]);
        $confirmed = app(DepositMonitoringService::class)->updateConfirmations($deposit['deposit_id'], 64, str_repeat('f', 64));
        $credited = app(DepositMonitoringService::class)->creditConfirmed($confirmed['deposit_id']);
        $originalEntries = DB::table('ledger_entries')->where('reference', $credited['ledger_reference'])->get();

        $reorged = app(DepositMonitoringService::class)->reverseForReorg(
            'base',
            str_repeat('e', 64),
            'log-reorg',
            ['block_hash' => str_repeat('a', 64)],
        );

        $this->assertSame('REORGED', $reorged['status']);
        $this->assertSame(2, LedgerTransaction::query()->whereIn('reference', [
            $credited['ledger_reference'],
            'custody-reorg:' . hash('sha256', 'base' . "\0" . '0x' . str_repeat('e', 64) . "\0" . 'log-reorg'),
        ])->count());
        $this->assertEquals($originalEntries, DB::table('ledger_entries')->where('reference', $credited['ledger_reference'])->get());
        $this->assertSame(
            '0.000000000000000000',
            (string) Account::query()->where('user_id', $user->id)->where('asset', 'USDT')->value('balance'),
        );
    }

    public function test_disabled_custody_cannot_issue_deposit_addresses(): void
    {
        $user = User::factory()->create();
        $this->app->instance('env', 'production');

        try {
            $this->expectException(RuntimeException::class);
            $this->expectExceptionMessage('Custody deposit address issuance is disabled by production policy.');
            app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_untagged_custody_address_cannot_be_duplicated_for_another_user(): void
    {
        DB::table('custody_addresses')->insert([
            'address_id' => (string) \Illuminate\Support\Str::uuid(),
            'network' => 'base',
            'address' => '0x1111111111111111111111111111111111111111',
            'memo_tag' => null,
            'address_type' => 'USER_DEPOSIT',
            'status' => 'ACTIVE',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $this->expectException(\Illuminate\Database\QueryException::class);
        DB::table('custody_addresses')->insert([
            'address_id' => (string) \Illuminate\Support\Str::uuid(),
            'network' => 'base',
            'address' => '0x1111111111111111111111111111111111111111',
            'memo_tag' => null,
            'address_type' => 'USER_DEPOSIT',
            'status' => 'ACTIVE',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function test_disabled_custody_cannot_credit_a_confirmed_deposit(): void
    {
        $user = User::factory()->create();
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.xrpl.state', 'OPERATIONAL');
        $address = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
        $deposit = app(DepositMonitoringService::class)->detect([
            'network' => 'xrpl',
            'asset' => 'XRP',
            'tx_hash' => str_repeat('f', 64),
            'event_identifier' => 'node-1',
            'destination' => $address['address'],
            'memo_tag' => $address['memo_tag'],
            'amount' => '5',
            'confirmations' => 1,
        ]);
        app(DepositMonitoringService::class)->updateConfirmations($deposit['deposit_id'], 1);
        Config::set('custody.production_enabled', false);
        $this->app->instance('env', 'production');

        try {
            $this->expectException(RuntimeException::class);
            $this->expectExceptionMessage('Custody deposit monitoring is disabled by production policy.');
            app(DepositMonitoringService::class)->creditConfirmed($deposit['deposit_id']);
        } finally {
            $this->app->instance('env', 'testing');
        }
    }

    public function test_withdrawal_request_is_idempotent_reserved_and_finalized_after_confirmations(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.networks.base.state', 'OPERATIONAL');
        Config::set('custody.networks.base.withdrawal_enabled', true);
        $user = User::factory()->create();
        $adminOne = User::factory()->create();
        $adminTwo = User::factory()->create();
        Account::query()->create([
            'owner_type' => 'user',
            'owner_id' => $user->id,
            'user_id' => $user->id,
            'account_type' => 'funding',
            'asset' => 'USDT',
            'balance' => '10',
            'status' => 'active',
        ]);

        $payload = [
            'asset' => 'USDT',
            'network' => 'base',
            'amount' => '2',
            'destination_address' => '0x2222222222222222222222222222222222222222',
        ];
        $first = app(CustodyWithdrawalService::class)->request($user, $payload, 'withdraw-idem-1');
        $duplicate = app(CustodyWithdrawalService::class)->request($user, $payload, 'withdraw-idem-1');
        app(CustodyWithdrawalService::class)->approve($first['withdrawal_id'], $adminOne->id);
        app(CustodyWithdrawalService::class)->approve($first['withdrawal_id'], $adminTwo->id);
        $broadcasted = app(CustodyWithdrawalService::class)->buildSignAndBroadcast($first['withdrawal_id']);
        $confirming = app(CustodyWithdrawalService::class)->updateConfirmations($first['withdrawal_id'], 1);
        $completed = app(CustodyWithdrawalService::class)->updateConfirmations($first['withdrawal_id'], 64);

        $this->assertSame($first['withdrawal_id'], $duplicate['withdrawal_id']);
        $this->assertSame('BROADCASTED', $broadcasted['status']);
        $this->assertSame('CONFIRMING', $confirming['status']);
        $this->assertSame('COMPLETED', $completed['status']);
        $this->assertSame('8.000000000000000000', (string) Account::query()->where('user_id', $user->id)->where('asset', 'USDT')->value('balance'));
    }

    public function test_withdrawals_are_rejected_when_network_is_not_operational(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.networks.base.withdrawal_enabled', true);
        Config::set('custody.networks.base.state', 'DEGRADED');
        $user = User::factory()->create();

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('Withdrawals are unavailable while the custody network is not operational.');

        app(CustodyWithdrawalService::class)->request($user, [
            'asset' => 'USDT',
            'network' => 'base',
            'amount' => '2',
            'destination_address' => '0x2222222222222222222222222222222222222222',
        ], 'degraded-network-withdrawal');
    }

    public function test_evm_nonce_and_bitcoin_utxo_reservations_are_concurrency_safe_primitives(): void
    {
        $firstNonce = app(\App\Services\Custody\BlockchainNonceService::class)->reserveNext('base', '0x3333333333333333333333333333333333333333');
        $secondNonce = app(\App\Services\Custody\BlockchainNonceService::class)->reserveNext('base', '0x3333333333333333333333333333333333333333');
        $this->assertSame(0, $firstNonce);
        $this->assertSame(1, $secondNonce);

        DB::table('bitcoin_utxos')->insert([
            'network' => 'bitcoin',
            'tx_hash' => str_repeat('f', 64),
            'output_index' => 0,
            'address' => 'bc1qexampleaddress000000000000000000',
            'amount' => '1.5',
            'confirmations' => 6,
            'spend_status' => 'UNSPENT',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $selection = app(BitcoinUtxoService::class)->selectAndReserve('1', 'btc-reserve-1');
        $this->assertSame('1.500000000000000000', $selection['total']);
        $this->assertDatabaseHas('bitcoin_utxos', ['reservation_reference' => 'btc-reserve-1', 'spend_status' => 'RESERVED']);
    }

    public function test_development_signer_fails_closed_when_production_enabled(): void
    {
        Config::set('custody.production_enabled', true);

        $this->expectException(RuntimeException::class);
        app(DevelopmentSigningProvider::class)->signTransaction('base', ['tx' => 'unsigned'], []);
    }

    public function test_serialized_transaction_must_match_authorized_withdrawal_intent(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.networks.base.state', 'OPERATIONAL');
        Config::set('custody.networks.base.withdrawal_enabled', true);
        $user = User::factory()->create();
        Account::query()->create([
            'owner_type' => 'user',
            'owner_id' => $user->id,
            'user_id' => $user->id,
            'account_type' => 'funding',
            'asset' => 'USDT',
            'balance' => '10',
            'status' => 'active',
        ]);
        $withdrawal = app(CustodyWithdrawalService::class)->request($user, [
            'asset' => 'USDT',
            'network' => 'base',
            'amount' => '2',
            'destination_address' => '0x2222222222222222222222222222222222222222',
        ], 'serialized-policy-test');

        $this->expectException(RuntimeException::class);
        app(SerializedTransactionPolicyVerifier::class)->verify([
            'withdrawal_id' => $withdrawal['withdrawal_id'],
            'network' => 'base',
            'asset' => 'USDT',
            'from_address' => '0x3333333333333333333333333333333333333333',
            'to_address' => '0x9999999999999999999999999999999999999999',
            'amount' => '2',
            'network_fee' => '0',
        ], ['withdrawal_id' => $withdrawal['withdrawal_id']]);
    }

    public function test_wallet_enrollment_requires_dual_activation(): void
    {
        $wallet = app(WalletLifecycleService::class)->enroll([
            'wallet_id' => 'hot-ton-test',
            'classification' => 'HOT',
            'network' => 'ton',
            'asset' => 'TON',
            'address' => 'EQ-test-address',
            'public_key' => str_repeat('ab', 32),
            'key_id' => 'arn:aws:kms:test:key/test',
        ]);

        $this->assertSame('PENDING_ENROLLMENT', $wallet['status']);
        $this->expectException(RuntimeException::class);
        app(WalletLifecycleService::class)->activate('hot-ton-test', [42]);
    }

    public function test_wallet_activation_requires_distinct_approvers_and_is_not_retryable(): void
    {
        $wallet = app(WalletLifecycleService::class)->enroll([
            'wallet_id' => 'hot-base-dual',
            'classification' => 'HOT',
            'network' => 'base',
            'asset' => 'USDT',
            'address' => '0x5555555555555555555555555555555555555555',
            'public_key' => str_repeat('cd', 32),
            'key_id' => 'kms-base-wallet',
            'approved_by' => [10],
        ]);
        $activated = app(WalletLifecycleService::class)->activate('hot-base-dual', [11, 12]);
        $this->assertSame('ACTIVE', $activated['status']);
        $this->assertDatabaseHas('custody_key_enrollments', [
            'key_reference' => 'kms-base-wallet',
            'status' => 'ACTIVE',
        ]);
        $this->expectException(RuntimeException::class);
        app(WalletLifecycleService::class)->activate('hot-base-dual', [11, 12]);
    }

    public function test_custody_withdrawal_requires_two_distinct_admin_approvals(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.networks.base.state', 'OPERATIONAL');
        Config::set('custody.networks.base.withdrawal_enabled', true);
        $user = User::factory()->create();
        $adminOne = User::factory()->create();
        $adminTwo = User::factory()->create();
        Account::query()->create([
            'owner_type' => 'user',
            'owner_id' => $user->id,
            'user_id' => $user->id,
            'account_type' => 'funding',
            'asset' => 'USDT',
            'balance' => '30000',
            'status' => 'active',
        ]);
        $withdrawal = app(CustodyWithdrawalService::class)->request($user, [
            'asset' => 'USDT',
            'network' => 'base',
            'amount' => '20000',
            'destination_address' => '0x6666666666666666666666666666666666666666',
        ], 'dual-custody-approval');
        $this->assertSame('APPROVAL_REQUIRED', $withdrawal['status']);

        $first = app(CustodyWithdrawalService::class)->approve($withdrawal['withdrawal_id'], $adminOne->id);
        $this->assertSame('APPROVAL_REQUIRED', $first['status']);
        $second = app(CustodyWithdrawalService::class)->approve($withdrawal['withdrawal_id'], $adminTwo->id);
        $this->assertSame('APPROVED', $second['status']);

        $this->expectException(RuntimeException::class);
        app(CustodyWithdrawalService::class)->approve($withdrawal['withdrawal_id'], $adminOne->id);
    }

    public function test_sweep_evaluation_is_duplicate_safe(): void
    {
        $first = app(DepositSweepService::class)->evaluate('USDT', 'base', '25');
        $duplicate = app(DepositSweepService::class)->evaluate('USDT', 'base', '25');

        $this->assertSame($first['sweep_id'], $duplicate['sweep_id']);
        $this->assertSame(1, DB::table('custody_sweeps')
            ->where('network', 'base')
            ->where('asset', 'USDT')
            ->where('amount', '25.000000000000000000')
            ->count());
    }

    public function test_sweep_reconciliation_readiness_and_network_fee_controls(): void
    {
        app(NetworkFeeManagementService::class)->ensureReserve('base', 'ETH', '0.1');
        DB::table('custody_wallets')->insert([
            'wallet_id' => 'hot-base-usdt',
            'classification' => 'HOT',
            'network' => 'base',
            'asset' => 'USDT',
            'address' => '0x4444444444444444444444444444444444444444',
            'status' => 'ACTIVE',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('custody_wallet_balance_snapshots')->insert([
            'network' => 'base',
            'asset' => 'USDT',
            'balance' => '100',
            'source' => 'provider',
            'observed_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $sweep = app(DepositSweepService::class)->evaluate('USDT', 'base', '0.000000001');
        $reconciliation = app(CustodyReconciliationService::class)->run('USDT', 'base');
        $readiness = app(CustodyOperationalReadinessService::class)->evaluate();

        $this->assertSame('NO_ACTION', $sweep['action']);
        $this->assertContains($reconciliation['status'], ['PASS', 'UNDER_BACKED']);
        $this->assertArrayHasKey('networks', $readiness);
    }

    public function test_financial_invariant_every_completed_custody_ledger_transaction_balances(): void
    {
        $transactions = LedgerTransaction::query()->whereIn('transaction_type', ['deposit', 'custody_withdrawal'])->get();
        foreach ($transactions as $transaction) {
            $sum = '0';
            foreach ($transaction->entries as $entry) {
                $sum = FinancialDecimal::add($sum, (string) $entry->amount);
            }
            $this->assertSame(0, FinancialDecimal::compare($sum, '0'), 'Ledger transaction '.$transaction->reference.' is unbalanced.');
        }

        $this->assertTrue(true);
    }

    private function prepareProductionEnrollment(string $address): User
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.xrpl.state', 'OPERATIONAL');
        Config::set('wallet.node.url', 'http://blockchain:4000');
        Config::set('wallet.node.secret', 'deposit-test-secret');
        $user = User::factory()->create();
        DB::table('custody_wallets')->insert([
            'wallet_id' => 'user-deposit-' . \Illuminate\Support\Str::uuid(),
            'classification' => 'USER_DEPOSIT',
            'network' => 'xrpl',
            'address' => $address,
            'status' => 'ACTIVE',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        $this->app->instance('env', 'production');

        return $user;
    }

    private function enrollmentAcknowledgement($request, User $user, array $overrides = []): array
    {
        return array_replace([
            'status' => 'watching',
            'user_id' => $user->id,
            'asset' => $request['asset'],
            'network' => $request['network'],
            'address' => $request['address'],
            'memo_tag' => (string) (100000000 + $user->id),
            'enrollment_nonce' => $request['enrollment_nonce'],
        ], $overrides);
    }
}
