# Production Deployment Sequence

1. Freeze and reconcile the release commit.
2. Resolve P0/P1 findings and rerun all tests against PostgreSQL/Redis.
3. Enable and verify GitHub security controls.
4. Authenticate Vercel and AWS identities as read-only first.
5. Complete provider/custody onboarding outside the repository.
6. Provision approved infrastructure and SSM secrets.
7. Build immutable images, migrate, and run restore/smoke drills.
8. Deploy frontends only after API/CORS/domain verification.
9. Keep financial flags disabled until controlled testnet and legal approvals pass.
10. Run controlled real-money testing with strict limits.
11. Obtain written launch authorization.

No deployment or credential activation was performed.
