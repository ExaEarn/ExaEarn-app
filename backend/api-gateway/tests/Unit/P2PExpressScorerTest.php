<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Domain\P2P\Express\P2PExpressScorer;
use PHPUnit\Framework\TestCase;

class P2PExpressScorerTest extends TestCase
{
    public function test_score_is_deterministic_and_clamps_out_of_range_factors(): void
    {
        $scorer = new P2PExpressScorer;
        $factors = [
            'price' => 120,
            'completion' => 80,
            'settlement_speed' => 60,
            'liquidity' => 40,
            'dispute' => 20,
            'merchant_availability' => 0,
        ];
        $weights = [
            'price' => 35,
            'completion' => 25,
            'settlement_speed' => 15,
            'liquidity' => 10,
            'dispute' => 10,
            'merchant_availability' => 5,
        ];

        $first = $scorer->score($factors, $weights);
        $second = $scorer->score($factors, $weights);

        self::assertSame($first, $second);
        self::assertSame(100.0, $first['factors']['price']);
        self::assertSame(70.0, $first['score']);
        self::assertSame(P2PExpressScorer::VERSION, $first['version']);
    }
}
