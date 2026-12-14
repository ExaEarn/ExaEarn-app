# Complete Test Validation Report

## Passing local validation

- Blockchain Jest suite: 11 suites, 54 tests passed.
- Custody PostgreSQL suite: 15 tests, 43 assertions passed.
- Full Laravel suite: 829 passed, 3 skipped, 6,588 assertions.
- PHP syntax validation passed for changed RPC/sweep/custody files.
- Workspace lint passed.
- Admin and workspace TypeScript checks passed.
- PostgreSQL migration rollback/reapply passed.
- PostgreSQL dump/restore passed into `exaearn_restore_test`.

## Not executed

- Live testnet transaction execution.
- Live AWS KMS signing.
- External signer integration.
- Live RPC/WSS failover.
- Actual test-asset sweeping.
- Production Docker runtime.
- Independent penetration/security review.
