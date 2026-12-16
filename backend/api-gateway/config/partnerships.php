<?php
return [
    'privacy_version' => env('PARTNERSHIPS_PRIVACY_VERSION', 'partnerships-privacy-2026-12'),
    'document_retention_days' => (int) env('PARTNERSHIPS_DOCUMENT_RETENTION_DAYS', 180),
    'application_retention_days' => (int) env('PARTNERSHIPS_APPLICATION_RETENTION_DAYS', 730),
    'quarantine_disk' => env('PARTNERSHIPS_QUARANTINE_DISK', 'partnerships_quarantine'),
    'approved_disk' => env('PARTNERSHIPS_APPROVED_DISK', 'partnerships_approved'),
    'document_download_minutes' => 5,
];
