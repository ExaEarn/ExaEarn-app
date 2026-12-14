<?php

declare(strict_types=1);

namespace App\Domain\P2P\Services;

use RuntimeException;

final class P2PSettingsException extends RuntimeException
{
    public function __construct(
        public readonly string $errorCode,
        string $message,
        public readonly int $httpStatus = 422,
    ) {
        parent::__construct($message);
    }
}
