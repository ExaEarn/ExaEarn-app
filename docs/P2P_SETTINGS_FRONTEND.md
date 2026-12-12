# P2P Settings Frontend Integration

The mobile P2P profile now links to settings, blocked users and preferred merchants without changing the existing bottom navigation. Settings use server-authoritative values; missing or failed mutations are shown as errors and are never presented as successful.

## Existing APIs used

- `GET /api/p2p/meta` supplies supported assets, fiat currencies and payment methods.
- `GET/PUT /api/notifications/preferences` supplies existing account-wide notification scopes. `security` and `transactions` are mandatory and remain enabled by the API.
- `GET/PATCH /api/v1/p2p/express/merchant/settings` supplies approved Express merchant participation. Updates require the complete configuration returned by the server, plus its existing recent-authentication and 2FA middleware.
- `GET /api/v1/p2p/block-trade/eligibility` determines whether Block Trade settings may be shown.

The existing notification API has no dedicated Express, Block Trade or merchant alert scopes. The UI therefore exposes only its actual scopes and explains that product-specific alerts are unavailable.

The mobile app provides a dedicated notification settings screen over the existing account-wide preferences. The report-and-block flow submits the report first, then requests the block; if the block request fails, the UI keeps the confirmed report state and allows the user to retry blocking without submitting a duplicate report.

## P2P settings and user-management APIs

The settings and user-management contracts are registered by `backend/api-gateway/routes/p2p_settings.php` and loaded from `bootstrap/app.php`. The backend implementation is now present and authenticated owner-scoped operations are covered by feature tests.

| Method and path | Expected behavior |
| --- | --- |
| `GET /api/v1/p2p/settings` | Return `{ data: { preferences: { trading, express, block_trade, notifications, privacy, merchant } } }` for the authenticated owner. |
| `PUT /api/v1/p2p/settings/{group}` | Validate and persist only the supplied preference group; return the authoritative saved group. |
| `POST /api/v1/p2p/settings/restore-defaults` | Restore ordinary preferences only. Must preserve blocks, required alerts, limits, orders, payment methods, balances and merchant privileges. |
| `GET /api/v1/p2p/blocked-users?page=&per_page=&search=` | Return a paginated owner-scoped list with display name, avatar, public merchant status, block date and owner-visible reason. Never return email, phone or legal name. |
| `POST /api/v1/p2p/blocked-users` | Accept `target_user_id` and optional reason; enforce ownership, duplicates, policy and idempotency. Blocking must not alter existing orders, escrow, evidence, disputes or required communications. |
| `DELETE /api/v1/p2p/blocked-users/{blockId}` | Remove only the authenticated owner's block after server confirmation. |
| `GET /api/v1/p2p/preferred-merchants?page=&per_page=&search=` | Return public merchant profile, availability, supported modes and marketplace metrics. |
| `POST /api/v1/p2p/preferred-merchants` / `DELETE /api/v1/p2p/preferred-merchants/{id}` | Add or remove an owner-scoped preference without bypassing eligibility, blocking or risk controls. |
| `POST /api/v1/p2p/reports` | Accept a report category and target account; return a report ID. Reporting must not automatically suspend the subject. An authenticated evidence-upload route is also needed. |

Merchant schedules, vacation mode, order pausing, dynamic pricing preferences, liquidity alerts and safe automatic replies are not exposed by the current API. The frontend leaves these controls unavailable rather than simulating persistence. Sensitive mutations should retain the backend's required recent-authentication, step-up and rate-limit controls.

The current advertisement API also does not expose a merchant-specific filter for the preferred-merchant page's "view advertisements" action. A merchant-preference match must not be approximated by a client-side filter over a partial marketplace result.
