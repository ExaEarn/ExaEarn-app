<?php

declare(strict_types=1);

namespace App\Services\Custody;

use RuntimeException;

class AwsKmsSigningProvider implements SigningProviderInterface
{
    public function providerId(): string
    {
        return 'kms';
    }

    public function healthCheck(): array
    {
        $executable = (string) env('AWS_CLI_PATH', 'aws');
        if (!function_exists('proc_open') || !$this->executableAvailable($executable)) {
            return ['state' => 'OFFLINE', 'signing_enabled' => false];
        }
        if (!(bool) config('custody.production_enabled', false)
            && !app()->environment(['local', 'testing'])) {
            return ['state' => 'OFFLINE', 'signing_enabled' => false];
        }
        $keyMap = (array) config('custody.kms.key_arns', []);
        if (count($keyMap) === 0) {
            return ['state' => 'OFFLINE', 'signing_enabled' => false];
        }
        if (!(bool) env('CUSTODY_KMS_CONNECTIVITY_VERIFIED', false)) {
            return ['state' => 'OFFLINE', 'signing_enabled' => false];
        }

        return ['state' => 'HEALTHY', 'signing_enabled' => true];
    }

    public function getPublicKey(string $network, string $walletReference): string
    {
        $keyArn = $this->keyArn($network, $walletReference);
        $result = $this->awsJson([
            'kms', 'get-public-key',
            '--key-id', $keyArn,
            '--query', 'PublicKey',
            '--output', 'json',
        ]);
        $publicKey = json_decode(trim((string) $result), true);
        if (!is_string($publicKey) || $publicKey === '') {
            throw new RuntimeException('AWS KMS returned an invalid public key.');
        }

        return $publicKey;
    }

    public function signTransaction(string $network, array $unsignedTransaction, array $policyContext = []): array
    {
        if (!(bool) config('custody.production_enabled', false)) {
            throw new RuntimeException('AWS KMS signing is not enabled by production custody policy.');
        }
        if (!app()->environment('production')) {
            throw new RuntimeException('AWS KMS signing is restricted to production custody only.');
        }
        if (!(bool) env('CUSTODY_KMS_CONNECTIVITY_VERIFIED', false)) {
            throw new RuntimeException('AWS KMS connectivity has not been independently verified.');
        }

        $walletReference = (string) ($unsignedTransaction['from_address'] ?? '');
        $keyArn = $this->keyArn($network, $walletReference);
        $intentDigest = (string) ($unsignedTransaction['intent_digest'] ?? '');
        if (!preg_match('/^[a-fA-F0-9]{64}$/', $intentDigest)) {
            throw new RuntimeException('AWS KMS signing requires a bound 32-byte transaction intent digest.');
        }

        $algorithm = $this->keyMap()[strtolower($network)]['signing_algorithm'] ?? '';
        if (!in_array($algorithm, ['ECDSA_SHA_256', 'ED25519_SHA_512'], true)) {
            throw new RuntimeException('Unsupported or unconfigured AWS KMS signing algorithm.');
        }
        if ($algorithm === 'ED25519_SHA_512') {
            throw new RuntimeException('Ed25519 AWS KMS signing requires independently verified payload/compatibility support.');
        }

        $messageFile = tempnam(sys_get_temp_dir(), 'exa-kms-');
        if ($messageFile === false) {
            throw new RuntimeException('Unable to allocate a transient KMS signing digest file.');
        }
        file_put_contents($messageFile, hex2bin($intentDigest));

        try {
            $response = $this->awsJson([
                'kms', 'sign',
                '--key-id', $keyArn,
                '--message', 'fileb://'.$messageFile,
                '--message-type', 'DIGEST',
                '--signing-algorithm', $algorithm,
                '--output', 'json',
            ]);
        } finally {
            @unlink($messageFile);
        }

        $json = json_decode($response, true);
        if (!is_array($json) || !is_string($json['Signature'] ?? null) || $json['Signature'] === '') {
            throw new RuntimeException('AWS KMS signing returned an invalid response.');
        }

        return [
            'provider' => $this->providerId(),
            'signed_transaction' => [
                'network' => strtolower($network),
                'intent_digest' => strtolower($intentDigest),
                'signature' => $json['Signature'],
                'key_id' => $keyArn,
            ],
        ];
    }

    private function keyMap(): array
    {
        return (array) config('custody.kms.key_arns', []);
    }

    private function keyArn(string $network, string $walletReference): string
    {
        $entry = $this->keyMap()[strtolower($network)] ?? null;
        if (!is_array($entry)) {
            throw new RuntimeException('No AWS KMS key mapping is enrolled for this network.');
        }
        $keyArn = trim((string) ($entry['key_arn'] ?? ''));
        if ($keyArn === '' || str_contains($keyArn, 'REPLACE')) {
            throw new RuntimeException('The AWS KMS key ARN is not enrolled.');
        }
        $allowedWallet = (string) ($entry['wallet_reference'] ?? '');
        if ($allowedWallet !== '' && !hash_equals($allowedWallet, $walletReference)) {
            throw new RuntimeException('KMS key is not authorized for the source custody wallet.');
        }

        return $keyArn;
    }

    private function executableAvailable(string $executable): bool
    {
        $probe = proc_open(
            escapeshellarg($executable).' --version',
            [1 => ['pipe', 'w'], 2 => ['pipe', 'w']],
            $pipes,
        );
        if (!is_resource($probe)) {
            return false;
        }
        fclose($pipes[1]);
        fclose($pipes[2]);
        return proc_close($probe) === 0;
    }

    private function awsJson(array $arguments): string
    {
        $executable = (string) env('AWS_CLI_PATH', 'aws');
        $command = array_map(static fn ($argument): string => escapeshellarg((string) $argument), array_merge([$executable], $arguments));
        $process = proc_open(
            implode(' ', $command),
            [1 => ['pipe', 'w'], 2 => ['pipe', 'w']],
            $pipes,
        );
        if (!is_resource($process)) {
            throw new RuntimeException('Unable to start the AWS KMS signing process.');
        }
        $stdout = stream_get_contents($pipes[1]);
        $stderr = stream_get_contents($pipes[2]);
        fclose($pipes[1]);
        fclose($pipes[2]);
        $exitCode = proc_close($process);
        if ($exitCode !== 0) {
            throw new RuntimeException('AWS KMS operation failed: '.trim(substr((string) $stderr, 0, 500)));
        }

        return (string) $stdout;
    }
}
