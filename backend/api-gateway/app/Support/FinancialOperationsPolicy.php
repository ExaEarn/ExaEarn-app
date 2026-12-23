<?php

declare(strict_types=1);

namespace App\Support;

use RuntimeException;

class FinancialOperationsPolicy
{
    public function enabled(): bool
    {
        return app()->environment(['local', 'testing'])
            || (bool) config('custody.financial_services_enabled', false);
    }

    public function assertEnabled(string $operation): void
    {
        if (!$this->enabled()) {
            throw new RuntimeException("Financial operation is disabled by production policy: {$operation}.");
        }
    }

    public function assertCustodyEnabled(string $operation): void
    {
        if (!$this->custodyEnabled()) {
            throw new RuntimeException("Custody operation is disabled by production policy: {$operation}.");
        }
    }

    public function custodyEnabled(): bool
    {
        return app()->environment(['local', 'testing'])
            || ($this->enabled() && (bool) config('custody.production_enabled', false));
    }
}
