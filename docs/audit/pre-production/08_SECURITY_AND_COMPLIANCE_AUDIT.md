# Security and Compliance Audit

## Verified controls

- Sanctum authentication and admin security middleware.
- Signature-required configuration defaults true in production.
- Staging and custody safety gates.
- SSRF and developer webhook protections represented in tests and services.
- Secret files are excluded from Git by `.gitignore`.

## Blockers

- GitHub security alerts and secret/push-protection settings remain unresolved.
- Full Laravel suite exposed broad feature failures, requiring investigation by dependency and DB environment.
- No live incident response, penetration test, sanctions, AML or KYC production evidence.
- Mobile/Firebase credentials and signing keys must be maintained outside source control.
- Regulatory licensing and AML obligations were not verified and cannot be inferred from code.
