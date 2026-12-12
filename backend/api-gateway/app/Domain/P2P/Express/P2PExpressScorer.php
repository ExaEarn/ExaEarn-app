<?php

declare(strict_types=1);

namespace App\Domain\P2P\Express;

use InvalidArgumentException;

final class P2PExpressScorer
{
    public const VERSION = 'p2p-express-score-v1';

    private const FACTORS = [
        'price',
        'completion',
        'settlement_speed',
        'liquidity',
        'dispute',
        'merchant_availability',
    ];

    public function score(array $factors, array $weights): array
    {
        $totalWeight = 0.0;
        $weightedScore = 0.0;
        $normalizedFactors = [];

        foreach (self::FACTORS as $factor) {
            $weight = (float) ($weights[$factor] ?? 0);
            $value = (float) ($factors[$factor] ?? 0);
            if ($weight < 0 || ! is_finite($weight) || ! is_finite($value)) {
                throw new InvalidArgumentException('Scoring weights and factors must be finite and non-negative.');
            }

            $value = max(0.0, min(100.0, $value));
            $totalWeight += $weight;
            $weightedScore += $value * $weight;
            $normalizedFactors[$factor] = round($value, 4);
        }

        if ($totalWeight <= 0) {
            throw new InvalidArgumentException('At least one positive scoring weight is required.');
        }

        return [
            'version' => self::VERSION,
            'score' => round($weightedScore / $totalWeight, 4),
            'factors' => $normalizedFactors,
            'weights' => array_intersect_key($weights, array_flip(self::FACTORS)),
        ];
    }
}
