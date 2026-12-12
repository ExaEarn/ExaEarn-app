<?php

declare(strict_types=1);

namespace App\Domain\P2P\Express;

use App\Services\FinancialDecimal;
use InvalidArgumentException;

final class P2PExpressMoney
{
    public static function roundHalfUp(string $value, int $scale): string
    {
        FinancialDecimal::ensureAvailable();

        if ($scale < 0 || $scale > 18 || preg_match('/^\d+(?:\.\d+)?$/', trim($value)) !== 1) {
            throw new InvalidArgumentException('A non-negative decimal amount and supported precision are required.');
        }

        [$whole, $fraction] = array_pad(explode('.', trim($value), 2), 2, '');
        $kept = str_pad(substr($fraction, 0, $scale), $scale, '0');
        $minorUnits = ltrim($whole.$kept, '0');
        $minorUnits = $minorUnits === '' ? '0' : $minorUnits;

        if (isset($fraction[$scale]) && (int) $fraction[$scale] >= 5) {
            $minorUnits = bcadd($minorUnits, '1', 0);
        }

        $factor = '1'.str_repeat('0', $scale);

        return bcdiv($minorUnits, $factor, $scale);
    }

    public static function requirePositive(string $value): string
    {
        if (preg_match('/^\d+(?:\.\d+)?$/', trim($value)) !== 1
            || FinancialDecimal::compare($value, '0') <= 0) {
            throw new InvalidArgumentException('Amount must be a positive decimal value.');
        }

        return trim($value);
    }
}
