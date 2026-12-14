<?php

return [
    'enabled' => (bool) env('EXALAUNCH_ENABLED', true),
    'deployment_enabled' => (bool) env('EXALAUNCH_DEPLOYMENT_ENABLED', false),
    'sandbox_enabled' => (bool) env('EXALAUNCH_SANDBOX_ENABLED', true),
    'public_discovery_enabled' => (bool) env('EXALAUNCH_PUBLIC_DISCOVERY_ENABLED', false),
    'supported_networks' => ['SOLANA'],
    'launch_modes' => ['EXPRESS', 'PRO', 'FAIR', 'VERIFIED', 'SANDBOX'],
    'providers' => [
        'EXAEARN_SANDBOX' => [
            'enabled' => true,
            'network' => 'SOLANA',
            'mode' => 'SANDBOX',
        ],
        'distribution' => [
            'auto_sync_enabled' => (bool) env('EXALAUNCH_DISTRIBUTION_AUTO_SYNC_ENABLED', false),
            'ca_bundle' => env('EXALAUNCH_CA_BUNDLE'),
            'jupiter_api_key' => env('JUPITER_API_KEY'),
            'birdeye_api_key' => env('BIRDEYE_API_KEY'),
            'solscan_api_key' => env('SOLSCAN_API_KEY'),
        ],
    ],
];
