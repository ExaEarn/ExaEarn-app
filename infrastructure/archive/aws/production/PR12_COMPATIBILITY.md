# ExaEarn PR #12 AWS compatibility

PR #12 is a code and validation candidate. It does not itself establish AWS
provisioning, live deployment or customer capacity.

## Preserved compatibility

| Area | Expected shape |
|---|---|
| Laravel runtime | PHP 8.3 FPM |
| PostgreSQL | standard `DB_*` environment variables |
| Redis | standard `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` |
| API health | `/up` |
| Blockchain service | Node/Express `/health` |
| Queues | Redis-backed Laravel queues |
| Scheduler | Laravel schedule |
| WebSocket | Node internal/realtime service |
| Frontends | API origin through `api.exaearn.com` |
| Mobile | same API origin and authentication contract |

## Readiness gates

The infrastructure PR must not claim that the following features are complete:

- Customer KYC
- Deposit/withdrawal production readiness
- Custody signing
- Live trading
- Settlement/reconciliation
- Provider-backed staging
- Mobile store publication
- AWS live deployment
- Cloudflare production DNS
- EAS/native publication

These areas remain separately validated implementation requirements.
