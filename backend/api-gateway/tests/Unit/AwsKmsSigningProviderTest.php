<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Services\Custody\AwsKmsSigningProvider;
use Illuminate\Support\Facades\Config;
use RuntimeException;
use Tests\TestCase;

class AwsKmsSigningProviderTest extends TestCase
{
    public function test_kms_signer_is_not_enabled_without_production_policy(): void
    {
        Config::set('custody.production_enabled', false);

        $this->expectException(RuntimeException::class);
        app(AwsKmsSigningProvider::class)->signTransaction('base', [
            'from_address' => '0x123',
            'intent_digest' => str_repeat('a', 64),
        ], []);
    }

    public function test_kms_health_fails_closed_without_key_map(): void
    {
        Config::set('custody.production_enabled', true);
        Config::set('custody.kms.key_arns', []);

        $health = app(AwsKmsSigningProvider::class)->healthCheck();

        $this->assertSame('OFFLINE', $health['state']);
        $this->assertFalse($health['signing_enabled']);
    }
}
