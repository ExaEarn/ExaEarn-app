<?php

declare(strict_types=1);

use ExaEarn\CustodySigner\CustodySigner;
use ExaEarn\CustodySigner\ProtocolException;

require_once __DIR__.'/../src/CustodySigner.php';

$temporaryDirectory = sys_get_temp_dir().DIRECTORY_SEPARATOR.'exaearn-custody-'.bin2hex(random_bytes(6));
if (!mkdir($temporaryDirectory, 0700)) {
    throw new RuntimeException('Unable to create custody protocol test directory.');
}

$keyFile = $temporaryDirectory.DIRECTORY_SEPARATOR.'hmac.key';
$databaseFile = $temporaryDirectory.DIRECTORY_SEPARATOR.'replay.sqlite';
$policyFile = $temporaryDirectory.DIRECTORY_SEPARATOR.'policy.json';
file_put_contents($keyFile, str_repeat('k', 32));
file_put_contents($policyFile, json_encode(['version' => 1, 'signing_enabled' => false, 'networks' => []], JSON_THROW_ON_ERROR));
$signer = new CustodySigner($keyFile, $databaseFile, $policyFile, 30);
$timestamp = (string) time();
$nonce = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
$body = '{"network":"ethereum"}';
$canonical = implode("\n", [$timestamp, $nonce, 'POST', '/v1/sign', hash('sha256', $body)]);
$headers = [
    'timestamp' => $timestamp,
    'nonce' => $nonce,
    'signature' => hash_hmac('sha256', $canonical, str_repeat('k', 32)),
];

try {
    $signer->verifyAndRecord('POST', '/v1/sign', $body, $headers);
} catch (Throwable $exception) {
    throw new RuntimeException('A correctly signed first request must be accepted.', 0, $exception);
}

try {
    $signer->verifyAndRecord('POST', '/v1/sign', $body, $headers);
    throw new RuntimeException('A repeated nonce must be rejected.');
} catch (ProtocolException $exception) {
    if ($exception->httpStatus !== 409 || $exception->errorCode !== 'replayed_request') {
        throw $exception;
    }
}

try {
    $signer->validateIndependentPolicy(['network' => 'ethereum'], [
        'signing_enabled' => false,
        'networks' => ['ethereum' => ['withdrawals_enabled' => false]],
    ]);
    throw new RuntimeException('A disabled custody policy must reject signing.');
} catch (ProtocolException $exception) {
    if ($exception->httpStatus !== 423 || $exception->errorCode !== 'custody_policy_disabled') {
        throw $exception;
    }
}

foreach ([$keyFile, $policyFile, $databaseFile, $databaseFile.'-wal', $databaseFile.'-shm'] as $file) {
    if (is_file($file)) {
        unlink($file);
    }
}
rmdir($temporaryDirectory);

echo "Custody request authentication, replay prevention, and disabled-policy checks passed.\n";
