# Testnet Execution Runbook

## 1. Obtain credentials

Prerequisites: Founder obtains testnet RPC/WSS credentials and approves testnet wallets.

Command:

`php artisan config:clear`

Expected: testnet environment loaded without production secrets.
Failure: stop and configure only testnet endpoints.
Rollback: restore `.env` and fail-closed network state.

## 2. Enroll test signing key

Prerequisites: isolated signer or test HSM/KMS key.

Commands:

`php artisan test tests/Unit/AwsKmsSigningProviderTest.php tests/Unit/RemoteSigningProviderTest.php`

Expected: provider unit tests pass; live connectivity separately verified.
Failure: keep custody disabled.

## 3. Verify provider connectivity

Run network health and wrong-chain checks.

Expected: primary and backup endpoints return expected chain IDs and blocks.
Failure: quarantine network and disable withdrawals.
Rollback: set network state `DEGRADED` and withdrawal flags false.

## 4. Test deposit

Send only test assets to an approved test deposit address.

Expected: detection, confirmations, reorg handling, exactly-once credit and reconciliation.
Failure: do not manually alter balances.
Rollback: mark deposit unsupported/reconciliation-required.

## 5. Test withdrawal

Prerequisites: balance reserve, risk evaluation, two approvals and test signer.

Expected: signed, broadcast, confirming, confirmed, then ledger settled once.
Failure: preserve reservation and quarantine.
Rollback: mark broadcast unknown/reconciliation-required and freeze network.

## 6. Test sweep

Prerequisites: test fee reserve and treasury wallet.

Expected: duplicate-safe planning, signed sweep, confirmation and no second credit.
Failure: set `EXECUTION_BLOCKED`.
Rollback: keep `BLOCKCHAIN_SWEEP_ENABLED=false`.
