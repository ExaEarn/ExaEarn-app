<?php

declare(strict_types=1);

return [
    // Disabled by default. Production is always denied by the service even if this flag is mis-set.
    'enabled' => (bool) env('EXAPAY_OFFLINE_SIMULATION_ENABLED', false),
    'redemption_enabled' => (bool) env('EXAPAY_OFFLINE_REDEMPTION_ENABLED', false),
    'asset' => 'SIMUSDT',
    'minor_units_per_token' => 100,
    'allowed_environments' => ['testing', 'staging'],
    'protocol_version' => 1,
    'signature_algorithm' => 'RSA-SHA256',
    'issuer_private_key' => env('EXAPAY_OFFLINE_ISSUER_PRIVATE_KEY'),
    'issuer_private_key_passphrase' => env('EXAPAY_OFFLINE_ISSUER_PRIVATE_KEY_PASSPHRASE'),
    'attestation' => [
        // Hardware promotion remains disabled until a reviewed staging trust
        // policy, fresh revocation data and platform test vectors are installed.
        'allow_verified_hardware' => (bool) env('EXAPAY_OFFLINE_ALLOW_VERIFIED_HARDWARE', false),
        'android' => [
            'root_pem_path' => env('EXAPAY_ANDROID_ATTESTATION_ROOT_PEM'),
            'root_pem' => env('EXAPAY_ANDROID_ATTESTATION_ROOT_PEM_TEXT'),
            'revoked_serials' => array_values(array_filter(array_map('strtolower', array_map('trim', explode(',', (string) env('EXAPAY_ANDROID_ATTESTATION_REVOKED_SERIALS', '')))))),
            'minimum_security_level' => env('EXAPAY_ANDROID_MIN_SECURITY_LEVEL', 'TEE'),
            'package_name' => env('EXAPAY_ANDROID_PACKAGE_NAME', 'exaearn.com'),
            'allowed_signing_cert_sha256' => array_values(array_filter(array_map('strtolower', array_map('trim', explode(',', (string) env('EXAPAY_ANDROID_ALLOWED_SIGNING_CERT_SHA256', '')))))),
            'revocation_max_age_seconds' => (int) env('EXAPAY_ANDROID_REVOCATION_MAX_AGE_SECONDS', 86400),
        ],
        'apple_app_attest' => [
            'root_pem_path' => env('EXAPAY_APPLE_APP_ATTEST_ROOT_PEM'),
            'root_pem' => env('EXAPAY_APPLE_APP_ATTEST_ROOT_PEM_TEXT'),
            'team_id' => env('EXAPAY_APPLE_TEAM_ID'),
            'app_id_prefix' => env('EXAPAY_APPLE_APP_ID_PREFIX'),
            'bundle_id' => env('EXAPAY_APPLE_BUNDLE_ID'),
            'environment' => env('EXAPAY_APPLE_APP_ATTEST_ENVIRONMENT', 'production'),
            'revoked_serials' => array_values(array_filter(array_map('strtolower', array_map('trim', explode(',', (string) env('EXAPAY_APPLE_APP_ATTEST_REVOKED_SERIALS', '')))))),
            'revocation_checked_at' => env('EXAPAY_APPLE_APP_ATTEST_REVOCATION_CHECKED_AT'),
            'revocation_max_age_seconds' => (int) env('EXAPAY_APPLE_APP_ATTEST_REVOCATION_MAX_AGE_SECONDS', 86400),
        ],
    ],
    'proof_max_age_seconds' => 300,
    'defaults' => [
        'enabled' => false,
        'max_amount_minor' => 10000,
        'max_outstanding_per_user_minor' => 50000,
        'max_devices_per_user' => 3,
        'instrument_lifetime_seconds' => 86400,
    ],
];
