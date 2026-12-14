# Frontend/Backend Integration Audit

## Evidence

The frontend apps reference `VITE_API_URL` and dedicated API config. The Laravel route registry contains 1,551 registered routes. Web and mobile have API adapters for transactions and ExaPay.

## Remaining verification

- Exercise each significant action against PostgreSQL and Redis staging.
- Verify auth, request schemas, validation, pagination and real-time status updates.
- Confirm no production API signature secret is embedded in web/mobile.
- Remove or clearly label simulation-only actions.
- Validate websocket and notification delivery under disconnect/reconnect.
