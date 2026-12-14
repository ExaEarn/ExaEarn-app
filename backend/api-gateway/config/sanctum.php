<?php

return [

    'stateful' => array_values(array_unique(array_filter(array_map('trim', explode(',', env(
        'SANCTUM_STATEFUL_DOMAINS',
        implode(',', array_merge([
            'localhost', 'localhost:3000', 'localhost:5173', 'localhost:5174', 'localhost:5175', 'localhost:5176', 'localhost:5177',
            '127.0.0.1', '127.0.0.1:5173', '127.0.0.1:5174', '127.0.0.1:5175', '127.0.0.1:5176', '127.0.0.1:5177', '::1',
            'exaearn.com', 'www.exaearn.com', 'app.exaearn.com', 'developers.exaearn.com', 'listing.exaearn.com', 'launchpad.exaearn.com',
        ], env('APP_URL') ? [parse_url(env('APP_URL'), PHP_URL_HOST)] : []))
    )))))),

    'guard' => ['web'],

    'expiration' => env('SANCTUM_TOKEN_EXPIRATION', 1440),

    'token_prefix' => env('SANCTUM_TOKEN_PREFIX', ''),

    'middleware' => [
        'authenticate_session' => Laravel\Sanctum\Http\Middleware\AuthenticateSession::class,
        'encrypt_cookies' => Illuminate\Cookie\Middleware\EncryptCookies::class,
        'validate_csrf_token' => Illuminate\Foundation\Http\Middleware\ValidateCsrfToken::class,
    ],

];
