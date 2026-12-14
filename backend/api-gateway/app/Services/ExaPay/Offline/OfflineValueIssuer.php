<?php

declare(strict_types=1);

namespace App\Services\ExaPay\Offline;

interface OfflineValueIssuer
{
    public function authorizationStatus(): array;
    public function assertIssueAllowed(string $asset, int $amountMinor): void;
    public function reserveStatus(string $asset): array;
    public function suspend(string $reason): void;
}
