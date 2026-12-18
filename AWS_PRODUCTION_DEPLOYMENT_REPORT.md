# ExaEarn AWS Production Deployment Report

**Assessment updated:** 2026-12-15
**Status:** IAM and host configuration are verified. PR #20 fixes the approved workflow's Dockerfile path and is merged. A corrected production run is waiting for the protected Charity-Voting environment approval. No application images or services have been deployed. CloudFormation replacement risk remains blocked.
**Region:** `us-east-1`
**Production API:** `https://api.exaearn.com/health` — HTTP 521
**Latest approved main:** `31ae1336b6fbd6efdb785eff2e8ece1b7a9630ea`

## Executive summary

Both IAM Identity Center profiles were reverified in this execution in account
`552466033756`, region `us-east-1`: `exaearn-admin` assumes
`AWSReservedSSO_ExaEarnAdministrator`, and `exaearn-production` assumes
`AWSReservedSSO_ExaEarnProductionDeployer`. The administrator profile completed
the account inventory and applied the reviewed app-path allow plus explicit
custody-path deny to the production instance role. AWS-managed permissions
still allow reads in other non-custody namespaces. The named admin and
production roles remain verified in account `552466033756`.

The `exaearn-production-app` stack is `UPDATE_COMPLETE`; the OIDC stack is
`CREATE_COMPLETE`. Host `i-075f69cf84ec5b970` remains running and SSM-online at
`44.193.128.26`, with the existing 60-GiB encrypted data volume, EIP, and EIP
association intact. A stack policy now denies replacement/deletion of those
resources and termination protection is enabled.

The host-side SSM loader completed without returning parameter values. It
wrote `/srv/exaearn/.env.production` with mode `600`; all nine financial,
custody, event-listener, and transaction-execution flags are false, and
signing material is unset. The TLS loader installed the existing
`exaearn/production/cloudflare/origin` bundle. The origin certificate is valid
for `api.exaearn.com`, the certificate/private-key pair matches, and the Origin
Pull CA matches Cloudflare's official published CA. TLS directory/certificate/
key/CA permissions are `0700/0644/0600/0644`. No secret values were displayed
or returned.

Cloudflare Full (strict), Authenticated Origin Pulls, proxied API DNS, and
other records remain unchanged. The edge TLS certificate is valid, but
`https://api.exaearn.com/health` still returns HTTP 521 because no API listener
is deployed. ECR has no production images; no migrations, containers, or
production API traffic have run.
The existing AWS monthly budget alert remains at the user's authorized $220
ceiling. Cost Explorer recorded $31.545942 in unblended charges from Dec 1-15,
including $29.00 AWS Business Support+ and $2.20 tax. Its forecast is
unavailable because the account lacks sufficient history.

The local `.env.production.local` file was not used. It is ignored and
untracked. A variable-name-only inspection found names associated with AWS,
GitHub, Cloudflare, Vercel, blockchain RPC, payment/messaging providers,
Firebase, and wallet/custody signing credentials. No values were read,
displayed, copied, or used. Treat active values as sensitive and rotate them.

The app SSM customer-managed KMS key and encrypted parameters remain in place.
The backup bucket's PostgreSQL prefix retains its 35-day expiration and 7-day
noncurrent-version retention. The role policy now explicitly denies SSM reads
under `/exaearn/production/custody` and allows the exact app path, including
its root. Because both fresh change sets showed replacement of the host and
dependent resources, the IAM policy was updated in place on the existing role
instead of executing either stack change set. The stack template therefore has
expected template drift until the AMI-reference issue is safely reconciled;
AWS drift detection does not support `AWS::IAM::Policy`.

PR #18 was approved and merged to `main` as
`755e9afa3039d8a342d8152b9be30f80b7aa081b`; all seven required checks passed.
Charity-Voting approved workflow run `49652989361`, but it failed in the API
Buildx step because `Dockerfile` was resolved from the repository root instead
of `backend/api-gateway`. PR #20 uses
`backend/api-gateway/Dockerfile.production` and validates both backend build
contexts before building. Required CI for PR #20 passes; its fresh
Charity-Voting review is still requested before merge.

## Repository synchronization and local remediation

- PRs #4 and #12 through #16 are merged to `main`. PR #15 reuses the existing
  backup bucket and exports custody-network outputs; the custody host itself
  is still not defined in CloudFormation.
- PR #16 was approved by Charity-Voting and merged with all reported
  CI/security/Vercel checks successful.
- PR #17 was approved by Charity-Voting and merged on 2026-12-15 as
  `5cb2fa15b748bd2d29b52d35072fbfa7dfdb7778`. All seven required check
  statuses passed.
- PR #18 was approved and merged on 2026-12-15 as
  `755e9afa3039d8a342d8152b9be30f80b7aa081b`; all seven required checks passed
  and `origin/main` was fetched to this commit. Unrelated website/backend edits
  remain unstaged and excluded.
- PR #20 was approved by Charity-Voting and merged on 2026-12-15 as
  `31ae1336b6fbd6efdb785eff2e8ece1b7a9630ea`. It changes the API Buildx
  Dockerfile reference from an ambiguous repository-root `Dockerfile` to
  `backend/api-gateway/Dockerfile.production` and validates API/blockchain
  build context files before Buildx starts. All required backend, container,
  security, workflow, and Vercel checks passed on the merge head.
- The merged template pins the currently running AMI, but the live stack still
  stores the old dynamic reference. Two fresh change sets both marked the host,
  data-volume attachment, and EIP association for replacement. Both were
  deleted without execution. Stack-policy guards deny those replacements and
  deletions; termination protection is enabled. No CloudFormation stack update
  has been executed.
- The separate local `main` branch has an unmerged local-only commit and is
  substantially behind `origin/main`; it was left untouched to preserve that
  work.
- Gitleaks scans were run with full redaction. The history scan found 1,755
  findings, including 311 repeated generic-key matches and 21
  Sendinblue/Brevo-token-rule matches in `.env.example`. A clean tracked-tree
  scan of `HEAD` plus local edits found 29 current matches, mostly in
  documentation, tests, and example files. No secret values were printed.
  Findings outside the known provider URLs still require human triage.

### GitHub workflow and repository settings

- After PR #13 merged, the AWS production configuration validation,
  production smoke-check workflow, and Developer Platform Production Gates
  completed successfully on `main` (`5488955`). PR #14's workflow validation,
  CodeQL, backend, security, container, and Vercel checks also passed before
  merge. These validate workflows; they do not prove an AWS OIDC provider,
  deploy role, or live backend exists.
- Three Dependabot update runs for `ajv`, `diff`, and `uuid` failed. Four
  alerts remain open: `ajv`, `uuid`, `diff`, and `elliptic`.
- The `Production` environment has the required instance ID, backup bucket,
  OIDC role ARN, and PostgreSQL/Redis/Nginx image variables. It has no
  GitHub secrets. `DEPLOY_PRODUCTION=true` is set for the authorized release;
  workflow run `49652989361` is waiting for its required Charity-Voting
  environment approval.
- The production environment is named `Production`. It is restricted to
  protected branches, requires approval from `Charity-Voting`, and does not
  allow administrators to bypass environment protection. The existing main
  ruleset protects `main`.
- The active `ExaEarn Main Branch` ruleset applies to `refs/heads/main`, has
  no bypass actors, requires one approving review and thread resolution, and
  requires the `backend`, `node-realtime`, `security-supply-chain`,
  `container-security`, `workflow-validation`, and `contracts-and-clients`
  checks.
- The protected environment's required deployment variables are configured.
  The API and blockchain ECR repositories remain empty; the manual workflow
  has not started building because its protected environment approval is
  pending.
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

The workflow fixes are included in merged PR #13. The OIDC provider, scoped
production deploy role, and SSM deployment document are now deployed in the
`exaearn-production-github-oidc` stack.

The merged PR #14 aligns the workflow's `Production` environment name with
the OIDC trust subject. The OIDC stack now uses the exact production instance
ARN. PR #16's deployment fixes are merged to `main` as
`5fbc4e8ff0de831a296692d6aa20a91dba1e5eea`.

### Local validation

- The previous PR's actionlint 1.7.12 run passed on its workflow changes.
- `actionlint` was unavailable in the current local execution environment.
  PR #14's workflow validation, CodeQL, backend, security, and container checks
  passed.
- AWS CloudFormation `validate-template` passed for the OIDC template.
- Focused deployment Node tests: 5 passed, 0 failed.
- Production config validation and fixtures: passed.
- Secret-loader Bash syntax check: passed.
- `git diff --check` and the local environment/ref consistency check passed.
- GitHub-hosted CI is configured through the active main ruleset and is
  visible on PR #13; checks are rerun after each update.
- A corrected name-only SSM comparison confirms `BASE_RPC_URL` exists and
  identifies missing names: `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`,
  `REDIS_PASSWORD`, `NODE_SERVICE_SECRET`, `TRUSTED_PROXIES`, `ETH_RPC_URL`,
  `SOL_RPC_URL`, `FINANCIAL_SERVICES_ENABLED`, `STAGING_WORKERS_ENABLED`,
  `BLOCKCHAIN_EVENT_LISTENER_ENABLED`, and
  `BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED`. `_PYTHON_TEST` is retained in
  SSM but excluded from the production environment; repository search found
  no consumer. `BTC_RPC_` is used as a legacy Bitcoin backup alias. The supported-chain
  primary RPC comparison also lacks `ETH_RPC_URL`, `POLYGON_RPC_URL`,
  `SOL_RPC_URL`, `XRP_RPC_URL`, `TRON_RPC_URL`, and `TON_RPC_URL`; available
  names include `BASE_RPC_URL`, `BNB_RPC_URL`, `ARBITRUM_RPC_URL`, and
  `BTC_RPC_URL`. No parameter values were read.
- Local uncommitted changes now map existing RPC aliases to the Node service's
  canonical environment names and pass only RPC settings to that container.
  `BTC_RPC_` is mapped to the Node service's `BTC_RPC_BACKUP` setting.
  `_PYTHON_TEST` remains in SSM but is explicitly excluded from the generated
  runtime environment; no repository consumer was found. Non-secret alias and
  exclusion fixtures passed.
- Git Bash 5.2 syntax checks passed for the production secrets loader and
  provisioning script. Docker Compose v5.8.1 was installed from the verified
  WinGet package; `compose config --quiet --no-env-resolution` passed using
  disposable fixture inputs. This check also caught and fixed Compose
  interpolation of the PHP health-check's `$s` variable.
- Focused blockchain RPC configuration tests: 2 suites, 4 tests passed.
- Both the merged application-host and OIDC CloudFormation templates passed
  `aws cloudformation validate-template`.

## AWS identity and inventory

| Area | Verified result |
|---|---|
| Caller identity | Both profiles verified: `exaearn-admin` is `AWSReservedSSO_ExaEarnAdministrator`; `exaearn-production` is `AWSReservedSSO_ExaEarnProductionDeployer`; account `552466033756` |
| EC2, EBS, snapshots | `i-075f69cf84ec5b970` is online in SSM. The application stack owns its VPC, an Elastic IP, and an attached 60-GiB encrypted data volume; no application data is present |
| VPC/network | The application stack created a dedicated `10.42.0.0/16` VPC and public subnet with an internet route; no NAT gateway or VPC endpoints |
| Security groups | Production inbound TCP 443 is limited to Cloudflare IPv4 ranges; no SSH ingress |
| RDS, ElastiCache, ECS, load balancers | No resources found |
| ECR | API and blockchain repositories exist, use AES256 encryption and scan-on-push; both currently have no images |
| S3 backups | Existing backup bucket is AES256-encrypted, versioned, public-access-blocked, non-public, and has a TLS-only bucket policy. A 35-day `postgres/` lifecycle with 7-day noncurrent-version retention was added; no preexisting objects were under that prefix |
| KMS | Created `alias/exaearn-production-ssm`, a symmetric customer-managed key with automatic rotation. The app role can only decrypt through SSM with `/exaearn/production/app/*` encryption context. It is not a custody signing key |
| Parameter Store | 37 SecureString parameters under `/exaearn/production/app`; the host loader read them without returning values and wrote a mode-600 environment file with 43 lines including aliases. All nine financial/custody/event/worker flags are false and signing material is unset. `TRUSTED_PROXIES` passed the loader's CIDR validation. `_PYTHON_TEST` is retained in SSM and excluded from runtime. `BTC_RPC_` is a recognized legacy Bitcoin backup alias |
| Secrets Manager / SSM managed instances | The host is managed and online. The existing Cloudflare bundle was installed from `exaearn/production/cloudflare/origin`; fields parse, the origin certificate covers `api.exaearn.com`, its private key matches, and the Origin Pull CA matches Cloudflare's official certificate. Modes are `0700/0644/0600/0644`. No secret values were displayed or returned |
| IAM runtime role | `ExaEarnProductionInstanceRole` retains `AmazonSSMManagedInstanceCore`, but its existing `ExaEarnProductionHostRuntimeExtension` policy now explicitly denies all three SSM read actions on the custody root/descendants and allows `GetParametersByPath` on the app root/descendants. Live principal simulations confirm the app path is allowed and custody is explicitly denied. Other non-custody namespaces remain permitted by the AWS-managed policy. The role policy was updated in place; the CloudFormation template remains stale and requires drift reconciliation |
| OIDC | The IAM provider and scoped deploy role are deployed in `exaearn-production-github-oidc`; role access is restricted to the production host and deploy document |
| CloudTrail | No trails returned |
| CloudWatch | The host agent is active; the application stack has a 14-day log group and CPU, memory, and disk alarms |
| DNS, certificates, deployment stacks | Cloudflare zone active; `api.exaearn.com` remains proxied to `44.193.128.26`. Full (strict) and Authenticated Origin Pulls remain enabled; no DNS/TLS setting was changed. Five Vercel-target CNAMEs remain DNS-only and three MX records are unchanged. No Route 53 hosted zone or ACM certificate. Application and OIDC stacks are `UPDATE_COMPLETE`/`CREATE_COMPLETE` |
| Backup service | Application stack has a retained backup vault, daily EBS backup plan, and selection |
| Budget / cost | Agreed initial infrastructure budget is `$50-$80/month`, with no new chargeable resources authorized. Earlier $220 planning was superseded. Dec 1-15 unblended actual: `$31.545942` (`$31.546` rounded). Cost Explorer forecast is unavailable due insufficient history |
| December cost drivers | `$29.00` AWS Business Support+, `$2.20` tax, `$0.2448` EC2 compute, `$0.0252` VPC, and small KMS, S3, Payment Cryptography, and Secrets Manager charges |
| Resources changed | Existing stack now has a protective stack policy and termination protection; the existing role policy and host-side `.env.production`/TLS files were updated in place. No new AWS resources, Cloudflare configuration changes, application images, containers, migrations, or production API traffic |

### AWS identity, role scope, and remaining deployment blockers

The administrator profile verified the live application and OIDC stacks.
The production profile remains the least-privileged deployment identity.

`ExaEarnProductionInstanceRole` retains `AmazonSSMManagedInstanceCore`, whose
global SSM read grants are overridden for custody by the explicit deny now
installed in `ExaEarnProductionHostRuntimeExtension`. Live simulation confirms
the app root/child paths are allowed and custody root/child reads are
`explicitDeny` for `GetParameter`, `GetParameters`, and `GetParametersByPath`.
The app-path loader then succeeded on the host. Reads in other non-custody
namespaces remain permitted by the AWS-managed policy; that separate scope was
not broadened or changed.

The merged main template includes the corrected policy and pins the running
AMI, but CloudFormation's deployed template still has the old dynamic AMI
reference. A fresh change set using the pinned AMI marked
`ProductionInstance`, `ProductionDataVolumeAttachment`, and
`ProductionElasticIpAssociation` as conditional replacements. A second
change set retaining the old dynamic reference marked those same resources
for replacement. Both were deleted without execution. A stack policy now
allows ordinary updates elsewhere while denying `Update:Replace` and
`Update:Delete` on the instance, data volume, attachment, EIP, and EIP
association; termination protection is enabled. The approved IAM policy was
therefore applied directly to the existing role in place. This leaves
template drift to reconcile; AWS drift detection does not support this
`AWS::IAM::Policy` resource. All existing physical IDs remain preserved.

The OIDC stack uses the current host ARN and has the `ExaEarnProductionDeploy`
SSM document. Revalidate/update the OIDC trust and GitHub instance variable if
the host is ever replaced.

```powershell
aws sts get-caller-identity --profile exaearn-admin --region us-east-1
aws sts get-caller-identity --profile exaearn-production --region us-east-1
```

Do not grant the GitHub OIDC deployment role access to SSM parameter values,
KMS decryption, custody functions, or broad IAM administration. Create that
role only after the production host and its exact ARN are approved and
available.

## Exposed provider credentials and remediation

The history scan found credential-shaped RPC/WebSocket URLs and
Sendinblue/Brevo API-token-rule matches in tracked files and earlier commits.
PR #13 is merged, but a reviewed history rewrite has not been approved or
performed; values may remain in remote Git history.

The affected provider names are **Alchemy, Chainstack, dRPC, ValidationCloud,
Dwellir, and Brevo/Sendinblue**. A variable-name-only inspection of the
ignored, untracked `.env.production.local` also found names associated with
AWS access, GitHub, Cloudflare, Vercel, Helius, DataWallet, Tron/TON/XRP RPC,
Flutterwave, Nomba, Infinihash, Postmark, Resend, Twilio, Firebase, and
wallet/custody signing. Values were not inspected, verified, or used. Revoke
and rotate any active credentials from that file and investigate usage,
quotas, and billing. Secret values are intentionally not reproduced here.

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

### Cost optimization review for the agreed $50-$80 monthly initial budget

No chargeable resource was changed during this deployment. The current
`m7g.large` host is sized for the commercial application baseline, but the
observed load must be measured before a size change is approved. The following
safe optimization model does not remove features or weaken custody isolation:

- Retain the existing `m7g.large` for the initial release; it is already
  provisioned and already has an attached encrypted 60-GiB data volume.
- Add no PrivateLink endpoints, no custody host, no VPC custody network, no
  custody KMS key, no managed database, and no managed Redis while the $50-$80
  budget remains initial and low-volume.
- Keep application containers, Redis, PostgreSQL, and backups on the existing
  host. PostgreSQL and Redis remain private Docker-network services.
- Keep the custody signer outside the application trust boundary until its
  separate readiness review, independent audit, and dedicated resources are
  approved. Do not merge custody keys or signing permissions into the
  application role.
- Add an ECR lifecycle policy only after the first successful publication,
  retaining a short named set of immutable releases for rollback.
- Reconcile AWS support tier only after incident-response requirements are
  reviewed. The current $29 Business Support charge is a major cost and
  support coverage must not be reduced solely to reach a numerical target.
- Defer the eight planned PrivateLink endpoints ($58.40/month). They are not
  required for the single-host application baseline and their future need
  should be reassessed before custody deployment.
- Do not downsize to a smaller host without load, memory, PostgreSQL, Redis,
  and migration tests. An eventual `m7g.medium` (about 4 GiB) is a research
  target only and would need explicit authorization and a measured rollback
  plan.

An initial secure target estimate is therefore $50-$80 for the existing host,
encrypted volume, backup and logging allowances, app SSM KMS, ECR, small usage
reserve, and applicable tax/support mix. The exact support-tier charge must be
recalculated; $50-$80 is not achievable as an unconditional promise without
traffic, support, and backup-growth assumptions. It remains below the earlier
$220 estimate because custody infrastructure and PrivateLink are intentionally
deferred, not because commercial features or security boundaries are removed.

The application backend and custody service must be separate trust boundaries.
The application role must not have `kms:Sign`, wallet-key access, or a route to
unrestricted signing. Custody must have no public IP, accept only narrowly
authorized private mTLS traffic, use an independent role and audit trail, and
fail closed on invalid transaction policy. Use SSM (no public SSH), encrypted
EBS and backups, scoped secrets, CloudTrail, CloudWatch, and a verified
emergency suspension path.

The detailed current estimate is maintained in
[COST_ESTIMATE.md](infrastructure/aws-production/COST_ESTIMATE.md). The full
build projection is **$212.94/month**, about $7.06 below the approved $220
ceiling. It includes prospective custody infrastructure and endpoints that
are not deployed. The current app-only conservative run rate is approximately
**$128.73/month**, based on $31.55 in observed account charges, estimated tax,
and a 10% usage reserve.

The estimate includes an `m7g.large` application host, a provisional
`t4g.small` custody host, eight one-AZ interface endpoints, KMS keys, and
allowances for storage, backups, ECR, and monitoring. Custody host sizing and
architecture remain unvalidated; root-volume, tax, traffic, endpoint data,
backup, and log costs could increase the total. The estimate is not a quote or
a hard spending cap. Recalculate before adding further chargeable resources,
and do not proceed if the updated forecast exceeds $220.

AWS pricing references: [EC2](https://aws.amazon.com/ec2/pricing/on-demand/),
[EBS](https://aws.amazon.com/ebs/pricing/),
[PrivateLink](https://aws.amazon.com/privatelink/pricing/),
[VPC](https://aws.amazon.com/vpc/pricing/), and
[KMS](https://aws.amazon.com/kms/pricing/). Costs must be rebuilt in the
AWS Pricing Calculator after the account inventory and usage assumptions are
verified.

**Budget decision:** Current AWS Price List rates are $0.0816/hour for
`m7g.large` and $0.0168/hour for `t4g.small`. The two-host floor is
approximately $117.21/month, including the updated app host, one app SSM CMK,
the custody host, three SSM endpoints, one prospective custody KMS key, and
backup/log allowances. Four ECR/CloudWatch endpoints add $29.20/month and a
private KMS endpoint for a KMS-backed custody service adds $7.30/month
(eight endpoints total at $0.01/hour in one AZ). Estimated infrastructure is
$154.35/month before usage and tax. With $31.546 current account charges,
approximately $11.60 tax at the observed 7.52% rate, and a 10% variable
reserve of $15.44, the conservative low-volume total is **$212.94/month**,
about **$7.06 below** the $220 ceiling. The underlying estimate is $212.19;
a $0.75 contingency is included for a possible omitted custody root volume.
Endpoint processing is $0.01/GB.
The custody stack is not implemented or priced from a validated template;
actual tax, root-volume sizing, data transfer, backup growth and logs may
change the estimate. Cost Explorer cannot forecast; do not create further
chargeable infrastructure if an updated estimate would exceed $220.

The existing monthly budget alert was updated to $220 and verified. A budget
is a notification, not a hard spend cap. The lower two-Lightsail-host proposal
is not an acceptable shortcut: its private SSM, mTLS, KMS, IAM-role and VPC
connectivity have not been verified.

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

## Execution status and remaining blockers

- **Provisioned:** `exaearn-production-app` is `UPDATE_COMPLETE` and
  `exaearn-production-github-oidc` is `CREATE_COMPLETE`. The existing host is
  SSM-online with Docker, checksum-verified Compose v5.8.1, CloudWatch agent,
  and the mounted encrypted 60-GiB volume. The host, volume, attachment, EIP,
  and association physical IDs remain unchanged.
- **Runtime configuration:** The host loader succeeded without displaying
  values. `/srv/exaearn/.env.production` has mode `600`; all nine financial,
  custody, event, and transaction execution flags are false, and signing
  material is unset. TLS hostname, expiration, key match, official AOP CA, and
  file permissions were verified.
- **CloudFormation blocker:** The two inspected change sets both proposed
  replacing the instance and its dependent attachment/EIP association because
  the deployed dynamic AMI reference resolves differently from the running
  host. Neither was executed. Stack-policy guards deny replacement/deletion
  for all five requested resources, and stack termination protection is
  enabled. The approved IAM fix was applied in place to the existing role. The
  live policy now differs from the deployed stack template; AWS drift detection
  does not support `AWS::IAM::Policy`. A separately reviewed reconciliation
  plan must avoid replacing existing resources.
- **Deployment approval:** PR #18 is merged to `main` as
  `755e9afa3039d8a342d8152b9be30f80b7aa081b`; all seven required checks passed.
  Charity-Voting approved the original run `49652989361`, but that run failed
  because Buildx could not find the API Gateway Dockerfile. PR #20 fixed the
  repository-relative Dockerfile path and was approved and merged as
  `31ae1336b6fbd6efdb785eff2e8ece1b7a9630ea`. Corrected workflow run
  `49666347466` is waiting for fresh protected `Production` environment
  approval (`can_admins_bypass=false`) from Charity-Voting. No production build,
  scan, ECR push, SSM deployment, or migration has started; the API and
  blockchain ECR repositories remain empty.
- **API and frontend verification:** `https://api.exaearn.com/health` still
  returns HTTP 521. No API container is deployed, so application health and
  frontend-to-backend/CORS tests remain outstanding.
- **Cloudflare:** Full (strict), Authenticated Origin Pulls, proxied API DNS,
  and unrelated DNS records were preserved. No Cloudflare settings were
  changed during this execution.
- **RPC configuration:** SSM metadata lacks `ETH_RPC_URL` and `SOL_RPC_URL`.
  The local loader no longer requires those chain endpoints for the initial
  release, with event listening and transaction execution disabled. Other
  missing chain integrations remain disabled as requested. The host loader
  read parameter values without displaying or returning them.
- **Custody blocker:** No custody EC2 CloudFormation template or separate
  deployment role exists. Do not expose custody publicly or deploy a substitute
  architecture; signing and financial flags remain disabled.
- Cost Explorer actual unblended charges were `$31.545942` (`$31.546` rounded)
  for Dec 1-15. The full-build projection is **$212.94/month**, including
  prospective custody resources and eight endpoints; the app-only estimate is
  approximately
  **$128.73/month** because those items are not deployed. This lower baseline
  reflects staged, not removed, commercial scope; no feature should be removed
  to meet the estimate. No additional chargeable resources were provisioned.
  No ECR lifecycle policy exists yet; after the first immutable images are
  published, a retention policy can be evaluated while preserving a defined
  rollback window. Support-plan savings and host downsizing are not recommended
  without incident-response and load-test reviews. Costs remain estimates, not
  a hard cap; AWS Budgets is an alert, not a spending limit.
- Do not enable customer funds, signing, deposits, withdrawals, or other
  real-money operations until independent custody validation passes.
