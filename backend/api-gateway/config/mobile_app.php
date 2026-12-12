<?php

declare(strict_types=1);

return [
    'platforms' => [
        'android' => [
            'status' => env('MOBILE_ANDROID_STATUS', 'waitlist'),
            'store_url' => env('MOBILE_ANDROID_STORE_URL'),
        ],
        'iphone' => [
            'status' => env('MOBILE_IPHONE_STATUS', 'waitlist'),
            'store_url' => env('MOBILE_IPHONE_STORE_URL'),
        ],
    ],
    'consent_version' => '2026-11',
    'website_url' => env('PUBLIC_WEBSITE_URL', env('FRONTEND_URL', 'https://exaearn-website.vercel.app')),
];
