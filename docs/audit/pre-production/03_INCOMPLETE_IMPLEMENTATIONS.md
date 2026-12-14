# Incomplete Implementations

## P0/P1 examples

- [ExaPay offline simulator](../../../apps/mobile/src/services/exaPayOfflineSimulator.ts) is simulation-only and must not be presented as real-money offline settlement.
- [Fake gift-card provider](../../../backend/api-gateway/app/Services/GiftCard/FakeGiftCardProvider.php) and [fake card provider](../../../backend/api-gateway/app/Services/Cards/FakeCardProvider.php) are placeholder implementations.
- [Hot wallet service](../../../backend/api-gateway/app/Services/Treasury/HotWalletService.php) has development/fail-closed signing boundaries.
- Options routes explicitly execute disabled behavior in [api.php](../../../backend/api-gateway/routes/api.php).
- Root and app Vercel settings are not authenticated against live project state.
- AWS infrastructure remains prepared but unprovisioned.
- Full Laravel suite still fails feature groups when PostgreSQL-backed test configuration is unavailable or assertions fail.

## Deliberate restrictions

- Offline simulation, options execution, custody signing, deposits, withdrawals, staking/launch controls and financial workers are intentionally disabled or fail closed.
- These restrictions must remain until separate security, provider, operations and regulatory approval.
