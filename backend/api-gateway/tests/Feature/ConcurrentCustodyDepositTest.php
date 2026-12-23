<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Account;
use App\Models\LedgerTransaction;
use App\Models\User;
use App\Services\Custody\CustodyAddressService;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Support\Facades\Config;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class ConcurrentCustodyDepositTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('migrate:fresh');
        // Keep RefreshDatabase from mistaking this manually reset schema for a clean test database.
        RefreshDatabaseState::$migrated = false;
    }

    public function test_concurrent_xrpl_callbacks_credit_one_deposit_once(): void
    {
        Config::set('custody.financial_services_enabled', true);
        Config::set('custody.production_enabled', true);
        Config::set('custody.networks.xrpl.state', 'OPERATIONAL');
        $user = User::factory()->create();
        $address = app(CustodyAddressService::class)->getOrCreateDepositAddress($user, 'XRP', 'xrpl');
        $txHash = str_repeat('c', 64);
        $evidence = [
            'network' => 'xrpl',
            'asset' => 'XRP',
            'tx_hash' => $txHash,
            'event_identifier' => 'xrpl:'.$txHash.':payment:105:1:'.$address['memo_tag'],
            'block_height' => 105,
            'block_hash' => str_repeat('d', 64),
            'destination' => $address['address'],
            'sender' => 'rConcurrentSender',
            'amount' => '2.500000',
            'confirmations' => 1,
            'memo_tag' => $address['memo_tag'],
            'metadata' => ['asset_type' => 'native', 'destination_tag' => $address['memo_tag']],
        ];

        $directory = sys_get_temp_dir().DIRECTORY_SEPARATOR.'exaearn-custody-deposit-'.bin2hex(random_bytes(8));
        if (!mkdir($directory, 0700)) {
            $this->fail('Unable to create the temporary custody concurrency-test directory.');
        }

        $processes = [];
        try {
            $workerCount = 10;
            $attemptsPerWorker = 10;
            for ($index = 0; $index < $workerCount; $index++) {
                $name = 'worker-'.$index;
                $process = new Process(
                    [
                        PHP_BINARY,
                        __DIR__.'/../Support/concurrent_custody_deposit_worker.php',
                        $directory,
                        $name,
                        json_encode($evidence, JSON_THROW_ON_ERROR),
                        (string) $attemptsPerWorker,
                    ],
                    dirname(__DIR__, 2),
                    array_merge($_ENV, ['APP_ENV' => 'testing'])
                );
                $process->start();
                $processes[$name] = $process;
            }

            $deadline = microtime(true) + 120;
            while (count(glob($directory.DIRECTORY_SEPARATOR.'ready-worker-*') ?: []) < $workerCount) {
                foreach ($processes as $process) {
                    if (!$process->isRunning() && $process->getExitCode() !== null) {
                        $this->fail($process->getErrorOutput().$process->getOutput());
                    }
                }
                if (microtime(true) >= $deadline) {
                    $this->fail('Concurrent custody deposit workers did not reach the start barrier.');
                }
                usleep(1000);
            }

            if (file_put_contents($directory.DIRECTORY_SEPARATOR.'start', 'go', LOCK_EX) === false) {
                $this->fail('Unable to release the concurrent custody deposit test barrier.');
            }
            foreach ($processes as $process) {
                $process->wait();
                $this->assertSame(0, $process->getExitCode(), $process->getErrorOutput());
            }

            $depositIds = array_unique(array_map(static fn (Process $process): string => trim($process->getOutput()), $processes));
            $this->assertCount(1, $depositIds);
            $this->assertSame(1, DB::table('custody_deposits')
                ->where('network', 'xrpl')
                ->where('tx_hash', $txHash)
                ->where('event_identifier', $evidence['event_identifier'])
                ->count());
            $this->assertSame(1, LedgerTransaction::query()->where('transaction_type', 'deposit')->count());
            $this->assertSame(
                '2.500000000000000000',
                (string) Account::query()->where('user_id', $user->id)->where('asset', 'XRP')->value('balance'),
            );
        } finally {
            foreach ($processes as $process) {
                if ($process->isRunning()) {
                    $process->stop(1);
                }
            }
            foreach (glob($directory.DIRECTORY_SEPARATOR.'*') ?: [] as $file) {
                if (is_file($file)) {
                    unlink($file);
                }
            }
            rmdir($directory);
        }
    }
}
