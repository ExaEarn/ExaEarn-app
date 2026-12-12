# ExaLaunch frontend

This Vite application is deployed independently from `apps/web` and reuses the
existing ExaLaunch public pages, sandbox UI, validation model, shared
authentication provider, and API.

## Vercel setup

- Set the Vercel project root directory to `apps/launchpad`.
- Attach `launchpad.exaearn.com` to that project.
- Set `VITE_API_URL=https://api.exaearn.com` for production.
- Keep the API session cookie domain at `.exaearn.com` and secure cookies
  enabled in production, allow
  `https://launchpad.exaearn.com` in credentialed CORS, and include
  `launchpad.exaearn.com` in Sanctum's stateful domains.

The app only creates authenticated sandbox project drafts. Launch deployment,
subscriptions, fundraising, participation records, and token claims remain
unavailable until their backend, security, compliance, and operational
approvals exist. Administration remains centralized at `admin.exaearn.com`.
