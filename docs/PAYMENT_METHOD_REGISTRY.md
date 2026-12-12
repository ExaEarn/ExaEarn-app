# Payment Method Registry

The P2P payment-method catalog is controlled by `payment_method_registry`. Seeded and newly created entries start in `PENDING_APPROVAL`; none are enabled by configuration defaults. Public P2P metadata returns the catalog and only exposes approved, active methods for the selected currency as selectable options.

## Admin lifecycle

Admin API routes are under `/api/admin/v1/payment-methods/registry`:

- `GET` lists registry entries.
- `POST` creates an entry in pending state.
- `PUT /{id}` edits an entry before approval.
- `POST /{id}/approve` or `/reject` records an independent review reference.
- `POST /{id}/status` changes availability; activation requires approval and explicit country, currency, mode, and capability details.

The routes require the corresponding `payment_methods.manage`, `payment_methods.approve`, or `payment_methods.activate` permission, recent authentication for changes, and admin audit logging. The author of the latest configuration cannot approve or reject it.

## Runtime safeguards

P2P account registration, advertisement publishing, marketplace filtering, and trade opening all require an active approved registry entry matching the mode, currency, and configured country. Express methods must additionally be active for both `p2p` and `express`, and remain limited by the explicit Express environment allowlist. Block Trade methods must be active for both `p2p` and `block_trade`. Disabling an entry immediately removes it from selection and blocks new trades using it; it does not interrupt settlement or other obligations for existing orders.

Saved P2P and verified beneficiary account numbers are encrypted at rest. User-facing account responses expose masked numbers; withdrawal processing decrypts beneficiary details only when submitting to a provider.

New virtual-account creation, beneficiary verification, and withdrawal quotes require a recent (`FIAT_PROVIDER_HEALTH_MAX_AGE_SECONDS`, default 300 seconds) healthy provider check. Missing, stale, unhealthy, or unconfigured health records fail closed. Existing withdrawal retries and settlement, reconciliation, refund, and webhook processing are not gated by this check.

The fiat router currently has no operational non-sandbox provider adapter. Non-sandbox requests fail explicitly, and the synthetic sandbox provider is limited to local and testing environments. Provider names in the catalog do not imply that credentials, capabilities, approvals, or live integrations exist.
