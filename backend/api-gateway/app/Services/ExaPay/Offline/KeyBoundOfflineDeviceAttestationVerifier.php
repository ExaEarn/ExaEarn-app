<?php

declare(strict_types=1);

namespace App\Services\ExaPay\Offline;

use SpomkyLabs\Pki\ASN1\Type\Constructed\Sequence;
use SpomkyLabs\Pki\ASN1\Type\Primitive\OctetString;
use SpomkyLabs\Pki\ASN1\Type\Tagged\ExplicitTagging;
use SpomkyLabs\Pki\CryptoEncoding\PEM;
use SpomkyLabs\Pki\X509\Certificate\Certificate;
use SpomkyLabs\Pki\X509\Certificate\Extension\UnknownExtension;
use SpomkyLabs\Pki\X509\CertificationPath\CertificationPath;
use SpomkyLabs\Pki\X509\CertificationPath\PathValidation\PathValidationConfig;

/**
 * Verifies device-key possession and evidence shape. It intentionally cannot
 * promote a device to VERIFIED_HARDWARE until platform roots/revocation data
 * and attestation formats are configured and validated.
 */
final class KeyBoundOfflineDeviceAttestationVerifier implements OfflineDeviceAttestationVerifier
{
    public function verify(string $deviceUuid, string $publicKey, string $publicKeyFingerprint, string $format, string $challenge, array $attestation): array
    {
        $key = openssl_pkey_get_public($publicKey);
        $normalizedPublicKey = preg_replace('/\s+/', '', $publicKey) ?: $publicKey;
        if ($key === false || !hash_equals(hash('sha256', $normalizedPublicKey), $publicKeyFingerprint)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'enrolled_key_invalid'];
        }

        $details = openssl_pkey_get_details($key);
        $ec = is_array($details) ? ($details['ec'] ?? null) : null;
        if (!is_array($ec)) {
            return ['status' => 'UNSUPPORTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'hardware_attestation_requires_p256_device_key'];
        }
        if (($ec['curve_name'] ?? null) !== 'prime256v1'
            || !is_string($ec['x'] ?? null) || !is_string($ec['y'] ?? null)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'unsupported_enrollment_key'];
        }

        $publicKeyHex = '04'.str_pad(bin2hex($ec['x']), 64, '0', STR_PAD_LEFT).str_pad(bin2hex($ec['y']), 64, '0', STR_PAD_LEFT);
        $expectedBinding = 'EXAEARN_EXAPAY_DEVICE_KEY_V1|'.$challenge.'|'.$publicKeyHex;
        $bindingMessage = $attestation['key_binding_message'] ?? null;
        $bindingSignature = $attestation['key_binding_signature'] ?? null;
        $decodedSignature = is_string($bindingSignature) ? base64_decode($bindingSignature, true) : false;
        if (!is_string($bindingMessage) || !hash_equals($expectedBinding, $bindingMessage)
            || !is_string($decodedSignature) || openssl_verify($expectedBinding, $decodedSignature, $key, OPENSSL_ALGO_SHA256) !== 1) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'device_key_challenge_binding_invalid'];
        }

        $platformEvidenceValid = match ($format) {
            'android_keystore', 'strongbox' => is_array($attestation['attestation_chain_base64'] ?? null)
                && count($attestation['attestation_chain_base64']) >= 2
                && count($attestation['attestation_chain_base64']) <= 8
                && $this->validBase64CertificateChain($attestation['attestation_chain_base64']),
            'ios_app_attest' => is_string($attestation['key_id'] ?? null)
                && strlen((string) $attestation['key_id']) <= 256
                && is_string($attestation['attestation_object_base64'] ?? null)
                && strlen((string) $attestation['attestation_object_base64']) <= 12288
                && base64_decode((string) $attestation['attestation_object_base64'], true) !== false
                && is_string($attestation['app_attest_binding_message'] ?? null)
                && is_string($attestation['app_attest_binding_signature'] ?? null)
                && is_string($attestation['app_attest_assertion_object_base64'] ?? null),
            default => false,
        };

        if (!$platformEvidenceValid) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'platform_attestation_evidence_malformed'];
        }

        if (!$this->attestationConfig('exapay_offline.attestation.allow_verified_hardware', false)) {
            return ['status' => 'NOT_VERIFIED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'hardware_trust_promotion_disabled'];
        }

        return match ($format) {
            'android_keystore', 'strongbox' => $this->verifyAndroid($publicKey, $challenge, $attestation),
            'ios_app_attest' => $this->verifyAppleAppAttest($publicKey, $challenge, $attestation),
            default => ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'unsupported_platform_attestation'],
        };
    }

    private function verifyAndroid(string $enrollmentPublicKey, string $challenge, array $attestation): array
    {
        $config = $this->attestationConfig('exapay_offline.attestation.android', []);
        $rootPem = $this->configuredPem($config['root_pem'] ?? null, $config['root_pem_path'] ?? null);
        if (!is_string($rootPem) || $rootPem === '') {
            return ['status' => 'NOT_VERIFIED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'android_attestation_trust_root_not_configured'];
        }

        $chain = $attestation['attestation_chain_base64'];
        $chainDer = array_map(static fn (string $item): string => (string) base64_decode($item, true), $chain);
        if (in_array('', $chainDer, true)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'android_attestation_leaf_invalid'];
        }
        $leafDer = $chainDer[0];
        $leaf = $this->readCertificate($leafDer);
        if ($leaf === null) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'android_attestation_leaf_invalid'];
        }
        if (!$this->validateCertificatePath($chainDer, $rootPem)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'android_attestation_chain_untrusted'];
        }
        $revocation = $this->androidRevocationStatus($chainDer, $config);
        if ($revocation === 'unavailable') {
            return ['status' => 'NOT_VERIFIED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'android_attestation_revocation_unavailable'];
        }
        if ($revocation === 'revoked') {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'android_attestation_certificate_revoked'];
        }

        $challengeBytes = $this->decodeBase64UrlChallenge($challenge);
        if ($challengeBytes === null || strlen($challengeBytes) !== 32 || $leafDer === false) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'android_attestation_challenge_mismatch'];
        }

        $certificateKey = openssl_pkey_get_public($leaf);
        $enrollmentKey = openssl_pkey_get_public($enrollmentPublicKey);
        if ($certificateKey === false || $enrollmentKey === false
            || !hash_equals(hash('sha256', $this->publicKeyDer($certificateKey)), hash('sha256', $this->publicKeyDer($enrollmentKey)))) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'android_attestation_key_binding_mismatch'];
        }

        try {
            $extension = null;
            // Google requires the first occurrence when walking from the
            // trust end toward the leaf; extensions further down can be injected.
            foreach (array_reverse($chainDer) as $candidateDer) {
                $certificate = Certificate::fromPEM(PEM::fromString(
                    "-----BEGIN CERTIFICATE-----\n".chunk_split(base64_encode($candidateDer), 64, "\n")."-----END CERTIFICATE-----\n"
                ));
                $extensions = $certificate->tbsCertificate()->extensions();
                if ($extensions->has('1.3.6.1.4.1.11129.2.1.17')) {
                    $extension = $extensions->get('1.3.6.1.4.1.11129.2.1.17');
                    break;
                }
            }
            if (!$extension instanceof UnknownExtension) {
                return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                    'reason_code' => 'android_attestation_extension_missing'];
            }
            $root = Sequence::fromDER($extension->extensionValue());

            $challengeField = $root->has(4) ? $root->at(4)->asElement() : null;
            if (!$challengeField instanceof OctetString
                || !hash_equals($challengeBytes, $challengeField->string())) {
                return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                    'reason_code' => 'android_attestation_challenge_mismatch'];
            }

            $attestationSecurityLevel = $root->has(1)
                ? $root->at(1)->asElement()->asInteger()->intNumber() : null;
            $keymasterSecurityLevel = $root->has(3)
                ? $root->at(3)->asElement()->asInteger()->intNumber() : null;
            $minimumSecurityLevel = strtoupper(trim((string) ($config['minimum_security_level'] ?? 'TEE')));
            if (!$this->androidSecurityLevelAllows($attestationSecurityLevel, $keymasterSecurityLevel, $minimumSecurityLevel)) {
                return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                    'reason_code' => 'android_attestation_software_security_level'];
            }

            if (!$root->has(6) || !$root->has(7)) {
                return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                    'reason_code' => 'android_attestation_authorization_lists_missing'];
            }
            $software = $root->at(6)->asElement();
            $tee = $root->at(7)->asElement();
            if (!$software instanceof Sequence || !$tee instanceof Sequence) {
                return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                    'reason_code' => 'android_attestation_authorization_list_malformed'];
            }

            $allApplications = $this->androidAuthorizationTagValues($software, 600)
                + $this->androidAuthorizationTagValues($tee, 600);
            if ($allApplications !== []) {
                return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                    'reason_code' => 'android_attestation_all_apps_key'];
            }
            $origins = $this->androidAuthorizationTagValues($software, 702)
                + $this->androidAuthorizationTagValues($tee, 702);
            $purposes = $this->androidAuthorizationTagValues($software, 1)
                + $this->androidAuthorizationTagValues($tee, 1);
            if (!in_array(0, $origins, true) || !in_array(2, $purposes, true)) {
                return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                    'reason_code' => 'android_attestation_origin_or_purpose_invalid'];
            }

            $configuredPackage = trim((string) ($config['package_name'] ?? 'exaearn.com'));
            $allowedDigests = array_map(
                static fn ($digest): string => strtolower(preg_replace('/[^a-f0-9]/i', '', (string) $digest) ?: ''),
                (array) ($config['allowed_signing_cert_sha256'] ?? []),
            );
            $allowedDigests = array_values(array_filter($allowedDigests, static fn (string $digest): bool => preg_match('/^[a-f0-9]{64}$/', $digest) === 1));
            $applicationIdOctet = $this->androidAuthorizationTagOctetString($software, 709)
                ?? $this->androidAuthorizationTagOctetString($tee, 709);
            if ($configuredPackage === '' || $allowedDigests === [] || $applicationIdOctet === null
                || !$this->androidApplicationIdentityMatches($applicationIdOctet, $configuredPackage, $allowedDigests)) {
                return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                    'reason_code' => 'android_application_identity_mismatch'];
            }
        } catch (\Throwable) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'android_attestation_extension_malformed'];
        }

        $digest = hash('sha256', $challengeBytes.$leafDer);
        return ['status' => 'VERIFIED', 'trust_class' => 'VERIFIED_HARDWARE',
            'reason_code' => 'android_attestation_chain_verified', 'attestation_digest' => $digest,
            'security_level' => $attestationSecurityLevel === 2 && $keymasterSecurityLevel === 2 ? 'STRONGBOX' : 'TEE'];
    }

    private function verifyAppleAppAttest(string $enrollmentPublicKey, string $challenge, array $attestation): array
    {
        $config = $this->attestationConfig('exapay_offline.attestation.apple_app_attest', []);
        $rootPem = $this->configuredPem($config['root_pem'] ?? null, $config['root_pem_path'] ?? null);
        $teamId = trim((string) ($config['team_id'] ?? ''));
        $appIdPrefix = trim((string) ($config['app_id_prefix'] ?? ''));
        $bundleId = trim((string) ($config['bundle_id'] ?? ''));
        if (!is_string($rootPem) || $rootPem === '' || $teamId === '' || $appIdPrefix === '' || $bundleId === '') {
            return ['status' => 'NOT_VERIFIED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_root_app_identity_or_revocation_not_configured'];
        }
        $environment = strtolower(trim((string) ($config['environment'] ?? '')));
        $expectedAaguid = $this->appleAaguidForEnvironment($environment);
        if ($expectedAaguid === null) {
            return ['status' => 'NOT_VERIFIED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_environment_invalid'];
        }
        if (!$this->appleRevocationSnapshotFresh($config)) {
            return ['status' => 'NOT_VERIFIED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_revocation_unavailable'];
        }
        $nativeBundleId = is_string($attestation['application_bundle_id'] ?? null)
            ? trim((string) $attestation['application_bundle_id']) : '';
        if ($nativeBundleId === '' || !hash_equals($bundleId, $nativeBundleId)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_application_identity_mismatch'];
        }

        $attestationObject = base64_decode((string) ($attestation['attestation_object_base64'] ?? ''), true);
        $challengeBytes = $this->decodeBase64UrlChallenge($challenge);
        if ($attestationObject === false || $challengeBytes === null) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'apple_app_attest_evidence_invalid'];
        }

        $decoded = $this->decodeCborFirstObject($attestationObject);
        if (!is_array($decoded) || ($decoded['fmt'] ?? null) !== 'apple-appattest') {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'apple_app_attest_format_invalid'];
        }

        $x5c = $decoded['attStmt']['x5c'] ?? null;
        if (!is_array($x5c) || count($x5c) < 1 || count($x5c) > 8) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'apple_app_attest_chain_malformed'];
        }

        if (!$this->validateCertificatePath($x5c, $rootPem)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'apple_app_attest_chain_untrusted'];
        }
        $leafDer = $x5c[0];
        $leaf = $this->readCertificate($leafDer);
        if ($leaf === null) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'apple_app_attest_leaf_invalid'];
        }
        if ($this->chainContainsConfiguredRevocation($x5c, (array) ($config['revoked_serials'] ?? []))) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'apple_app_attest_certificate_revoked'];
        }

        $authData = $decoded['authData'] ?? null;
        if (!is_string($authData) || strlen($authData) < 55) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'apple_app_attest_auth_data_invalid'];
        }
        $rpHash = substr($authData, 0, 32);
        $expectedRpHash = hash('sha256', $appIdPrefix.'.'.$bundleId, true);
        if (!$this->appleRpIdHashMatches($rpHash, $appIdPrefix, $bundleId)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_application_identity_mismatch'];
        }
        if (!hash_equals($expectedAaguid, substr($authData, 37, 16))) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_aaguid_environment_mismatch'];
        }
        if ((unpack('N', substr($authData, 33, 4))[1] ?? -1) !== 0) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_initial_counter_invalid'];
        }
        $credentialIdLength = unpack('n', substr($authData, 53, 2))[1] ?? 0;
        if ($credentialIdLength < 1 || $credentialIdLength > 1024 || strlen($authData) < 55 + $credentialIdLength) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_credential_id_malformed'];
        }
        $credentialId = substr($authData, 55, $credentialIdLength);
        $keyId = is_string($attestation['key_id'] ?? null) ? trim($attestation['key_id']) : '';
        $keyIdBytes = base64_decode($keyId, true);
        if (!is_string($keyIdBytes) || !hash_equals($credentialId, $keyIdBytes)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_credential_id_mismatch'];
        }
        $clientDataHash = hash('sha256', $challengeBytes, true);
        $expectedNonce = hash('sha256', $authData.$clientDataHash, true);

        try {
            $leafCertificate = Certificate::fromPEM(PEM::fromString(
                '-----BEGIN CERTIFICATE-----'."\n".chunk_split(base64_encode($leafDer), 64, "\n").'-----END CERTIFICATE-----'
            ));
            $leafExtensions = $leafCertificate->tbsCertificate()->extensions();
            if (!$leafExtensions->has('1.2.840.113635.100.8.2')) {
                return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                    'reason_code' => 'apple_app_attest_nonce_extension_missing'];
            }
            /** @var UnknownExtension $nonceExtension */
            $nonceExtension = $leafExtensions->get('1.2.840.113635.100.8.2');
            $nonceSequence = Sequence::fromDER($nonceExtension->extensionValue());
            $nonceElement = count($nonceSequence) === 1 ? $nonceSequence->at(0)->asElement() : null;
            if (!$nonceElement instanceof OctetString) {
                return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                    'reason_code' => 'apple_app_attest_nonce_extension_malformed'];
            }
            if (!hash_equals($expectedNonce, $nonceElement->string())) {
                return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                    'reason_code' => 'apple_app_attest_nonce_mismatch'];
            }
        } catch (\Throwable) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_nonce_extension_malformed'];
        }

        $bindingMessage = is_string($attestation['app_attest_binding_message'] ?? null)
            ? $attestation['app_attest_binding_message'] : null;
        $bindingSignature = is_string($attestation['app_attest_binding_signature'] ?? null)
            ? base64_decode($attestation['app_attest_binding_signature'], true) : false;
        $assertionObject = is_string($attestation['app_attest_assertion_object_base64'] ?? null)
            ? base64_decode($attestation['app_attest_assertion_object_base64'], true) : false;
        $keyId = is_string($attestation['key_id'] ?? null) ? $attestation['key_id'] : null;
        if ($bindingMessage === null || $bindingSignature === false || $assertionObject === false
            || $keyId === null) {
            return ['status' => 'NOT_VERIFIED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_binding_evidence_missing'];
        }

        $leafKey = openssl_pkey_get_public($leaf);
        $coseEndOffset = null;
        $attestedKey = $this->decodeCoseP256PublicKey($authData, $coseEndOffset);
        if ($coseEndOffset === null || !$this->appleAuthenticatorExtensionsValid($authData, $coseEndOffset)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_extensions_invalid'];
        }
        if ($leafKey === false || $attestedKey === null
            || !is_string($keyIdBytes)
            || !$this->appleCredentialIdMatches($credentialId, $keyIdBytes, $attestedKey)
            || !hash_equals(hash('sha256', $this->publicKeySec1($leafKey)), hash('sha256', $attestedKey))) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'apple_app_attest_attested_key_mismatch'];
        }

        $details = openssl_pkey_get_details($leafKey);
        $pem = is_array($details) ? (string) ($details['key'] ?? '') : '';
        if ($pem === '') {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_attested_key_malformed'];
        }

        $assertion = $this->decodeCborFirstObject($assertionObject);
        $assertionAuthData = $assertion['authenticatorData'] ?? null;
        $assertionSignature = $assertion['signature'] ?? null;
        if (!is_array($assertion) || !is_string($assertionAuthData) || !is_string($assertionSignature)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_assertion_malformed'];
        }
        if (strlen($assertionAuthData) < 37) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_assertion_auth_data_malformed'];
        }
        $assertionRpHash = substr($assertionAuthData, 0, 32);
        if (!hash_equals($expectedRpHash, $assertionRpHash)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_assertion_application_identity_mismatch'];
        }
        if (!$this->appleAuthenticatorExtensionsValid($assertionAuthData, 37)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_assertion_extensions_invalid'];
        }
        $counter = unpack('N', substr($assertionAuthData, 33, 4))[1] ?? 0;
        if ($counter < 1) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_assertion_counter_invalid'];
        }

        $enrollmentDetails = openssl_pkey_get_details(openssl_pkey_get_public($enrollmentPublicKey));
        $enrollmentEc = is_array($enrollmentDetails) ? ($enrollmentDetails['ec'] ?? null) : null;
        $enrollmentSec1 = is_array($enrollmentEc)
            ? "\x04".str_pad((string) $enrollmentEc['x'], 32, "\0", STR_PAD_LEFT).str_pad((string) $enrollmentEc['y'], 32, "\0", STR_PAD_LEFT)
            : '';
        $expectedBinding = 'EXAEARN_APP_ATTEST_ENROLLMENT_V1|'.$challenge.'|'.strtolower(bin2hex($enrollmentSec1)).'|'.$keyId;
        if (!hash_equals($expectedBinding, $bindingMessage)) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_enrollment_binding_mismatch'];
        }

        $assertionPayload = $assertionAuthData.hash('sha256', $bindingMessage, true);
        $enrollmentKeyResource = openssl_pkey_get_public($enrollmentPublicKey);
        if (openssl_verify($assertionPayload, $assertionSignature, $pem, OPENSSL_ALGO_SHA256) !== 1
            || $enrollmentKeyResource === false
            || openssl_verify($bindingMessage, $bindingSignature, $enrollmentKeyResource, OPENSSL_ALGO_SHA256) !== 1) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY',
                'reason_code' => 'apple_app_attest_binding_signature_invalid'];
        }

        $digest = hash('sha256',
            $teamId.'|'.$bundleId.'|'.$challengeBytes.'|'.$keyId.'|'.str_pad(dechex((int) $counter), 16, '0', STR_PAD_LEFT),
        );
        return ['status' => 'VERIFIED', 'trust_class' => 'VERIFIED_HARDWARE',
            'reason_code' => 'apple_app_attest_verified',
            'attestation_digest' => $digest,
            'app_attest_key_id' => $keyId,
            'app_attest_counter' => (int) $counter];

        /*
         * Unreachable legacy code retained only as a marker; verification above
         * now requires configured roots, application identity and binding evidence.
         */
        /*
        if (!hash_equals($expectedNonce, $nonceExtensionOctet->string())) {
            return ['status' => 'REJECTED', 'trust_class' => 'SOFTWARE_ONLY', 'reason_code' => 'apple_app_attest_nonce_mismatch'];
        }
        */
    }

    private function validBase64CertificateChain(array $chain): bool
    {
        foreach ($chain as $certificate) {
            if (!is_string($certificate) || strlen($certificate) > 12288) return false;
            $der = base64_decode($certificate, true);
            if (!is_string($der) || $this->readCertificate($der) === null) return false;
        }
        return true;
    }

    private function readCertificate(string $der): mixed
    {
        $pem = "-----BEGIN CERTIFICATE-----\n".chunk_split(base64_encode($der), 64, "\n")."-----END CERTIFICATE-----\n";
        try {
            $certificate = @openssl_x509_read($pem);
            return $certificate === false ? null : $certificate;
        } catch (\Throwable) {
            return null;
        }
    }

    /** Validate peer certificates only against configured PEM trust anchors. */
    private function validateCertificatePath(array $leafToRootDer, string $trustedRootsPem, ?\DateTimeImmutable $validationTime = null): bool
    {
        try {
            $peer = [];
            foreach ($leafToRootDer as $der) {
                if (!is_string($der) || $der === '') return false;
                $peer[] = Certificate::fromPEM(PEM::fromString(
                    "-----BEGIN CERTIFICATE-----\n".chunk_split(base64_encode($der), 64, "\n")."-----END CERTIFICATE-----\n"
                ));
            }
            preg_match_all('/-----BEGIN CERTIFICATE-----.*?-----END CERTIFICATE-----/s', $trustedRootsPem, $matches);
            if ($peer === [] || empty($matches[0])) return false;

            foreach ($matches[0] as $trustedPem) {
                try {
                    $anchor = Certificate::fromPEM(PEM::fromString($trustedPem."\n"));
                    $anchorFingerprint = $this->certificateFingerprint($anchor);
                    $pathPeer = array_values(array_filter($peer, fn (Certificate $certificate): bool =>
                        !hash_equals($anchorFingerprint, $this->certificateFingerprint($certificate))));
                    if ($pathPeer === []) continue;
                    // Google/Apple send leaf first. The path library expects the
                    // issuing chain from the top intermediate down to the leaf.
                    $pathCertificates = array_reverse($pathPeer);
                    $path = CertificationPath::create(...$pathCertificates);
                    $pathConfig = PathValidationConfig::create($validationTime ?? new \DateTimeImmutable('now', new \DateTimeZone('UTC')), 8)
                        ->withTrustAnchor($anchor)
                        ->withAllowedSignatureAlgorithms(...PathValidationConfig::HARDENED_ALLOWED_SIGNATURE_ALGORITHMS)
                        ->withMinimumRSAKeySize(2048);
                    $path->validate($pathConfig);
                    return true;
                } catch (\Throwable) {
                    continue;
                }
            }
        } catch (\Throwable) {
            return false;
        }
        return false;
    }

    private function certificateFingerprint(Certificate $certificate): string
    {
        return hash('sha256', $certificate->toDER());
    }

    private function androidAuthorizationTagOctetString(Sequence $authorizationList, int $tag): ?string
    {
        foreach ($authorizationList->elements() as $item) {
            $element = $item->asElement();
            if (!$element instanceof ExplicitTagging || $element->tag() !== $tag) continue;
            try {
                $value = $element->explicit()->asElement();
                if ($value instanceof OctetString) return $value->string();
            } catch (\Throwable) {
                return null;
            }
        }
        return null;
    }

    private function androidSecurityLevelAllows(?int $attestationLevel, ?int $keymasterLevel, string $minimum): bool
    {
        if (!in_array($attestationLevel, [1, 2], true) || !in_array($keymasterLevel, [1, 2], true)) return false;
        return match ($minimum) {
            'TEE' => true,
            'STRONGBOX' => $attestationLevel === 2 && $keymasterLevel === 2,
            default => false,
        };
    }

    /** Parse signed Android AttestationApplicationId DER, never caller claims. */
    private function androidApplicationIdentityMatches(string $der, string $packageName, array $allowedDigestHex): bool
    {
        try {
            $applicationId = Sequence::fromDER($der);
            if (count($applicationId) !== 2) return false;
            $packageInfos = $applicationId->at(0)->asSet();
            $signatureDigests = $applicationId->at(1)->asSet();
            $packageMatches = false;
            foreach ($packageInfos->elements() as $infoElement) {
                $info = $infoElement->asSequence();
                if (count($info) !== 2) continue;
                $name = $info->at(0)->asElement();
                if ($name instanceof OctetString && hash_equals($packageName, $name->string())) $packageMatches = true;
            }
            if (!$packageMatches) return false;

            foreach ($signatureDigests->elements() as $digestElement) {
                $digest = $digestElement->asElement();
                if (!$digest instanceof OctetString || strlen($digest->string()) !== 32) continue;
                if (in_array(strtolower(bin2hex($digest->string())), $allowedDigestHex, true)) return true;
            }
        } catch (\Throwable) {
            return false;
        }
        return false;
    }

    private function androidRevocationStatus(array $chainDer, array $config): string
    {
        try {
            $cached = \Illuminate\Support\Facades\Cache::get('exapay.android.attestation.revocation.v1');
            if (!is_array($cached) || !is_array($cached['entries'] ?? null)
                || !is_int($cached['fetched_at'] ?? null) || !is_int($cached['expires_at'] ?? null)
                || $cached['expires_at'] <= time()) {
                $response = \Illuminate\Support\Facades\Http::acceptJson()->connectTimeout(2)->timeout(5)
                    ->get('https://android.googleapis.com/attestation/status');
                if (!$response->successful()) return 'unavailable';
                $body = $response->json();
                if (!is_array($body) || !is_array($body['entries'] ?? null)) return 'unavailable';
                $control = (string) $response->header('Cache-Control', '');
                if (!preg_match('/(?:^|,)\s*max-age=(\d+)/i', $control, $m)) return 'unavailable';
                $maxAge = min((int) $m[1], (int) ($config['revocation_max_age_seconds'] ?? 86400));
                if ($maxAge < 1) return 'unavailable';
                $cached = ['entries' => $body['entries'], 'fetched_at' => time(), 'expires_at' => time() + $maxAge];
                \Illuminate\Support\Facades\Cache::put('exapay.android.attestation.revocation.v1', $cached, $maxAge);
            }
            if (time() - $cached['fetched_at'] > (int) ($config['revocation_max_age_seconds'] ?? 86400)) return 'unavailable';
            $configuredRevocations = array_map(
                fn ($revokedSerial): string => $this->normalizeHexSerial((string) $revokedSerial),
                (array) ($config['revoked_serials'] ?? []),
            );
            foreach ($chainDer as $der) {
                $certificate = $this->readCertificate($der);
                if ($certificate === null) return 'unavailable';
                $parsed = openssl_x509_parse($certificate);
                if (!is_array($parsed) || !is_string($parsed['serialNumberHex'] ?? null)) return 'unavailable';
                $serial = $this->normalizeHexSerial($parsed['serialNumberHex']);
                if (in_array($serial, $configuredRevocations, true)) return 'revoked';
                $entry = $cached['entries'][$serial] ?? null;
                if ($entry !== null) {
                    if (!is_array($entry) || !is_string($entry['status'] ?? null)) return 'unavailable';
                    $status = strtoupper($entry['status']);
                    if (in_array($status, ['REVOKED', 'SUSPENDED'], true)) return 'revoked';
                    if ($status !== 'GOOD') return 'unavailable';
                }
            }
            return 'clear';
        } catch (\Throwable) {
            return 'unavailable';
        }
    }

    private function appleRevocationSnapshotFresh(array $config): bool
    {
        $checkedAt = $config['revocation_checked_at'] ?? null;
        if (!is_string($checkedAt) || $checkedAt === '') return false;
        try {
            $age = time() - (new \DateTimeImmutable($checkedAt))->getTimestamp();
            return $age >= 0 && $age <= max(60, (int) ($config['revocation_max_age_seconds'] ?? 86400));
        } catch (\Throwable) {
            return false;
        }
    }

    private function appleAaguidForEnvironment(string $environment): ?string
    {
        return match ($environment) {
            'production' => "appattest\0\0\0\0\0\0\0",
            'development' => 'appattestdevelop',
            default => null,
        };
    }

    private function appleRpIdHashMatches(string $observedHash, string $appIdPrefix, string $bundleId): bool
    {
        if ($appIdPrefix === '' || $bundleId === '' || strlen($observedHash) !== 32) return false;
        return hash_equals(hash('sha256', $appIdPrefix.'.'.$bundleId, true), $observedHash);
    }

    private function appleCredentialIdMatches(string $credentialId, string $keyIdBytes, string $uncompressedPublicKey): bool
    {
        if (strlen($credentialId) !== 32 || strlen($keyIdBytes) !== 32 || strlen($uncompressedPublicKey) !== 65
            || $uncompressedPublicKey[0] !== "\x04") return false;
        $publicKeyHash = hash('sha256', $uncompressedPublicKey, true);
        return hash_equals($credentialId, $keyIdBytes) && hash_equals($publicKeyHash, $keyIdBytes);
    }

    private function chainContainsConfiguredRevocation(array $chainDer, array $revokedSerials): bool
    {
        $revoked = array_map(fn ($serial): string => $this->normalizeHexSerial((string) $serial), $revokedSerials);
        foreach ($chainDer as $der) {
            $certificate = $this->readCertificate((string) $der);
            if ($certificate === null) return true;
            $parsed = openssl_x509_parse($certificate);
            if (!is_array($parsed) || !is_string($parsed['serialNumberHex'] ?? null)) return true;
            if (in_array($this->normalizeHexSerial($parsed['serialNumberHex']), $revoked, true)) return true;
        }
        return false;
    }

    private function normalizeHexSerial(string $serial): string
    {
        return ltrim(strtolower(preg_replace('/[^0-9a-f]/i', '', $serial) ?: ''), '0') ?: '0';
    }

    private function encodeBase64Url(string $value): string
    {
        return rtrim(strtr(base64_encode($value), '+/', '-_'), '=');
    }

    private function attestationConfig(string $key, mixed $default): mixed
    {
        if (function_exists('app')) {
            try {
                $repository = app('config');
                if (is_object($repository) && method_exists($repository, 'get')) {
                    return $repository->get($key, $default);
                }
            } catch (\Throwable) {
                // Unit/test contexts without a Laravel container stay fail closed.
            }
        }
        return $default;
    }

    private function configuredPem(mixed $inline, mixed $path): ?string
    {
        if (is_string($inline) && $inline !== '') return str_replace('\\n', "\n", $inline);
        if (is_string($path) && $path !== '' && is_file($path)) {
            $pem = file_get_contents($path);
            return is_string($pem) ? $pem : null;
        }
        return null;
    }

    private function decodeBase64UrlChallenge(string $challenge): ?string
    {
        $normalized = strtr($challenge, '-_', '+/');
        $padding = strlen($normalized) % 4;
        if ($padding !== 0) $normalized .= str_repeat('=', 4 - $padding);
        $decoded = base64_decode($normalized, true);
        return is_string($decoded) ? $decoded : null;
    }

    /**
     * Extract integer AuthorizationList values for Android attestation tags.
     * Purpose/origin values are set or integers; allApplications is presence-only.
     */
    private function androidAuthorizationTagValues(Sequence $authorizationList, int $tag): array
    {
        $values = [];
        foreach ($authorizationList->elements() as $item) {
            $element = $item->asElement();
            if (!$element instanceof ExplicitTagging || $element->tag() !== $tag) {
                continue;
            }
            try {
                $explicit = $element->explicit()->asElement();
                if ($explicit instanceof \SpomkyLabs\Pki\ASN1\Type\Constructed\Set) {
                    foreach ($explicit->elements() as $purpose) {
                        $values[] = $purpose->asElement()->asInteger()->intNumber();
                    }
                } elseif (method_exists($explicit, 'asInteger')) {
                    $values[] = $explicit->asInteger()->intNumber();
                }
            } catch (\Throwable) {
                continue;
            }
        }
        return $values;
    }

    private function publicKeyDer(\OpenSSLAsymmetricKey $key): string
    {
        $details = openssl_pkey_get_details($key);
        return is_array($details) ? (string) ($details['key'] ?? '') : '';
    }

    private function publicKeySec1(\OpenSSLAsymmetricKey $key): string
    {
        $details = openssl_pkey_get_details($key);
        $ec = is_array($details) ? ($details['ec'] ?? null) : null;
        if (!is_array($ec) || !is_string($ec['x'] ?? null) || !is_string($ec['y'] ?? null)) return '';
        return "\x04".str_pad($ec['x'], 32, "\0", STR_PAD_LEFT).str_pad($ec['y'], 32, "\0", STR_PAD_LEFT);
    }

    private function decodeCborFirstObject(string $bytes): ?array
    {
        if ($bytes === '' || strlen($bytes) > 65536) return null;
        $offset = 0;
        $value = $this->decodeCborValue($bytes, $offset);
        return is_array($value) && $offset === strlen($bytes) ? $value : null;
    }

    private function decodeCborValue(string $bytes, int &$offset): mixed
    {
        if ($offset >= strlen($bytes)) return null;
        $initial = ord($bytes[$offset++]);
        $major = $initial >> 5;
        $additional = $initial & 31;
        $length = $this->decodeCborLength($bytes, $offset, $additional);
        if ($length === null) return null;
        if ($major === 2) {
            if ($length > strlen($bytes) - $offset) return null;
            $value = substr($bytes, $offset, $length);
            $offset += $length;
            return $value;
        }
        if ($major === 3) {
            if ($length > strlen($bytes) - $offset) return null;
            $value = substr($bytes, $offset, $length);
            $offset += $length;
            return $value;
        }
        if ($major === 0) return $length;
        if ($major === 1) return -1 - $length;
        if ($major === 5) {
            $map = [];
            for ($index = 0; $index < $length; $index++) {
                $key = $this->decodeCborValue($bytes, $offset);
                $value = $this->decodeCborValue($bytes, $offset);
                if (!is_string($key) && !is_int($key)) return null;
                if (array_key_exists($key, $map)) return null;
                $map[$key] = $value;
            }
            return $map;
        }
        if ($major === 4) {
            $array = [];
            for ($index = 0; $index < $length; $index++) $array[] = $this->decodeCborValue($bytes, $offset);
            return $array;
        }
        return null;
    }

    private function decodeCborLength(string $bytes, int &$offset, int $additional): ?int
    {
        if ($additional < 24) return $additional;
        $sizes = [24 => 1, 25 => 2, 26 => 4, 27 => 8];
        if (!isset($sizes[$additional])) return null;
        $size = $sizes[$additional];
        if ($offset + $size > strlen($bytes)) return null;
        $raw = substr($bytes, $offset, $size);
        $offset += $size;
        $value = 0;
        for ($index = 0; $index < $size; $index++) $value = ($value << 8) | ord($raw[$index]);
        return $value;
    }

    private function decodeCoseP256PublicKey(string $authData, ?int &$endOffset = null): ?string
    {
        if (strlen($authData) < 55) return null;
        $credentialIdLength = unpack('n', substr($authData, 53, 2))[1] ?? 0;
        $credentialStart = 55;
        $coseStart = $credentialStart + $credentialIdLength;
        if ($coseStart >= strlen($authData)) return null;
        $offset = $coseStart;
        $cose = $this->decodeCborValue(substr($authData, $coseStart), $offset);
        if (!is_array($cose)) return null;
        $endOffset = $coseStart + $offset;
        $x = $cose[ -2] ?? $cose['-2'] ?? null;
        $y = $cose[ -3] ?? $cose['-3'] ?? null;
        if (!is_string($x) || !is_string($y) || strlen($x) !== 32 || strlen($y) !== 32) return null;
        return "\x04".$x.$y;
    }

    private function appleAuthenticatorExtensionsValid(string $authData, int $offset): bool
    {
        if (strlen($authData) < 37 || $offset < 37 || $offset >= strlen($authData)) return false;
        $flags = ord($authData[32]);
        if (($flags & 0x80) === 0) return false;
        $extensions = $this->decodeCborValue($authData, $offset);
        if (!is_array($extensions) || $offset !== strlen($authData)) return false;
        $category = $extensions['apple_validation_category_01'] ?? null;
        $bundleVersion = $extensions['apple_bundle_version_01'] ?? null;
        return is_int($category) && in_array($category, [1, 2, 3, 4, 5, 6, 10], true)
            && is_string($bundleVersion) && $bundleVersion !== '' && strlen($bundleVersion) <= 128;
    }
}
