<?php

return [
    'ingest_token' => env('STATUS_INGEST_TOKEN'),
    'fresh_seconds' => (int) env('STATUS_CHECK_FRESH_SECONDS', 300),
    'check_interval_seconds' => max(15, (int) env('STATUS_CHECK_INTERVAL_SECONDS', 60)),
    'uptime_coverage_threshold' => (float) env('STATUS_UPTIME_COVERAGE_THRESHOLD', 0.8),
    'public_url' => env('STATUS_PUBLIC_URL', 'https://exaearn.com'),
];

