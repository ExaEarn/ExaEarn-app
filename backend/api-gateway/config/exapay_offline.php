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
    'disaster_recovery' => [
        'rpo_target_seconds' => (int) env('EXAPAY_DR_RPO_TARGET_SECONDS', 0),
        'rto_target_seconds' => (int) env('EXAPAY_DR_RTO_TARGET_SECONDS', 0),
    ],
    'real_money_pilot' => [
        'activated' => (bool) env('EXAPAY_REAL_MONEY_PILOT_ACTIVATED', false),
        'validated_secure_monetary_hardware' => (bool) env('EXAPAY_REAL_MONEY_VALIDATED_HARDWARE', false),
        'approved_cryptographic_protocol_assessment' => (bool) env('EXAPAY_REAL_MONEY_CRYPTO_ASSESSMENT', false),
        'verified_anti_cloning_and_rollback' => (bool) env('EXAPAY_REAL_MONEY_ANTI_CLONING_ROLLBACK', false),
        'audited_ledger_and_redemption_controls' => (bool) env('EXAPAY_REAL_MONEY_AUDITED_CONTROLS', false),
        'approved_backing_and_issuing_arrangements' => (bool) env('EXAPAY_REAL_MONEY_BACKING_APPROVED', false),
        'applicable_regulatory_authorization' => (bool) env('EXAPAY_REAL_MONEY_REGULATORY_AUTHORIZATION', false),
        'documented_fraud_liability_and_consumer_protection' => (bool) env('EXAPAY_REAL_MONEY_CONSUMER_PROTECTION_APPROVED', false),
        'tested_operational_resilience' => (bool) env('EXAPAY_REAL_MONEY_DR_TESTED', false),
        'approved_bounded_real_money_pilot' => (bool) env('EXAPAY_REAL_MONEY_RESTRICTED_PILOT_APPROVED', false),
        'formal_responsible_party_signoff' => (bool) env('EXAPAY_REAL_MONEY_FORMAL_SIGNOFF', false),
        'independent_hardware_security_assessment' => (bool) env('EXAPAY_REAL_MONEY_INDEPENDENT_HARDWARE_ASSESSMENT', false),
        'audited_financial_integration' => (bool) env('EXAPAY_REAL_MONEY_AUDITED_FINANCIAL_INTEGRATION', false),
        'approved_issuer_safeguarding' => (bool) env('EXAPAY_REAL_MONEY_APPROVED_ISSUER_SAFEGUARDING', false),
        'regulatory_authorization' => (bool) env('EXAPAY_REAL_MONEY_REGULATORY_AUTHORIZATION', false),
        'consumer_protection_approved' => (bool) env('EXAPAY_REAL_MONEY_CONSUMER_PROTECTION_APPROVED', false),
        'dr_tested' => (bool) env('EXAPAY_REAL_MONEY_DR_TESTED', false),
        'restricted_pilot_approved' => (bool) env('EXAPAY_REAL_MONEY_RESTRICTED_PILOT_APPROVED', false),
    ],
    'defaults' => [
        'enabled' => false,
        'max_amount_minor' => 10000,
        'max_outstanding_per_user_minor' => 50000,
        'max_devices_per_user' => 3,
        'instrument_lifetime_seconds' => 86400,
    ],
];
