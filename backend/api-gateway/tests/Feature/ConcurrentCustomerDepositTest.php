<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;
use App\Services\BlockchainDepositIdentity;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class ConcurrentCustomerDepositTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        $this->artisan('migrate:fresh');
        // Keep RefreshDatabase from mistaking this manually reset schema for a clean test database.
        RefreshDatabaseState::$migrated = false;
    }

    public function test_concurrent_record_deposit_attempts_credit_one_chain_event_once(): void
    {
        $user = User::factory()->create();
        $wallet = Wallet::query()->create([
            'user_id' => $user->id,
            'currency' => 'USDC',
            'available_balance' => '0',
            'locked_balance' => '0',
        ]);
        $identity = ['network' => 'ethereum', 'event_identifier' => 'log-7', 'to_address' => '0xConcurrentDepositAddress'];
        $txHash = '0xConcurrentDepositTx';
        $eventKey = BlockchainDepositIdentity::key($txHash, $identity);

        $directory = sys_get_temp_dir().DIRECTORY_SEPARATOR.'exaearn-deposit-'.bin2hex(random_bytes(8));
        if (!mkdir($directory, 0700)) {
            $this->fail('Unable to create the temporary concurrency-test directory.');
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
                        __DIR__.'/../Support/concurrent_deposit_worker.php',
                        $directory,
                        (string) $user->id,
                        $name,
                        '7.50000000',
                        'ethereum',
                        $txHash,
                        'log-7',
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
                    $this->fail('Concurrent deposit workers did not reach the start barrier.');
                }
                usleep(1000);
            }

            if (file_put_contents($directory.DIRECTORY_SEPARATOR.'start', 'go', LOCK_EX) === false) {
                $this->fail('Unable to release the concurrent deposit test barrier.');
            }
            foreach ($processes as $process) {
                $process->wait();
                $this->assertSame(0, $process->getExitCode(), $process->getErrorOutput());
            }

            $transactionIds = array_unique(array_map(static fn (Process $process): string => trim($process->getOutput()), $processes));
            $this->assertCount(1, $transactionIds, 'All workers must observe the same transaction created for the unique event.');
            $this->assertSame(1, Transaction::query()->where('deposit_event_key', $eventKey)->count());
            $this->assertSame('7.50000000', (string) $wallet->fresh()->available_balance);
            $this->assertSame(1, $wallet->walletTransactions()->count());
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
