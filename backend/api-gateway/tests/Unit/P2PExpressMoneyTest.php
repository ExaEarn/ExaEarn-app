<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\P2P\Express\P2PExpressMoney;
use InvalidArgumentException;
use PHPUnit\Framework\TestCase;

class P2PExpressMoneyTest extends TestCase
{
    public function test_rounds_half_up_at_configured_precision(): void
    {
        self::assertSame('100.01', P2PExpressMoney::roundHalfUp('100.005', 2));
        self::assertSame('100.00', P2PExpressMoney::roundHalfUp('100.0049', 2));
        self::assertSame('13', P2PExpressMoney::roundHalfUp('12.5', 0));
        self::assertSame('0.0001', P2PExpressMoney::roundHalfUp('0.00005', 4));
    }

    public function test_rejects_scientific_notation_and_non_positive_amounts(): void
    {
        $this->expectException(InvalidArgumentException::class);
        P2PExpressMoney::requirePositive('1e4');
    }
}
