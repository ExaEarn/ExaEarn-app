# ExaLaunch Backend Capability Matrix

| Frontend capability | Existing backend | ExaLaunch API | Status |
|---|---|---|---|
| Overview metrics | None | `GET /api/exalaunch/capabilities` | Available metadata only |
| Token draft persistence | No | `POST /api/exalaunch/projects` | Implemented server persistence |
| Token allocation validation | Existing decimal utilities | Project creation | Implemented |
| Sandbox preview | No | `POST /api/exalaunch/sandbox/preview` | Implemented, no chain action |
| ExaPulse discovery | Market data infrastructure exists; no launch registry | Not connected | Blocked |
| Token deployment | Blockchain service supports generic signing infrastructure | `POST /api/exalaunch/projects/{id}/launch` | Fail closed |
| Bonding curve trading | No launch protocol adapter | Not connected | Blocked |
| Creator Studio | No project management backend | Project list endpoint | Partial |
| Creator revenue | Existing ledger but no launch fee entitlement | Not connected | Blocked |
| ExaShield | Smart Money infrastructure exists; no token scanner | Not connected | Blocked |
| Token Passport | No launch passport endpoint | Not connected | Blocked |
| Vesting and liquidity locks | No audited launch contracts | Not connected | Blocked |
| External distribution | No verified provider integrations | Not connected | Blocked |
| Raydium LaunchLab | No verified SDK/program configuration | Capability registry only | Unverified / disabled |
| Meteora Dynamic Bonding Curve | No verified SDK/program configuration | Capability registry only | Unverified / disabled |
| Listing readiness | Existing Listing Platform | Reuse required | Integration pending |
| AI project builder | Existing ExaAI service | Reuse required | Integration pending |
| Realtime launch events | Socket.IO infrastructure exists | No launch event schema | Blocked |

## Safety boundaries

- Production deployment is disabled by default.
- Sandbox previews never return mint addresses or transaction signatures.
- Launch requests are rejected when deployment is disabled.
- No frontend-only ownership or authorization decision is trusted.
- Existing Listing Platform, ledger, wallet, authentication and audit infrastructure remain authoritative.
