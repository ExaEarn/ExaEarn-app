<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Services\Custody\RemoteSigningProvider;
use App\Services\Custody\SigningProviderInterface;
use App\Services\Custody\DevelopmentSigningProvider;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use RuntimeException;
use Tests\TestCase;

class RemoteSigningProviderTest extends TestCase
{
    private array $files = [];

    protected function setUp(): void
    {
        parent::setUp();

        foreach (['ca_file', 'client_certificate_file', 'client_key_file', 'hmac_key_file'] as $name) {
            $path = tempnam(sys_get_temp_dir(), 'exaearn-custody-');
            $this->assertNotFalse($path);
            file_put_contents($path, $name === 'hmac_key_file' ? str_repeat('k', 32) : 'test-only');
            $this->files[$name] = $path;
        }

        config([
            'custody.remote_signer' => $this->files + [
                'url' => 'https://custody.internal:8443',
                'timeout_seconds' => 3,
            ],
        ]);
    }

    protected function tearDown(): void
    {
        foreach ($this->files as $path) {
            if (is_file($path)) {
                unlink($path);
            }
        }

        parent::tearDown();
    }

    public function test_signing_request_is_signed_over_the_exact_body_and_requires_a_valid_response(): void
    {
        Http::fake(fn () => Http::response([
            'signed_transaction' => ['transaction_bytes' => 'test-only'],
            'provider' => 'external_signer',
        ]));

        $result = app(RemoteSigningProvider::class)->signTransaction('base', [
            'withdrawal_id' => 'withdrawal-123',
            'to_address' => 'test-destination',
        ], ['approval_id' => 'approval-123']);

        $this->assertSame('external_signer', $result['provider']);
        Http::assertSent(function (Request $request): bool {
            $timestamp = (string) (array_values((array) $request->header('X-ExaEarn-Timestamp'))[0] ?? '');
            $nonce = (string) (array_values((array) $request->header('X-ExaEarn-Nonce'))[0] ?? '');
            $signature = (string) (array_values((array) $request->header('X-ExaEarn-Signature'))[0] ?? '');
            $canonical = implode("\n", [
                $timestamp,
                $nonce,
                'POST',
                '/v1/sign',
                hash('sha256', $request->body()),
            ]);

            return $request->url() === 'https://custody.internal:8443/v1/sign'
                && hash_equals(hash_hmac('sha256', $canonical, str_repeat('k', 32)), $signature);
        });
    }

    public function test_signing_rejects_non_success_responses_instead_of_returning_a_fallback(): void
    {
        Http::fake(fn () => Http::response(['error' => 'signing disabled'], 423));

        $this->expectException(\Illuminate\Http\Client\RequestException::class);
        app(RemoteSigningProvider::class)->signTransaction('base', ['withdrawal_id' => 'withdrawal-123']);
    }

    public function test_remote_signer_requires_https_configuration(): void
    {
        config(['custody.remote_signer.url' => 'http://custody.internal:8443']);

        $this->expectException(RuntimeException::class);
        app(RemoteSigningProvider::class)->healthCheck();
    }

    public function test_remote_health_does_not_claim_signing_is_enabled(): void
    {
        Http::fake(fn () => Http::response([
            'state' => 'HEALTHY',
            'signing_enabled' => false,
        ]));

        $this->assertSame([
            'state' => 'HEALTHY',
            'signing_enabled' => false,
        ], app(RemoteSigningProvider::class)->healthCheck());
    }

    public function test_development_provider_remains_the_default_binding(): void
    {
        config(['custody.signing.provider' => 'development_local']);

        $this->assertInstanceOf(DevelopmentSigningProvider::class, app(SigningProviderInterface::class));
    }

    public function test_unimplemented_provider_does_not_fall_back_to_development_signing(): void
    {
        config(['custody.signing.provider' => 'hsm']);

        $this->expectException(RuntimeException::class);
        app(SigningProviderInterface::class);
    }
}
