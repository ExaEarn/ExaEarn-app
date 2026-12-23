<?php

declare(strict_types=1);

use App\Services\Custody\DepositMonitoringService;
use Illuminate\Contracts\Console\Kernel;

require dirname(__DIR__, 2).'/vendor/autoload.php';

$app = require dirname(__DIR__, 2).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

[$script, $directory, $gateName, $evidenceJson, $attempts] = $argv;
$readyFile = $directory.DIRECTORY_SEPARATOR.'ready-'.$gateName;
$gateFile = $directory.DIRECTORY_SEPARATOR.'start';
$evidence = json_decode($evidenceJson, true, 512, JSON_THROW_ON_ERROR);

if (file_put_contents($readyFile, 'ready', LOCK_EX) === false) {
    throw new RuntimeException('Unable to signal readiness to the custody deposit test.');
}

$deadline = microtime(true) + 15;
while (!is_file($gateFile)) {
    if (microtime(true) >= $deadline) {
        throw new RuntimeException('Concurrent custody deposit test barrier timed out.');
    }
    usleep(1000);
}

$deposits = $app->make(DepositMonitoringService::class);
$credited = null;
for ($attempt = 0; $attempt < (int) $attempts; $attempt++) {
    $deposit = $deposits->detect($evidence);
    $confirmed = $deposits->updateConfirmations(
        (string) $deposit['deposit_id'],
        (int) $evidence['confirmations'],
        $evidence['block_hash'] ?? null,
    );
    $credited = $deposits->creditConfirmed((string) $confirmed['deposit_id']);
}

fwrite(STDOUT, (string) $credited['deposit_id']);
