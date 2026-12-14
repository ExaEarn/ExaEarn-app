<?php

declare(strict_types=1);

namespace App\Domain\MerchantGovernance;

use RuntimeException;

final class MerchantGovernanceException extends RuntimeException
{
    public function __construct(
        public readonly string $errorCode,
        string $message,
        public readonly int $httpStatus = 422,
        public readonly array $details = [],
    ) {
        parent::__construct($message);
    }
}
