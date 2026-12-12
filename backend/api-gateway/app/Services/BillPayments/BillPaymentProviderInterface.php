<?php

declare(strict_types=1);

namespace App\Services\BillPayments;

interface BillPaymentProviderInterface
{
    public function key(): string;

    public function capabilities(): array;

    public function quote(array $request): array;

    public function verifyRecipient(array $request): array;

    public function submit(array $request): array;

    public function transactionStatus(string $providerReference): array;

    public function verifyWebhook(array $payload, string $rawBody, array $headers): bool;

    public function normalizeWebhook(array $payload): array;
}
