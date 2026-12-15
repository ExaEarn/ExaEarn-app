<?php
return [
    'privacy_version' => env('CAREERS_PRIVACY_VERSION', 'careers-privacy-2026-12'),
    'talent_consent_version' => env('CAREERS_TALENT_CONSENT_VERSION', 'careers-talent-2026-12'),
    'document_retention_days' => (int) env('CAREERS_DOCUMENT_RETENTION_DAYS', 180),
    'profile_retention_days' => (int) env('CAREERS_PROFILE_RETENTION_DAYS', 365),
    'application_retention_days' => (int) env('CAREERS_APPLICATION_RETENTION_DAYS', 730),
    'quarantine_disk' => env('CAREERS_QUARANTINE_DISK', 'careers_quarantine'),
    'approved_disk' => env('CAREERS_APPROVED_DISK', 'local'),
];
