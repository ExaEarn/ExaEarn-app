<?php

declare(strict_types=1);

namespace App\Services\BillPayments;

use App\Exceptions\BillPaymentUnavailableException;
use App\Models\BillPaymentBeneficiary;
use App\Models\BillPaymentProvider;
use App\Models\BillPaymentTransaction;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class BillPaymentService
{
    public function __construct(
        private readonly BillPaymentProviderRegistry $providers,
        private readonly BillPaymentReadinessService $readiness,
    ) {}

    public function catalog(): array
    {
        $providers = BillPaymentProvider::query()
            ->whereIn('status', ['ACTIVE', 'CONFIGURATION_REQUIRED'])
            ->get(['provider_code', 'display_name', 'country_code', 'currency', 'categories', 'status', 'execution_enabled']);

        $categories = collect(config('bill_payments.categories', []))
            ->map(function (array $category) use ($providers): array {
                $matchingProviders = $providers
                    ->filter(fn (BillPaymentProvider $provider): bool => in_array(
                        $category['code'],
                        (array) $provider->categories,
                        true,
                    ))
                    ->map(fn (BillPaymentProvider $provider): array => [
                        'code' => $provider->provider_code,
                        'name' => $provider->display_name,
                        'country' => $provider->country_code,
                        'currency' => $provider->currency,
                        'status' => 'COMING_SOON',
                        'available' => false,
                    ])
                    ->values()
                    ->all();

                return [
                    ...$category,
                    'status' => 'COMING_SOON',
                    'available' => false,
                    'providers' => $matchingProviders,
                ];
            })
            ->values()
            ->all();

        return [
            'categories' => $categories,
            'features' => [
                'scheduled_payments' => false,
                'automatic_renewals' => false,
                'reminders' => false,
                'cashback' => false,
                'international_payments' => false,
            ],
            'readiness' => $this->readiness->evaluate(),
        ];
    }

    public function quote(array $request): array
    {
        $provider = $this->providers->provider((string) $request['provider_code']);

        return $provider->quote($request);
    }

    public function verifyRecipient(array $request): array
    {
        $provider = $this->providers->provider((string) $request['provider_code']);

        return $provider->verifyRecipient($request);
    }

    public function createTransaction(User $user, array $request): never
    {
        $readiness = $this->readiness->evaluate();
        if ($readiness['blockers'] !== []) {
            throw new BillPaymentUnavailableException('Bill payments are not enabled for real transactions.');
        }

        throw new BillPaymentUnavailableException('The bill payment settlement pipeline is not released.');
    }

    public function history(User $user, int $perPage = 20): LengthAwarePaginator
    {
        return BillPaymentTransaction::query()
            ->where('user_id', $user->id)
            ->latest('created_at')
            ->paginate(min(max($perPage, 1), 100));
    }

    public function findForUser(User $user, string $transactionUuid): BillPaymentTransaction
    {
        return BillPaymentTransaction::query()
            ->where('user_id', $user->id)
            ->where('transaction_uuid', $transactionUuid)
            ->firstOrFail();
    }

    public function beneficiaries(User $user): array
    {
        return BillPaymentBeneficiary::query()
            ->where('user_id', $user->id)
            ->where('active', true)
            ->latest('updated_at')
            ->limit(100)
            ->get()
            ->map(fn (BillPaymentBeneficiary $beneficiary): array => $this->beneficiaryPayload($beneficiary))
            ->all();
    }

    public function saveBeneficiary(User $user, array $request): BillPaymentBeneficiary
    {
        $categoryExists = collect(config('bill_payments.categories', []))
            ->contains(fn (array $category): bool => $category['code'] === $request['category_code']);
        if (! $categoryExists) {
            throw ValidationException::withMessages(['category_code' => 'Unsupported bill payment category.']);
        }

        $recipient = trim((string) $request['recipient']);
        $fingerprintKey = (string) config('app.key');
        if ($fingerprintKey === '') {
            throw new \RuntimeException('Application encryption key is not configured.');
        }

        return BillPaymentBeneficiary::query()->create([
            'beneficiary_uuid' => (string) Str::uuid(),
            'user_id' => $user->id,
            'category_code' => $request['category_code'],
            'provider_code' => $request['provider_code'] ?? null,
            'label' => trim((string) $request['label']),
            'recipient_details' => ['recipient' => $recipient],
            'recipient_fingerprint' => hash_hmac('sha256', mb_strtolower($recipient), $fingerprintKey),
            'country_code' => strtoupper((string) ($request['country_code'] ?? 'NG')),
            'currency' => strtoupper((string) ($request['currency'] ?? 'NGN')),
            'active' => true,
        ]);
    }

    public function renameBeneficiary(User $user, string $beneficiaryUuid, string $label): BillPaymentBeneficiary
    {
        $beneficiary = BillPaymentBeneficiary::query()
            ->where('user_id', $user->id)
            ->where('beneficiary_uuid', $beneficiaryUuid)
            ->where('active', true)
            ->firstOrFail();
        $beneficiary->label = trim($label);
        $beneficiary->save();

        return $beneficiary;
    }

    public function removeBeneficiary(User $user, string $beneficiaryUuid): void
    {
        $beneficiary = BillPaymentBeneficiary::query()
            ->where('user_id', $user->id)
            ->where('beneficiary_uuid', $beneficiaryUuid)
            ->where('active', true)
            ->firstOrFail();
        $beneficiary->active = false;
        $beneficiary->save();
    }

    private function beneficiaryPayload(BillPaymentBeneficiary $beneficiary): array
    {
        $details = (array) $beneficiary->recipient_details;
        $recipient = (string) ($details['recipient'] ?? '');
        $maskedRecipient = $recipient === ''
            ? ''
            : str_repeat('*', max(strlen($recipient) - 4, 0)).substr($recipient, -4);

        return [
            'beneficiary_uuid' => $beneficiary->beneficiary_uuid,
            'category_code' => $beneficiary->category_code,
            'provider_code' => $beneficiary->provider_code,
            'label' => $beneficiary->label,
            'recipient_masked' => $maskedRecipient,
            'country_code' => $beneficiary->country_code,
            'currency' => $beneficiary->currency,
            'updated_at' => $beneficiary->updated_at,
        ];
    }
}
