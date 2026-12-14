<?php

declare(strict_types=1);

namespace App\Services\ExaPay\Offline;

final class UnsupportedExaPayKmsSigningProvider implements ExaPayKmsSigningInterface
{
    public function signCanonicalPayload(string $keyId, string $canonicalPayload, string $purpose): array
    {
        throw new \RuntimeException('AWS KMS/HSM signing is not configured for this environment.');
    }

    public function publicKey(string $keyId): ?string
    {
        return null;
    }

    public function revokeKey(string $keyId, string $reason, string $approvalId): bool
    {
        throw new \RuntimeException('AWS KMS/HSM key revocation is not configured for this environment.');
    }
}
