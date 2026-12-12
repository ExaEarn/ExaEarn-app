<?php

declare(strict_types=1);

return [
    'rp_id' => env('SMART_ACCESS_RP_ID', 'exaearn.com'),
    'allowed_origins' => array_values(array_filter(array_map('trim', explode(',', (string) env(
        'SMART_ACCESS_ALLOWED_ORIGINS',
        'https://exaearn.com,https://app.exaearn.com,https://exaearn-web.vercel.app,https://exa-earn-app-web.vercel.app'
    ))))),
    'offline_private_key' => env('SMART_ACCESS_OFFLINE_PRIVATE_KEY'),
    'offline_private_key_passphrase' => env('SMART_ACCESS_OFFLINE_PRIVATE_KEY_PASSPHRASE'),
    'offline_authorization' => [
        'default_minutes' => (int) env('SMART_ACCESS_OFFLINE_DEFAULT_MINUTES', 15),
        'extended_minutes' => (int) env('SMART_ACCESS_OFFLINE_EXTENDED_MINUTES', 1440),
        'allow_extended_low_risk' => (bool) env('SMART_ACCESS_OFFLINE_ALLOW_24H_LOW_RISK', false),
    ],
];
