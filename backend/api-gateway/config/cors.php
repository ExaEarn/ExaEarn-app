<?php

$configuredFrontendOrigins = array_filter(array_map(
    static fn (string $origin): string => trim($origin),
    explode(',', (string) env('FRONTEND_URL', ''))
));

$frontendOrigins = array_merge([
    'https://exaearn.com',
    'https://www.exaearn.com',
    'https://app.exaearn.com',
    'https://admin.exaearn.com',
    'https://developers.exaearn.com',
    'https://listing.exaearn.com',
    'https://launchpad.exaearn.com',
], $configuredFrontendOrigins);

$defaultDevOrigins = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:5174',
    'http://127.0.0.1:5174',
    'http://localhost:5175',
    'http://127.0.0.1:5175',
    'http://localhost:5176',
    'http://127.0.0.1:5176',
    'http://localhost:5177',
    'http://127.0.0.1:5177',
    'http://localhost:8082',
    'http://127.0.0.1:8082',
    'http://localhost:19006',
    'http://127.0.0.1:19006',
];

$isProduction = env('APP_ENV') === 'production';
$allowedOrigins = $isProduction
    ? $frontendOrigins
    : array_merge($frontendOrigins, $defaultDevOrigins);
$allowedOriginPatterns = $isProduction
    ? []
    // Keep Expo's local web preview CORS-only; portal-session enforcement uses exact origins.
    : ['#^https?://(localhost|127\\.0\\.0\\.1):(?:517[0-9]|8081|19006)$#'];

return [

    'paths' => ['api/*', 'sanctum/csrf-cookie', 'up'],

    'allowed_methods' => ['*'],

    'allowed_origins' => array_values(array_unique($allowedOrigins)),

    'allowed_origins_patterns' => $allowedOriginPatterns,

    'allowed_headers' => ['*'],

    'exposed_headers' => [],

    'max_age' => 0,

    'supports_credentials' => true,

];
