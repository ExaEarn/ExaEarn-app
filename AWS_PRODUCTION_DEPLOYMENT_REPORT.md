# ExaEarn AWS Production Deployment Report

**Assessment updated:** 2026-12-15
**Decision:** NO-GO for provisioning, customer onboarding, or real-money operations
**Region:** `us-east-1`
**Production API:** `https://api.exaearn.com` — not verified

## Executive summary

No AWS deployment or resource change was performed. The deployment shell's
unqualified STS call still reports an expired CLI session. The authenticated
browser confirms account `552466033756`, but CloudShell's STS identity is the
account root ARN, not the approved `ExaEarnProductionDeployer` role. The user
reports switching roles, but the currently shared CloudShell remains the old
disconnected root session, so the switch is not verified. I stopped AWS work
and did not run inventory commands as root. The available AWS profiles do not
include `exaearn` or `exaearn-production`.

The local `.env.production.local` file was not used for AWS authentication. It
contains a Bitcoin RPC token variable, not AWS credentials. Do not copy that
token into AWS or share it in chat.

No AWS resources were created, modified, or deleted; no images were published,
secrets retrieved, migrations run, or production endpoints tested. Custody
signing and real-money operations remain disabled.

## Repository synchronization and local remediation

- PR #4 and PR #12 are merged. The remediation is based on
  `origin/main` at `3e6f551532b21a2a3f7bdac6f2c41f3ae03ea2f5`.
- The remediation is committed on
  `security/production-credentials-and-workflow-gates-2026-12-14` at
  `9bd222f23aef4944c87b3662ad4b109a7c504512`.
- [PR #13](https://github.com/ExaEarn/ExaEarn-app/pull/13) is ready for review,
  with `Charity-Voting` requested. It has not been approved or merged.
- Gitleaks scans were run with full redaction. The history scan found 1,755
  findings, including 311 repeated generic-key matches and 21
  Sendinblue/Brevo-token-rule matches in `.env.example`. A clean tracked-tree
  scan of `HEAD` plus local edits found 29 current matches, mostly in
  documentation, tests, and example files. No secret values were printed.
  Findings outside the known provider URLs still require human triage.

### GitHub workflow and repository settings

- Latest `main` post-merge runs still fail:
  - [AWS production config/OIDC validation](https://github.com/ExaEarn/ExaEarn-app/actions/runs/49350171774)
    failed at “Configure AWS OIDC”.
  - [Production deployment smoke checks](https://github.com/ExaEarn/ExaEarn-app/actions/runs/49350171506)
    failed while checking live deployments on a pre-deployment push.
- PR #13's status checks are rerun when its head changes; consult the PR for
  their live results. Local actionlint and focused tests passed.
- The production environment is named `Production`. It is restricted to
  protected branches, requires approval from `Charity-Voting`, and does not
  allow administrators to bypass environment protection. The existing main
  ruleset protects `main`.
- The active `ExaEarn Main Branch` ruleset applies to `refs/heads/main`, has
  no bypass actors, requires one approving review and thread resolution, and
  requires the `backend`, `node-realtime`, `security-supply-chain`,
  `container-security`, `workflow-validation`, and `contracts-and-clients`
  checks.
- No repository-level or `Production` environment deployment variables are
  configured. The workflow currently requires
  `AWS_PRODUCTION_DEPLOY_ROLE_ARN`, `AWS_PRODUCTION_INSTANCE_ID`,
  `AWS_PRODUCTION_BACKUP_BUCKET`, `AWS_PRODUCTION_POSTGRES_IMAGE`,
  `AWS_PRODUCTION_REDIS_IMAGE`, `AWS_PRODUCTION_NGINX_IMAGE`, and
  `DEPLOY_PRODUCTION=true`. Do not populate these until inventory, architecture,
  permissions, and cost are approved.
- GitHub secret scanning, push protection, and Dependabot security updates
  were enabled. GitHub did not enable non-provider-pattern scanning; that
  setting remains disabled.
- GitHub reports four open Dependabot alerts on the default branch: moderate
  `ajv` and `uuid` alerts, and low `diff` and `elliptic` alerts. Patched versions
  are listed for `ajv`, `uuid`, and `diff`; no patched version is listed for
  `elliptic`. These dependency changes are not included in PR #13.
- `TWILIO_OAUTH_CLIENT_ID` was blanked locally as a precaution. It is an
  identifier, not a confirmed secret, and is not included in the provider
  rotation list.
- Local workflow fixes now:
  - run live deployment verification after a successful production deployment
    or on scheduled/manual checks, rather than as a pre-deployment push gate;
  - require the production environment and explicit deploy gate on the actual
    deployment job;
  - keep configuration validation independent of AWS OIDC availability; and
  - constrain the OIDC trust to the `Production` GitHub environment and the
    `main` ref.

The fixes are included in PR #13. Workflow validation has passed there; the
remaining checks were still running at the last inspection. They do not
configure an AWS OIDC provider or deploy role.

### Local validation

- `actionlint` 1.7.12: passed on the three changed workflows.
- Focused deployment Node tests: 5 passed, 0 failed.
- Production config validation and fixtures: passed.
- Secret-loader Bash syntax check: passed.
- `git diff --check`: passed.
- GitHub-hosted CI is configured through the active main ruleset and is
  visible on PR #13; checks are rerun after each update.

## AWS identity and inventory

| Area | Verified result |
|---|---|
| Caller identity | CloudShell STS returned `arn:aws:iam::552466033756:root`; expected deploy role not active |
| Requested account | `552466033756` verified by CloudShell STS |
| Region | `us-east-1` verified in the console |
| IAM roles, policies, boundaries | No policies inspected; Identity Center lists the `ExaEarnProductionDeployer` permission set |
| EC2 | EC2 console showed no instances in `us-east-1`; recheck under the approved deploy role |
| VPCs, subnets, routes, security groups, public IPs | Not verified |
| EBS, snapshots, S3 backup buckets | Not inspected |
| RDS, ElastiCache, KMS, SSM, Secrets Manager | Not inspected |
| CloudTrail, CloudWatch, SNS, AWS Budgets/billing | Not inspected |
| Resources changed or created | None |

### AWS role correction and remaining access blocker

The active browser/CloudShell session is root and must not be used for
deployment. Sign out of the root session, use IAM Identity Center to select
account `552466033756` and the `ExaEarnProductionDeployer` permission set, then
reopen CloudShell and verify:

```powershell
aws sts get-caller-identity --region us-east-1
```

The deployment-shell `aws login` flow also failed because the integrated
browser could not reach its localhost callback. The user reports that the
correct role is now active, but the shared browser still exposes only the old
root CloudShell session. Share/reopen the browser session under the intended
role, then verify STS before any inventory. Do not paste tokens, access keys,
or session credentials into chat. Do not use root or provision anything until
the full cost and security gates pass.

## Exposed provider credentials and remediation

The tracked `.env.example` on `origin/main` contains credential-bearing
RPC/WebSocket URLs. The local example file has been sanitized, but the
credential values remain in remote Git history until a reviewed history
remediation is approved. The history scan also found Sendinblue/Brevo
API-token-rule matches. Do not deploy from the current `main` snapshot before
the sanitization PR is merged.

The affected provider names are **Alchemy, Chainstack, dRPC, ValidationCloud,
Dwellir, and Brevo/Sendinblue**. Revoke/rotate affected credentials at those
providers and review usage, quotas, and billing. The secret values are
intentionally not reproduced here. A BTC token in the ignored local
environment file was not used or exposed by this process.

Store replacement values as AWS Systems Manager Parameter Store `SecureString`
parameters, restricted to the appropriate service role, under:

`/exaearn/production/app/<ENVIRONMENT_VARIABLE_NAME>`

Examples of parameter names matching the repository configuration include:

- `/exaearn/production/app/ETH_RPC_URL`, `ETH_WSS_URL`, `ETH_RPC_BACKUP`,
  `ETH_WSS_BACKUP`
- `/exaearn/production/app/BNB_RPC_URL`, `BNB_WSS_URL`, `BNB_RPC_BACKUP`,
  `BNB_WSS_BACKUP`
- `/exaearn/production/app/BASE_RPC_URL`, `BASE_WSS_URL`, `BASE_RPC_BACKUP`,
  `BASE_WSS_BACKUP`
- `/exaearn/production/app/POLYGON_RPC_URL`, `POLYGON_WSS_URL`,
  `POLYGON_RPC_BACKUP`, `POLYGON_WSS_BACKUP`
- `/exaearn/production/app/ARBITRUM_RPC_URL`, `ARBITRUM_WSS_URL`,
  `ARBITRUM_RPC_BACKUP`, `ARBITRUM_WSS_BACKUP`
- `/exaearn/production/app/HELIUS_API_KEY`, `SOL_RPC_BACKUP`,
  `TRON_RPC_BACKUP`
- `/exaearn/production/app/BREVO_API_KEY`
- `/exaearn/production/app/XRP_RPC_URL`, `XRP_WSS_URL`,
  `XRP_RPC_BACKUP_URL`, `XRP_RPC_BACKUP_WSS_URL`
- `/exaearn/production/app/BTC_RPC_URL`, `BTC_RPC_`,
  `BTC_RPC_AUTH_TOKEN`

The exact path prefix must match the eventual instance role and secret-loader
configuration. Do not grant the GitHub deploy role access to application or
custody secret values. Keep custody parameters under a separate namespace and
role when that system is approved.

The 29 current tracked-tree scan matches include example assignments and
documentation/test fixtures in addition to the known credential-bearing
endpoints. The blank/placeholder example keys and test/documentation matches
are not treated as provider credentials without review. The 1,755 history
findings include repeated matches across commits; the specific
Sendinblue/Brevo token-rule detections remain a rotation requirement.

### Git history remediation plan

1. Revoke and replace exposed provider credentials first; investigate provider
   access logs and usage.
2. Merge the reviewed sanitization PR so current branches no longer reintroduce
   the values.
3. Inventory forks, clones, tags, release assets, caches, and automation
   references that may retain the old commits.
4. Prepare a reviewed `git filter-repo` rewrite and coordinated re-clone plan.
   The main ruleset blocks non-fast-forward updates. No force-push, ruleset
   bypass, or destructive history rewrite has been performed or is authorized.
   Any history rewrite requires repository-owner approval, a maintenance
   window, and a separately approved ruleset change.

## Architecture and cost

The application backend and custody service must be separate trust boundaries.
The application role must not have `kms:Sign`, wallet-key access, or a route to
unrestricted signing. Custody must have no public IP, accept only narrowly
authorized private mTLS traffic, use an independent role and audit trail, and
fail closed on invalid transaction policy. Use SSM (no public SSH), encrypted
EBS and backups, scoped secrets, CloudTrail, CloudWatch, and a verified
emergency suspension path.

Repository estimates are planning figures, not account-specific quotes:

| Proposal | Estimated monthly cost | Assessment |
|---|---:|---|
| EC2 `m7g.large` application-only baseline | about $79.78 stated; listed rows sum to $78.78 | Excludes isolated custody and has almost no budget headroom |
| Two Lightsail hosts | $56 base | IAM/SSM private-host management, KMS path, backups, logs, and traffic are unverified/excluded |
| EC2 application plus isolated custody floor | about $119-$120 before variable usage | Illustrative two-host estimate below; exceeds the approved $80 cap |
| HA application proposal | $1,840-$2,040 | Not selected; excludes a separate custody boundary |

Illustrative secure two-host EC2 floor, one Availability Zone, on-demand,
730 hours/month:

| Item | Estimate |
|---|---:|
| Existing app-only baseline, as stated in the repository estimate | $79.78 |
| Separate `t4g.small` custody host | $12.26 |
| Custody gp3 volume, 30 GiB | $2.40 |
| Three private SSM interface endpoints | $21.90 |
| Separate custody KMS key | $1.00 |
| Incremental custody backup/log allowance | $2.50 |
| **Illustrative total** | **about $119.84/month** |

The app baseline's listed components total $78.78, not its stated $79.78;
reconcile that $1 discrepancy in the calculator. The estimate excludes
endpoint data processing, traffic/egress, backup growth, extra log ingestion,
provider charges, DNS, taxes, and any unused-resource costs. It is not a
verified quote and does not demonstrate that the selected instance sizes
support commercial peak load. Actual inventory may change incremental cost.

AWS pricing references: [EC2](https://aws.amazon.com/ec2/pricing/on-demand/),
[EBS](https://aws.amazon.com/ebs/pricing/),
[PrivateLink](https://aws.amazon.com/privatelink/pricing/),
[VPC](https://aws.amazon.com/vpc/pricing/), and
[KMS](https://aws.amazon.com/kms/pricing/). Costs must be rebuilt in the
AWS Pricing Calculator after the account inventory and usage assumptions are
verified.

**Budget decision:** The illustrative secure architecture exceeds the approved
$50-$80 budget by roughly $40/month before variable usage. Do not provision
until the account inventory is complete and the user approves an updated,
calculator-backed budget. Do not select the Lightsail option simply to fit the
cap until its IAM, SSM, mTLS, and KMS boundaries are proven.

## Feature, custody, and production readiness

- The deployment workflow currently publishes Laravel API and blockchain
  images; the production deployment script intentionally keeps financial
  workers and scheduler inactive. Rewards, WebSockets, indexers, all queue
  profiles, and Vercel/mobile endpoint changes have not been validated as a
  complete production deployment.
- Existing feature modules have not been removed. Provider-dependent features
  remain gated until credentials, integrations, and load/failover tests pass.
- Custody is **NO-GO**: chain-specific transaction construction/decoding,
  exact-byte policy validation, KMS enrollment/compatibility, testnet signing,
  and independent security approval are incomplete. The Laravel KMS adapter
  must not move signing authority into the application backend.
- No wallets or keys were generated, no funds moved, and no deposit,
  withdrawal, trading, or real-money payment operations were enabled.
- Backups, disposable restore, rollback, incident response, and disaster
  recovery have not been tested.

## Remaining blockers and next steps

1. Make the `ExaEarnProductionDeployer` session visible to the execution
   environment and verify STS returns account `552466033756` and that role.
   Then complete a read-only inventory of existing resources, IAM, billing,
   logging, KMS, and secrets.
2. Revoke/rotate the exposed Alchemy, Chainstack, dRPC, ValidationCloud,
   Dwellir, and Brevo/Sendinblue credentials; review provider usage.
3. Verify that the `Production` environment's `Charity-Voting` approval gate
   works end-to-end before enabling any production workflow.
4. Review and merge PR #13 after required checks and approval. Complete the
   history rewrite only with separate owner approval; do not force-push without
   it.
5. Reconcile the actual resources and calculator-backed, full monthly cost.
   Obtain explicit approval for any amount above $80 before provisioning.
6. Only after approval, configure OIDC, least-privilege deployment and instance
   roles, required GitHub variables, backups, monitoring, HTTPS, and service
   deployment. Validate rollback, restore, workload scale, and independent
   custody controls before customer traffic or financial activation.

**Final decision: NO-GO for Phase 2 provisioning.** The only shared AWS
session still verifiable is root rather than the approved deploy role;
inventory, provider rotation, secure architecture cost, and custody readiness
remain unresolved. No chargeable AWS resource has been created.
