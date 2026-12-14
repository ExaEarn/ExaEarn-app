# Mobile Application Audit

## Evidence

- Expo mobile app with Android/iOS and web exports.
- Mobile TypeScript typecheck passed.
- Offline ExaPay protocol includes simulation-only signed journal controls.
- Firebase native configuration files are excluded from Git.

## Blockers

- Native EAS signing, Play/App Store readiness and credential provisioning remain unverified.
- Offline real-value release is blocked by SIMUSDT simulation-only status and regulated readiness gates.
- Device attestation and SQLCipher behavior require native runtime QA.
