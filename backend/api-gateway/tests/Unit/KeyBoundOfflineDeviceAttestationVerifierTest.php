<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Services\ExaPay\Offline\KeyBoundOfflineDeviceAttestationVerifier;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

final class KeyBoundOfflineDeviceAttestationVerifierTest extends TestCase
{
    public function test_device_key_binding_is_verified_but_untrusted_platform_attestation_stays_software_only(): void
    {
        // Public, deterministic NIST P-256 generator key; private scalar 1 is
        // test-only and must never be used by the application.
        $x = '6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296';
        $y = '4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5';
        $derHex = '30770201010420'.str_repeat('00', 31).'01a00a06082a8648ce3d030107a14403420004'.$x.$y;
        $privateDer = hex2bin($derHex);
        self::assertIsString($privateDer);
        $privatePem = "-----BEGIN EC PRIVATE KEY-----\n".chunk_split(base64_encode($privateDer), 64, "\n")."-----END EC PRIVATE KEY-----\n";
        $private = openssl_pkey_get_private($privatePem);
        self::assertNotFalse($private);
        $details = openssl_pkey_get_details($private);
        self::assertIsArray($details);
        $publicPem = $details['key'];
        $rawPublic = '04'.str_pad(bin2hex($details['ec']['x']), 64, '0', STR_PAD_LEFT)
            .str_pad(bin2hex($details['ec']['y']), 64, '0', STR_PAD_LEFT);
        $challenge = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $binding = 'EXAEARN_EXAPAY_DEVICE_KEY_V1|'.$challenge.'|'.$rawPublic;
        self::assertTrue(openssl_sign($binding, $signature, $privatePem, OPENSSL_ALGO_SHA256));
        $fingerprint = hash('sha256', preg_replace('/\s+/', '', $publicPem) ?: $publicPem);
        $attestation = [
            'key_binding_message' => $binding,
            'key_binding_signature' => base64_encode($signature),
            'attestation_chain_base64' => [base64_encode('leaf'), base64_encode('root')],
        ];
        $verifier = new KeyBoundOfflineDeviceAttestationVerifier();
        $result = $verifier->verify('0f8fad5b-d9cb-469f-a165-70867728950e', $publicPem, $fingerprint, 'android_keystore', $challenge, $attestation);
        self::assertSame('REJECTED', $result['status']);
        self::assertSame('SOFTWARE_ONLY', $result['trust_class']);
        self::assertSame('platform_attestation_evidence_malformed', $result['reason_code']);

        $attestation['key_binding_message'] .= '|tampered';
        $rejected = $verifier->verify('0f8fad5b-d9cb-469f-a165-70867728950e', $publicPem, $fingerprint, 'android_keystore', $challenge, $attestation);
        self::assertSame('REJECTED', $rejected['status']);
        self::assertSame('device_key_challenge_binding_invalid', $rejected['reason_code']);

        $attestation['key_binding_message'] = $binding;
        $attestation['key_binding_signature'] = base64_encode('forged-signature');
        $forged = $verifier->verify('0f8fad5b-d9cb-469f-a165-70867728950e', $publicPem, $fingerprint, 'android_keystore', $challenge, $attestation);
        self::assertSame('REJECTED', $forged['status']);
        self::assertSame('device_key_challenge_binding_invalid', $forged['reason_code']);
    }

    public function test_apple_app_attest_never_promotes_a_separate_enrollment_key_as_verified_hardware(): void
    {
        $x = '6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296';
        $y = '4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5';
        $derHex = '30770201010420'.str_repeat('00', 31).'01a00a06082a8648ce3d030107a14403420004'.$x.$y;
        $privateDer = hex2bin($derHex);
        self::assertIsString($privateDer);
        $privatePem = "-----BEGIN EC PRIVATE KEY-----\n".chunk_split(base64_encode($privateDer), 64, "\n")."-----END EC PRIVATE KEY-----\n";
        $private = openssl_pkey_get_private($privatePem);
        self::assertNotFalse($private);
        $details = openssl_pkey_get_details($private);
        self::assertIsArray($details);
        $publicPem = $details['key'];
        $rawPublic = '04'.str_pad(bin2hex($details['ec']['x']), 64, '0', STR_PAD_LEFT)
            .str_pad(bin2hex($details['ec']['y']), 64, '0', STR_PAD_LEFT);
        $challenge = rtrim(strtr(base64_encode(random_bytes(32)), '+/', '-_'), '=');
        $binding = 'EXAEARN_EXAPAY_DEVICE_KEY_V1|'.$challenge.'|'.$rawPublic;
        self::assertTrue(openssl_sign($binding, $signature, $privatePem, OPENSSL_ALGO_SHA256));
        $fingerprint = hash('sha256', preg_replace('/\s+/', '', $publicPem) ?: $publicPem);

        $result = (new KeyBoundOfflineDeviceAttestationVerifier())->verify(
            '0f8fad5b-d9cb-469f-a165-70867728950e',
            $publicPem,
            $fingerprint,
            'ios_app_attest',
            $challenge,
            [
                'key_id' => 'test-app-attest-key',
                'attestation_object_base64' => base64_encode('malformed-but-untrusted'),
                'key_binding_message' => $binding,
                'key_binding_signature' => base64_encode($signature),
            ],
        );

        self::assertSame('REJECTED', $result['status']);
        self::assertSame('SOFTWARE_ONLY', $result['trust_class']);
        self::assertSame('platform_attestation_evidence_malformed', $result['reason_code']);
    }

    public function test_android_application_identity_is_taken_from_signed_der_not_client_claims(): void
    {
        $verifier = new KeyBoundOfflineDeviceAttestationVerifier();
        $digest = hash('sha256', 'approved signer', true);
        $appId = $this->derSequence(
            $this->derSet($this->derSequence($this->derOctet('exaearn.com').$this->derInteger(1))),
            $this->derSet($this->derOctet($digest)),
        );
        $method = new \ReflectionMethod($verifier, 'androidApplicationIdentityMatches');
        self::assertTrue($method->invoke($verifier, $appId, 'exaearn.com', [bin2hex($digest)]));
        self::assertFalse($method->invoke($verifier, $appId, 'attacker.example', [bin2hex($digest)]));
        self::assertFalse($method->invoke($verifier, $appId, 'exaearn.com', [str_repeat('0', 64)]));
        self::assertFalse($method->invoke($verifier, "\x30\x01\xff", 'exaearn.com', [bin2hex($digest)]));
    }

    public function test_untrusted_android_certificate_path_is_rejected(): void
    {
        [$rootPem, $rootDer, $leafDer] = $this->makeCertificateChain();
        [$otherRootPem] = $this->makeCertificateChain();
        $method = new \ReflectionMethod(new KeyBoundOfflineDeviceAttestationVerifier(), 'validateCertificatePath');

        self::assertTrue($method->invoke(new KeyBoundOfflineDeviceAttestationVerifier(), [$leafDer, $rootDer], $rootPem));
        self::assertFalse($method->invoke(new KeyBoundOfflineDeviceAttestationVerifier(), [$leafDer, $rootDer], $otherRootPem));
        self::assertFalse($method->invoke(new KeyBoundOfflineDeviceAttestationVerifier(), [$leafDer."\0"], $rootPem));
        self::assertFalse($method->invoke(
            new KeyBoundOfflineDeviceAttestationVerifier(),
            [$leafDer, $rootDer],
            $rootPem,
            new \DateTimeImmutable('+3 days'),
        ), 'Expired leaf/root paths must fail even when their signatures are otherwise valid.');
    }

    public function test_android_revocation_feed_is_checked_for_every_certificate_and_fails_closed_when_stale(): void
    {
        [, $rootDer, $leafDer] = $this->makeCertificateChain();
        $leaf = openssl_x509_read("-----BEGIN CERTIFICATE-----\n".chunk_split(base64_encode($leafDer), 64, "\n")."-----END CERTIFICATE-----\n");
        self::assertNotFalse($leaf);
        $serial = strtolower((string) openssl_x509_parse($leaf)['serialNumberHex']);
        $cacheKey = 'exapay.android.attestation.revocation.v1';
        Cache::forget($cacheKey);
        Http::fake(['https://android.googleapis.com/attestation/status' => Http::response(
            ['entries' => [$serial => ['status' => 'REVOKED']]],
            200,
            ['Cache-Control' => 'public, max-age=3600'],
        )]);
        $method = new \ReflectionMethod(new KeyBoundOfflineDeviceAttestationVerifier(), 'androidRevocationStatus');
        self::assertSame('revoked', $method->invoke(
            new KeyBoundOfflineDeviceAttestationVerifier(),
            [$leafDer, $rootDer],
            ['revocation_max_age_seconds' => 3600],
        ));
        Http::assertSent(fn ($request): bool => $request->url() === 'https://android.googleapis.com/attestation/status');

        Cache::put($cacheKey, [
            'entries' => [], 'fetched_at' => time() - 7200, 'expires_at' => time() + 60,
        ], 60);
        self::assertSame('unavailable', $method->invoke(
            new KeyBoundOfflineDeviceAttestationVerifier(),
            [$leafDer, $rootDer],
            ['revocation_max_age_seconds' => 3600],
        ));

        Cache::put($cacheKey, [
            'entries' => [], 'fetched_at' => time(), 'expires_at' => time() + 600,
        ], 600);
        $root = openssl_x509_read("-----BEGIN CERTIFICATE-----\n".chunk_split(base64_encode($rootDer), 64, "\n")."-----END CERTIFICATE-----\n");
        self::assertNotFalse($root);
        $rootSerial = strtolower((string) openssl_x509_parse($root)['serialNumberHex']);
        self::assertSame('revoked', $method->invoke(
            new KeyBoundOfflineDeviceAttestationVerifier(),
            [$leafDer, $rootDer],
            ['revocation_max_age_seconds' => 3600, 'revoked_serials' => [$rootSerial]],
        ), 'Operator-managed revocation entries must also apply to every chain certificate.');
    }

    public function test_hardware_promotion_is_disabled_by_default_and_apple_identity_requires_app_id_prefix(): void
    {
        self::assertFalse((bool) config('exapay_offline.attestation.allow_verified_hardware'));
        self::assertNull(config('exapay_offline.attestation.apple_app_attest.app_id_prefix'));
        self::assertFalse((bool) config('exapay_offline.redemption_enabled'));
    }

    public function test_apple_environment_app_id_and_credential_bindings_reject_mismatches(): void
    {
        $verifier = new KeyBoundOfflineDeviceAttestationVerifier();
        $aaguid = new \ReflectionMethod($verifier, 'appleAaguidForEnvironment');
        self::assertSame("appattest\0\0\0\0\0\0\0", $aaguid->invoke($verifier, 'production'));
        self::assertSame('appattestdevelop', $aaguid->invoke($verifier, 'development'));
        self::assertNull($aaguid->invoke($verifier, 'sandbox'));

        $rpId = new \ReflectionMethod($verifier, 'appleRpIdHashMatches');
        $validRpHash = hash('sha256', 'TEAM123456.exaearn.com', true);
        self::assertTrue($rpId->invoke($verifier, $validRpHash, 'TEAM123456', 'exaearn.com'));
        self::assertFalse($rpId->invoke($verifier, $validRpHash, 'OTHERTEAM12', 'exaearn.com'));

        $point = "\x04".str_repeat("\x11", 32).str_repeat("\x22", 32);
        $keyId = hash('sha256', $point, true);
        $credentialBinding = new \ReflectionMethod($verifier, 'appleCredentialIdMatches');
        self::assertTrue($credentialBinding->invoke($verifier, $keyId, $keyId, $point));
        self::assertFalse($credentialBinding->invoke($verifier, str_repeat("\x00", 32), $keyId, $point));
        self::assertFalse($credentialBinding->invoke($verifier, $keyId, str_repeat("\x00", 32), $point));
    }

    public function test_apple_revocation_snapshot_must_be_fresh_and_rejects_any_chain_serial(): void
    {
        [, $rootDer, $leafDer] = $this->makeCertificateChain();
        $leaf = openssl_x509_read("-----BEGIN CERTIFICATE-----\n".chunk_split(base64_encode($leafDer), 64, "\n")."-----END CERTIFICATE-----\n");
        self::assertNotFalse($leaf);
        $leafSerial = strtolower((string) openssl_x509_parse($leaf)['serialNumberHex']);

        $verifier = new KeyBoundOfflineDeviceAttestationVerifier();
        $revoked = new \ReflectionMethod($verifier, 'chainContainsConfiguredRevocation');
        self::assertTrue($revoked->invoke($verifier, [$leafDer, $rootDer], [$leafSerial]));
        self::assertFalse($revoked->invoke($verifier, [$leafDer, $rootDer], []));

        $fresh = new \ReflectionMethod($verifier, 'appleRevocationSnapshotFresh');
        self::assertTrue($fresh->invoke($verifier, ['revocation_checked_at' => now()->toIso8601String(), 'revocation_max_age_seconds' => 3600]));
        self::assertFalse($fresh->invoke($verifier, ['revocation_checked_at' => now()->subDays(2)->toIso8601String(), 'revocation_max_age_seconds' => 3600]));
        self::assertFalse($fresh->invoke($verifier, ['revocation_checked_at' => 'not-a-date', 'revocation_max_age_seconds' => 3600]));
    }

    public function test_android_strongbox_policy_uses_signed_security_levels_not_client_labels(): void
    {
        $verifier = new KeyBoundOfflineDeviceAttestationVerifier();
        $method = new \ReflectionMethod($verifier, 'androidSecurityLevelAllows');
        self::assertTrue($method->invoke($verifier, 1, 1, 'TEE'));
        self::assertTrue($method->invoke($verifier, 2, 2, 'TEE'));
        self::assertTrue($method->invoke($verifier, 2, 2, 'STRONGBOX'));
        self::assertFalse($method->invoke($verifier, 1, 1, 'STRONGBOX'));
        self::assertFalse($method->invoke($verifier, 2, 1, 'STRONGBOX'));
        self::assertFalse($method->invoke($verifier, 0, 2, 'TEE'));
        self::assertFalse($method->invoke($verifier, 2, 2, 'UNKNOWN'));
    }

    private function makeCertificateChain(): array
    {
        $caKey = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_RSA, 'private_key_bits' => 2048]);
        self::assertNotFalse($caKey);
        $caCsr = openssl_csr_new(['commonName' => 'ExaEarn Test Root'], $caKey, ['digest_alg' => 'sha256']);
        self::assertNotFalse($caCsr);
        $caCert = openssl_csr_sign($caCsr, null, $caKey, 2, ['digest_alg' => 'sha256']);
        self::assertNotFalse($caCert);
        $leafKey = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_RSA, 'private_key_bits' => 2048]);
        self::assertNotFalse($leafKey);
        $leafCsr = openssl_csr_new(['commonName' => 'ExaEarn Test Leaf'], $leafKey, ['digest_alg' => 'sha256']);
        self::assertNotFalse($leafCsr);
        $leafCert = openssl_csr_sign($leafCsr, $caCert, $caKey, 2, ['digest_alg' => 'sha256']);
        self::assertNotFalse($leafCert);
        openssl_x509_export($caCert, $rootPem);
        openssl_x509_export($leafCert, $leafPem);
        return [$rootPem, $this->pemToDer($rootPem), $this->pemToDer($leafPem)];
    }

    private function pemToDer(string $pem): string
    {
        $body = preg_replace('/-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s+/', '', $pem) ?: '';
        $der = base64_decode($body, true);
        self::assertIsString($der);
        return $der;
    }

    private function derSequence(string ...$items): string
    {
        return $this->der(0x30, implode('', $items));
    }

    private function derSet(string ...$items): string
    {
        return $this->der(0x31, implode('', $items));
    }

    private function derOctet(string $value): string
    {
        return $this->der(0x04, $value);
    }

    private function derInteger(int $value): string
    {
        return $this->der(0x02, chr($value));
    }

    private function der(int $tag, string $value): string
    {
        $length = strlen($value);
        $encodedLength = $length < 128 ? chr($length) : "\x81".chr($length);
        return chr($tag).$encodedLength.$value;
    }
}
