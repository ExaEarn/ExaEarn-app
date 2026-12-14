# Centralized browser identity configuration

The Website, Web App, Developer Portal and Listing Portal use the existing Laravel user account, login, email-verification, TOTP, session and eligibility flows. Browser requests authenticate with the Laravel session cookie and Sanctum; browser clients must not persist bearer tokens. Native and server-to-server clients may continue using Sanctum personal access tokens.

## Production API environment

Set these values in the production API secret/configuration store before enabling browser authentication:

```dotenv
APP_URL=https://api.exaearn.com
FRONTEND_URL=https://exaearn.com,https://www.exaearn.com,https://app.exaearn.com,https://admin.exaearn.com,https://developers.exaearn.com,https://listing.exaearn.com
DEVELOPER_PORTAL_URL=https://developers.exaearn.com
LISTING_PORTAL_URL=https://listing.exaearn.com
SESSION_DOMAIN=.exaearn.com
SESSION_SECURE_COOKIE=true
SESSION_HTTP_ONLY=true
SESSION_SAME_SITE=lax
SANCTUM_STATEFUL_DOMAINS=exaearn.com,www.exaearn.com,app.exaearn.com,developers.exaearn.com,listing.exaearn.com
```

Keep the API CORS allowlist exact, set `supports_credentials=true`, and serve every portal and API origin over HTTPS. Do not use wildcard origins with credentials. Admin is intentionally not a Sanctum stateful customer portal; it keeps its dedicated `/api/admin/login`, admin roles, and bearer-token flow. After changing environment configuration, rebuild Laravel's configuration cache and restart API workers. Verify `GET /sanctum/csrf-cookie`, the `XSRF-TOKEN` and HttpOnly session cookies, `POST /api/login`, and `GET /api/user` from the Website, Web App, Developer, and Listing origins. Verify Admin separately through its isolated endpoint and authorization checks.

The session cookie is shared only within `.exaearn.com`; the XSRF token is intentionally readable by the browser and must accompany state-changing requests. Browser login responses omit bearer tokens. A known portal origin missing from Sanctum's stateful configuration receives a configuration error rather than a bearer-token fallback.

## Redirects and access boundaries

Portal return paths are relative paths validated against each portal's route prefixes. External URLs, protocol-relative paths, encoded separators, backslashes and nested redirect parameters fall back to the portal dashboard. Verification, TOTP and email verification stay in the existing authentication flow. KYC/KYB and product eligibility remain authorization decisions: a successful login alone must never grant access to a restricted product or operation. The Admin Portal remains protected by its independent admin login, role checks, `admin.security` and permission middleware. Keep `VITE_DEMO_AUTH_ENABLED` off for production deployments.

Do not send session identifiers, access tokens, passwords, one-time codes or recovery secrets in URLs. The production API hostname and DNS must be deployed and verified before a production sign-in test can pass.
