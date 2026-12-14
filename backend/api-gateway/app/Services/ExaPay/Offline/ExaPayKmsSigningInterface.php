<?php

declare(strict_types=1);

namespace App\Services\ExaPay\Offline;

interface ExaPayKmsSigningInterface
{
    public function signCanonicalPayload(string $keyId, string $canonicalPayload, string $purpose): array;

    public function publicKey(string $keyId): ?string;

    public function revokeKey(string $keyId, string $reason, string $approvalId): bool;
}
