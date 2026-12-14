<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\PaymentMethodRegistry;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use RuntimeException;

class PaymentMethodRegistryService
{
    public function catalog(): Collection
    {
        return PaymentMethodRegistry::query()
            ->orderBy('provider_name')
            ->orderBy('method_type')
            ->get();
    }

    public function activeMethodTypes(string $mode, ?string $currency = null, ?string $country = null): array
    {
        return $this->activeQuery($mode, $currency, $country)
            ->orderBy('method_type')
            ->pluck('method_type')
            ->all();
    }

    public function activeMethodTypesForModes(array $modes, ?string $currency = null, ?string $country = null): array
    {
        $activeMethods = null;
        foreach (array_unique(array_filter(array_map(
            static fn ($mode): string => strtolower(trim((string) $mode)),
            $modes
        ))) as $mode) {
            $methods = $this->activeMethodTypes($mode, $currency, $country);
            $activeMethods = $activeMethods === null
                ? $methods
                : array_values(array_intersect($activeMethods, $methods));
        }

        return $activeMethods ?? [];
    }

    public function activeCurrencies(string $mode, ?string $country = null): array
    {
        return $this->activeQuery($mode, null, $country)
            ->get(['currencies'])
            ->flatMap(fn (PaymentMethodRegistry $method) => $method->currencies ?? [])
            ->map(fn (string $currency) => strtoupper($currency))
            ->unique()
            ->sort()
            ->values()
            ->all();
    }

    public function countryForCurrency(string $currency): ?string
    {
        $countries = array_values(array_filter(
            (array) config('fiat.currencies.'.strtoupper($currency).'.countries', []),
            'is_string'
        ));

        return count($countries) === 1 ? strtoupper($countries[0]) : null;
    }

    public function assertActive(
        string $methodType,
        string $mode,
        ?string $currency = null,
        ?string $country = null
    ): PaymentMethodRegistry {
        $method = $this->activeQuery($mode, $currency, $country)
            ->where('method_type', trim($methodType))
            ->first();

        if ($method === null) {
            throw new RuntimeException(sprintf(
                'Payment method "%s" is not approved and available for %s.',
                trim($methodType),
                strtolower($mode)
            ));
        }

        return $method;
    }

    private function activeQuery(string $mode, ?string $currency, ?string $country): Builder
    {
        return PaymentMethodRegistry::query()
            ->where('status', 'ACTIVE')
            ->where('provider_approval_status', 'APPROVED')
            ->whereJsonContains('supported_modes', strtolower($mode))
            ->when($currency !== null, fn ($query) => $query->whereJsonContains('currencies', strtoupper($currency)))
            ->when($country !== null, fn ($query) => $query->whereJsonContains('countries', strtoupper($country)));
    }
}
