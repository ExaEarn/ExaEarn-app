<?php

declare(strict_types=1);

namespace App\Services\ExaPay\Offline;

use RuntimeException;

final class MockOfflineValueIssuer implements OfflineValueIssuer
{
    public function authorizationStatus(): array
    {
        return [
            'status' => 'NOT_STARTED',
            'adapter' => 'MOCK',
            'licensed_entity' => false,
            'real_money_accessible' => false,
        ];
    }

    public function assertIssueAllowed(string $asset, int $amountMinor): void
    {
        throw new RuntimeException('No licensed real-money offline issuer is approved. SIMUSDT sandbox issuance remains simulation-only.');
    }

    public function reserveStatus(string $asset): array
    {
        return [
            'asset' => $asset,
            'backing_verified' => false,
            'real_money_accessible' => false,
            'status' => 'BLOCKED',
        ];
    }

    public function suspend(string $reason): void
    {
    }
}
