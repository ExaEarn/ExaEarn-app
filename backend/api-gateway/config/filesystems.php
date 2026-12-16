<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Default Filesystem Disk
    |--------------------------------------------------------------------------
    |
    | Here you may specify the default filesystem disk that should be used
    | by the framework. The "local" disk, as well as a variety of cloud
    | based disks are available to your application for file storage.
    |
    */

    'default' => env('FILESYSTEM_DISK', 'local'),

    /*
    |--------------------------------------------------------------------------
    | Filesystem Disks
    |--------------------------------------------------------------------------
    |
    | Below you may configure as many filesystem disks as necessary, and you
    | may even configure multiple disks for the same driver. Examples for
    | most supported storage drivers are configured here for reference.
    |
    | Supported drivers: "local", "ftp", "sftp", "s3"
    |
    */

    'disks' => [

        'local' => [
            'driver' => 'local',
            'root' => storage_path('app/private'),
            'serve' => true,
            'throw' => false,
            'report' => false,
        ],

        'listing_quarantine' => [
            'driver' => 'local',
            'root' => storage_path('app/quarantine/listing'),
            'serve' => false,
            'throw' => true,
            'report' => true,
        ],

        'careers_quarantine' => [
            'driver' => 'local',
            'root' => storage_path('app/quarantine/careers'),
            'serve' => false,
            'throw' => true,
            'report' => true,
        ],
        'partnerships_quarantine' => [
            'driver' => env('PARTNERSHIPS_QUARANTINE_DRIVER', 's3'),
            'key' => env('PARTNERSHIPS_AWS_ACCESS_KEY_ID'),
            'secret' => env('PARTNERSHIPS_AWS_SECRET_ACCESS_KEY'),
            'region' => env('PARTNERSHIPS_AWS_DEFAULT_REGION', env('AWS_DEFAULT_REGION', 'us-east-1')),
            'bucket' => env('PARTNERSHIPS_QUARANTINE_BUCKET'),
            'url' => env('PARTNERSHIPS_AWS_URL'),
            'endpoint' => env('PARTNERSHIPS_AWS_ENDPOINT'),
            'use_path_style_endpoint' => env('PARTNERSHIPS_AWS_USE_PATH_STYLE_ENDPOINT', false),
            'throw' => true,
            'visibility' => 'private',
        ],
        'partnerships_approved' => [
            'driver' => env('PARTNERSHIPS_APPROVED_DRIVER', 's3'),
            'key' => env('PARTNERSHIPS_APPROVED_AWS_ACCESS_KEY_ID'),
            'secret' => env('PARTNERSHIPS_APPROVED_AWS_SECRET_ACCESS_KEY'),
            'region' => env('PARTNERSHIPS_APPROVED_AWS_DEFAULT_REGION', env('AWS_DEFAULT_REGION', 'us-east-1')),
            'bucket' => env('PARTNERSHIPS_APPROVED_BUCKET'),
            'url' => env('PARTNERSHIPS_APPROVED_AWS_URL'),
            'endpoint' => env('PARTNERSHIPS_APPROVED_AWS_ENDPOINT'),
            'use_path_style_endpoint' => env('PARTNERSHIPS_APPROVED_AWS_USE_PATH_STYLE_ENDPOINT', false),
            'throw' => true,
            'visibility' => 'private',
        ],

        'public' => [
            'driver' => 'local',
            'root' => storage_path('app/public'),
            'url' => rtrim(env('APP_URL', 'http://localhost'), '/').'/storage',
            'visibility' => 'public',
            'throw' => false,
            'report' => false,
        ],

        's3' => [
            'driver' => 's3',
            'key' => env('AWS_ACCESS_KEY_ID'),
            'secret' => env('AWS_SECRET_ACCESS_KEY'),
            'region' => env('AWS_DEFAULT_REGION'),
            'bucket' => env('AWS_BUCKET'),
            'url' => env('AWS_URL'),
            'endpoint' => env('AWS_ENDPOINT'),
            'use_path_style_endpoint' => env('AWS_USE_PATH_STYLE_ENDPOINT', false),
            'throw' => false,
            'report' => false,
        ],

    ],

    /*
    |--------------------------------------------------------------------------
    | Symbolic Links
    |--------------------------------------------------------------------------
    |
    | Here you may configure the symbolic links that will be created when the
    | `storage:link` Artisan command is executed. The array keys should be
    | the locations of the links and the values should be their targets.
    |
    */

    'links' => [
        public_path('storage') => storage_path('app/public'),
    ],

];
