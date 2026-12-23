<?php

declare(strict_types=1);

use App\Services\TransactionService;
use Illuminate\Contracts\Console\Kernel;

require dirname(__DIR__, 2).'/vendor/autoload.php';

$app = require dirname(__DIR__, 2).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

[$script, $directory, $userId, $gateName, $amount, $network, $txHash, $eventIdentifier, $attempts] = $argv;
$readyFile = $directory.DIRECTORY_SEPARATOR.'ready-'.$gateName;
$gateFile = $directory.DIRECTORY_SEPARATOR.'start';

if (file_put_contents($readyFile, 'ready', LOCK_EX) === false) {
    throw new RuntimeException('Unable to signal readiness to the concurrent deposit test.');
}

$deadline = microtime(true) + 15;
while (!is_file($gateFile)) {
    if (microtime(true) >= $deadline) {
        throw new RuntimeException('Concurrent deposit test barrier timed out.');
    }
    usleep(1000);
}

$transaction = null;
for ($attempt = 0; $attempt < (int) $attempts; $attempt++) {
    $transaction = $app->make(TransactionService::class)->recordDeposit(
        (int) $userId,
        'USDC',
        $amount,
        null,
        $txHash,
        [
            'network' => $network,
            'event_identifier' => $eventIdentifier,
            'to_address' => '0xConcurrentDepositAddress',
        ]
    );
}

fwrite(STDOUT, $transaction->transaction_id);
