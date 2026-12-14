# ExaEarn Phase 8 - ExaPay Operational Hardening

## Existing Infrastructure Reused

- Laravel/PostgreSQL ledger and ExaPay offline services.
- Existing database idempotency and transfer uniqueness constraints.
- Existing SRE operational-alert and reliability infrastructure.
- Existing reconciliation and redemption worker command.
- Existing Kubernetes network policies, worker deployments and ingress configuration.
- Existing GitHub Actions supply-chain, migration, PHP and admin/frontend gates.

## Financial Reliability Improvements

- Added an ExaPay financial invariant monitor that validates:
  - issued minus liability/redeemed/extinguished conservation
  - reserve versus liability
  - estimated unspent outputs versus liability
- A critical breach creates a deduplicated SRE alert and suspends new issuance.
- Added a scheduled `exapay:financial-invariant-check` command.
- Existing liabilities are retained; the monitor does not rewrite history.

## PostgreSQL and Migration Safety

The existing schema already contains:

- global and account-bound device identity uniqueness
- instrument, journal and nonce uniqueness
- claim and redemption idempotency keys
- transfer and output spend uniqueness
- locked-row financial service transactions
- rollback-protected migration down methods

Added a durable ExaPay operational outbox migration with:

- unique event UUID
- bounded attempt count
- next-attempt scheduling
- published/dead-letter states

No destructive migration or production migration was run.

## Queue Reliability

Added `ProcessExaPayOperationalOutbox` with:

- bounded 100-record batches
- PostgreSQL row locking
- exponential retry delay
- dead-letter state after five attempts
- privacy-minimized structured delivery logs

The existing reconciliation worker remains the recovery mechanism for reconciliation claims and redemptions.

## Startup and Real-Money Gates

Added a real-money pilot checklist in Laravel configuration and application bootstrap.

Activation remains permanently blocked in application boot even if all external checklist fields are true. The checklist is intentionally separate from a single enable flag.

Required future independent approvals include:

- hardware security assessment
- audited financial integration
- issuer safeguarding
- regulatory authorization
- consumer protection
- disaster recovery testing
- restricted pilot approval

No real-money key, blockchain signing credential or activation route was added.

## Key Management

An `ExaPayKmsSigningInterface` now exists for future AWS KMS/HSM integration. Its bound provider deliberately returns unsupported for signing and revocation.

The existing OpenSSL staging provider remains isolated to staging/test simulation. It must not be promoted to production real-money issuance.

## AWS and Infrastructure

No AWS resources or live security settings were changed.

The existing Kubernetes manifests already provide:

- private namespace isolation
- default-deny network policy
- ingress-only API/realtime ingress
- PostgreSQL/Redis egress restrictions
- non-root containers
- read-only filesystems
- rolling update and pod disruption budgets

Additional production work requires:

- AWS RDS private subnet, encryption and automated backup policy
- AWS ElastiCache private access and encryption
- KMS/HSM key aliases and least-privilege IAM
- CloudWatch alarms and secrets rotation
- environment-separated DNS/TLS and ingress certificates

## Disaster Recovery

RPO and RTO remain configurable business requirements in `exapay_offline.disaster_recovery`; no production guarantee is asserted.

Recovery rules:

- restore PostgreSQL into an isolated staging environment first
- verify ledgers, reserve totals and redemption/redemption transaction references
- do not restore Redis as financial authority
- reconcile external side effects before reopening
- preserve outstanding liabilities and unresolved commitments
- never assume an old snapshot reverses a completed redemption

## CI/CD

The existing GitHub Actions already include:

- migration validation
- PHP lint
- PostgreSQL migration setup
- CodeQL
- Gitleaks
- Composer/pnpm/Python audit
- SBOM generation
- container scanning

Added an ExaPay financial operations test gate for:

- offline admin operations
- offline simulation

## Estimated Additional Infrastructure Cost

No additional resource should be purchased until requirements are approved. Conservative review estimates:

- KMS: typically low monthly cost plus usage
- CloudHSM: high fixed monthly cost and operational overhead
- RDS backup/retention: storage-cost dependent
- Redis enhanced availability: moderate incremental cost
- CloudWatch logs/metrics/alarms: variable with volume and retention

No exact production cost claim is made.

## Remaining Requirements

- Execute PostgreSQL and worker tests in an available PHP/PostgreSQL environment.
- Test deadlocks and concurrent issuance/redemption with isolated data.
- Implement production RDS, ElastiCache, KMS/HSM and backup automation.
- Integrate real paging delivery and on-call ownership.
- Run restore drills and dependency failure drills.
- Complete independent security, regulatory and financial approval gates.
