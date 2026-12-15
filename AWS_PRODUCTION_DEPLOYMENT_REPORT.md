# ExaEarn AWS Production Deployment Report

**Assessment updated:** 2026-12-15
**Status:** Application and OIDC infrastructure are provisioned; Cloudflare DNS and TLS controls are configured; release is held until the IAM fix can be applied without replacing production resources
**Region:** `us-east-1`
**Production API:** `https://api.exaearn.com` — not verified
**Latest approved main:** `5cb2fa15b748bd2d29b52d35072fbfa7dfdb7778`

## Executive summary

Both IAM Identity Center profiles were reverified in this execution in account
`552466033756`, region `us-east-1`: `exaearn-admin` assumes
`AWSReservedSSO_ExaEarnAdministrator`, and `exaearn-production` assumes
`AWSReservedSSO_ExaEarnProductionDeployer`. The administrator profile completed
the account inventory and narrowed the production instance role's SSM access
to the application namespace. The named admin and production roles remain
verified in account `552466033756`.

The latest live checks found `exaearn-production-app` and
`exaearn-production-github-oidc` in `CREATE_COMPLETE`. The production host
`i-075f69cf84ec5b970` is online in SSM with the existing backup bucket and
Elastic IP. Its security group allows inbound HTTPS only from the reviewed
Cloudflare IPv4 ranges. The first-boot script failed because Amazon Linux 2023
does not provide `docker-compose-plugin`; the template was corrected and the
idle host was repaired in place. Docker, pinned Compose v5.8.1, the CloudWatch
agent, and the mounted 60-GiB data volume are now healthy.

No application containers or production environment file are present. ECR
repositories remain empty; no migrations or production API traffic have run.
The Cloudflare TLS secret was normalized in a new Secrets Manager version
with the user's authorization. All three PEM fields parse; the origin
certificate is currently valid, covers `api.exaearn.com`, and matches its
private key. The Origin Pull CA matches Cloudflare's official certificate, and
the bundle is installed on the host with restricted permissions. The Cloudflare
token was validated without displaying it. Full (strict) was already active;
Authenticated Origin Pulls is now enabled. A proxied `api` A record targets
`44.193.128.26`, and public DNS resolves to Cloudflare edge addresses. Five
Vercel-target CNAMEs remain DNS-only, all three MX records are preserved, and
no unrelated DNS records changed. Client-to-edge TLS is valid; Cloudflare
currently returns HTTP 521 because the application listener is not deployed.
The existing AWS monthly budget alert remains at the user's authorized $220
ceiling. Cost Explorer recorded $31.546 in unblended charges from Dec 1-15,
including $29.00 AWS Business Support+ and $2.20 tax. Its forecast is
unavailable because the account lacks sufficient history.

The local `.env.production.local` file was not used. It is ignored and
untracked. A variable-name-only inspection found names associated with AWS,
GitHub, Cloudflare, Vercel, blockchain RPC, payment/messaging providers,
Firebase, and wallet/custody signing credentials. No values were read,
displayed, copied, or used. Treat active values as sensitive and rotate them.

One SSM-only customer-managed KMS key (estimated $1/month) and internal
SecureString settings remain scoped to the application namespace. The existing
backup bucket's PostgreSQL prefix has 35-day expiration and 7-day
noncurrent-version retention. No Parameter Store values were read or displayed.
The TLS secret was processed host-side without logging or returning its
contents. All nine financial/custody safety flags remain disabled.
PR #17 is merged and required checks pass, but its IAM update has not yet been
applied. A CloudFormation change set based on the merged template proposed
replacing the running host, its data-volume attachment, and Elastic IP
association because the unpinned Amazon Linux "latest" reference now resolves
to a different AMI. That change set was deleted without execution. A reviewed
source change is needed to pin the existing host image and safely update the
IAM policy. PR #18 contains the AMI pin; all seven required CI checks pass, but
the protected Charity-Voting review is still required. No production resource
or policy has been changed.

## Repository synchronization and local remediation

- PRs #4 and #12 through #16 are merged to `main`. PR #15 reuses the existing
  backup bucket and exports custody-network outputs; the custody host itself
  is still not defined in CloudFormation.
- PR #16 was approved by Charity-Voting and merged with all reported
  CI/security/Vercel checks successful.
- PR #17 was approved by Charity-Voting and merged on 2026-12-15 as
  `5cb2fa15b748bd2d29b52d35072fbfa7dfdb7778`. All seven required check
  statuses passed. `origin/main` is at this merge commit.
- PR #17's template update is not applied. The first change set attempted host
  and attachment replacements due to the refreshed dynamic AMI reference;
  it was deleted without execution. PR #18 pins the AMI already running, and
  its proposed stack update must still guard against replacement of the
  instance, volume attachment, and Elastic IP association. Unrelated website
  edits remain unstaged and excluded.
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
  GitHub secrets. `DEPLOY_PRODUCTION` remains unset, keeping the manual deploy
  gate closed until the IAM permission fix is approved and applied.
- The production environment is named `Production`. It is restricted to
  protected branches, requires approval from `Charity-Voting`, and does not
  allow administrators to bypass environment protection. The existing main
  ruleset protects `main`.
- The active `ExaEarn Main Branch` ruleset applies to `refs/heads/main`, has
  no bypass actors, requires one approving review and thread resolution, and
  requires the `backend`, `node-realtime`, `security-supply-chain`,
  `container-security`, `workflow-validation`, and `contracts-and-clients`
  checks.
- The protected environment's required deployment variables are configured;
  the deploy gate `DEPLOY_PRODUCTION=true` is intentionally not set yet. The
  API and blockchain ECR repositories are empty, but the manual workflow builds
  and publishes those images after authorization and scanning.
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
| Parameter Store | 37 SecureString parameters under `/exaearn/production/app`; values were checked programmatically but not printed. Required application settings are present; all nine financial/custody/event/worker flags are false and no signing material is configured. Trusted proxy CIDRs match Cloudflare's published ranges. RPC primaries remain incomplete. `_PYTHON_TEST` is retained in SSM and excluded from the runtime environment. `BTC_RPC_` is a recognized legacy Bitcoin backup alias |
| Secrets Manager / SSM managed instances | The host is managed and online. Cloudflare secret `exaearn/production/cloudflare/origin` has a normalized current version. All three PEM fields validate; the bundle is installed under `/srv/exaearn/tls` with directory/certificate/key/CA modes `0700/0644/0600/0644`. No secret values were displayed or returned |
| IAM runtime role | `ExaEarnProductionInstanceRole` is attached to the host with `AmazonSSMManagedInstanceCore`, which grants global `GetParameter`/`GetParameters` reads. Principal simulation confirms the current role can read `/exaearn/production/custody`; the exact app-parent `GetParametersByPath` call is denied. Combined proposed-policy simulation passes with explicit custody denial and app-path access. Other non-custody namespaces remain permitted by the AWS-managed policy; no update is applied |
| OIDC | The IAM provider and scoped deploy role are deployed in `exaearn-production-github-oidc`; role access is restricted to the production host and deploy document |
| CloudTrail | No trails returned |
| CloudWatch | The host agent is active; the application stack has a 14-day log group and CPU, memory, and disk alarms |
| DNS, certificates, deployment stacks | Cloudflare zone active; `api.exaearn.com` has proxied A `44.193.128.26` and resolves to Cloudflare edge addresses. Full (strict) is active; Authenticated Origin Pulls is enabled. Five Vercel-target CNAMEs remain DNS-only and three MX records are unchanged. No Route 53 hosted zone or ACM certificate. Application and OIDC stacks are `UPDATE_COMPLETE`/`CREATE_COMPLETE` |
| Backup service | Application stack has a retained backup vault, daily EBS backup plan, and selection |
| Budget / cost | User authorized `$220/month`; existing account budget is `$220`, with 85%/100% actual and 100% forecast alerts. Dec 1-15 unblended actual: `$31.546`. Cost Explorer forecast unavailable due insufficient history |
| December cost drivers | `$29.00` AWS Business Support+, `$2.20` tax, `$0.2448` EC2 compute, `$0.0252` VPC, and small KMS, S3, Payment Cryptography, and Secrets Manager charges |
| Resources changed | Existing TLS secret version normalized; origin TLS installed; Cloudflare AOP enabled and only the API A record created. Existing AWS resources reused. No application images, containers, migrations, or production API traffic |

### AWS identity, role scope, and remaining deployment blockers

The administrator profile verified the live application and OIDC stacks.
The production profile remains the least-privileged deployment identity.

The live `ExaEarnProductionInstanceRole` has the AWS-managed
`AmazonSSMManagedInstanceCore` policy, whose global `ssm:GetParameter` and
`ssm:GetParameters` grants allow reads from any SSM parameter, including
`/exaearn/production/custody`. Principal-level simulation confirmed this
effective access. The current scoped inline policy allows reads under
`/exaearn/production/app/*`, but the loader's `GetParametersByPath` request on
the exact parent `/exaearn/production/app` remains denied.

The proposed CloudFormation update adds an explicit deny for
`GetParameter`, `GetParameters`, and `GetParametersByPath` on the custody
namespace, overriding the AWS-managed allow, and grants the loader's path
action on the app parent and descendants. A combined custom-policy simulation
with the current AWS-managed policy confirmed app parent/child path access,
explicit denial for the custody root and child, and no recursive access on
the `/exaearn/production` parent. Direct reads of other non-custody namespaces
remain allowed by the AWS-managed policy; its scope is retained to avoid
unvalidated changes to SSM Agent behavior. The current inventory has 37
parameters, all under `/exaearn/production/app`, with none under custody or
other namespaces. The live role is unchanged. PR #17 is merged; the follow-up
AMI pin must also pass protected review before updating the existing stack.

The first change-set preview also attempted to replace the host because the
unversioned Amazon Linux latest-AMI reference now resolves to a newer AMI than
the running instance. No change set was executed. A static pin to the
currently running AMI still produces a conditional replacement preview because
of that old dynamic reference. Before execution, protect the existing
instance, volume attachment, and Elastic IP association from replacement and
verify their physical IDs remain unchanged.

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
  `exaearn-production-github-oidc` is `CREATE_COMPLETE`. The production host is
  SSM-online. Docker and the checksum-verified Compose v5.8.1 plugin are
  installed; the CloudWatch agent is active; the blank production data volume
  is formatted and mounted at `/srv/exaearn`.
- **Not deployed:** No production env file, application containers, ECR images,
  migrations, or healthy API service. Cloudflare DNS is configured and public
  edge TLS is valid, but the origin returns HTTP 521 until the application is
  deployed. No custody host, signing key, or financial operation was enabled.
- **AWS access:** The `exaearn-admin` and `exaearn-production` profiles were
  previously verified in the correct account. Continue specifying named
  profiles explicitly.
- **TLS:** Resolved. With user authorization, a new version of
  `exaearn/production/cloudflare/origin` was created with standard PEM line
  wrapping while preserving the certificate and key bytes. The current secret
  version passes PEM parsing, validity-date, hostname, private-key match, and
  official Origin Pull CA comparison. The existing loader installed the bundle
  to `/srv/exaearn/tls`; modes are `0700/0644/0600/0644`. No secret values were
  displayed or returned.
- **Cloudflare:** Resolved. The scoped token authenticated to the active
  `exaearn.com` zone. Full (strict) was already active; Authenticated Origin
  Pulls is enabled. A single proxied `api` A record points to `44.193.128.26`.
  Public DNS resolves to Cloudflare edge IPs and the client-to-edge TLS
  certificate validates. Five Vercel-target CNAMEs remained DNS-only, three MX
  records were preserved, and all other DNS records were unchanged. The edge
  currently returns HTTP 521 because the origin application is not deployed.
- **SSM deployment blocker:** The instance role's `ssm:GetParametersByPath`
  permission covers `/exaearn/production/app/*` but not the exact path passed
  by the loader, `/exaearn/production/app`; the live call is denied. In
  addition, `AmazonSSMManagedInstanceCore` currently allows direct reads from
  `/exaearn/production/custody`. The source fix adds an explicit deny for
  custody reads and the exact app-path permission. The combined-policy
  simulation passes, but the source change is not yet merged or applied. Do
  not start the production workflow until it has protected approval and the
  existing stack update is verified.
- **Deployment gate:** `DEPLOY_PRODUCTION` remains unset. The Production
  environment's instance, role, backup, and image variables exist. The
  workflow will build and scan API/blockchain images when released; the ECR
  repositories are currently empty.
- **Source gate:** PR #17 is approved and merged to `main` as
  `5cb2fa15b748bd2d29b52d35072fbfa7dfdb7778`; all seven required CI checks
  passed. Its stack update remains pending because the change set proposed
  replacing the current host due to the dynamic AMI reference.
- **RPC configuration:** SSM metadata lacks `ETH_RPC_URL` and `SOL_RPC_URL`.
  The local loader no longer requires those chain endpoints for the initial
  release, with event listening and transaction execution disabled. Other
  missing chain integrations remain disabled as requested. No parameter
  values were read.
- **Custody blocker:** No custody EC2 CloudFormation template or separate
  deployment role exists. Do not expose custody publicly or deploy a substitute
  architecture; signing and financial flags remain disabled.
- Cost Explorer actual unblended charges were `$31.546` for Dec 1-15. The
  full-build projection is **$212.94/month**, including prospective custody
  resources and eight endpoints; the app-only estimate is approximately
  **$128.73/month** because those items are not deployed. Deferring them avoids
  `$71.66/month` in planned costs while preserving current functionality.
  Support-plan savings and host downsizing are not recommended without
  incident-response and load-test reviews. Costs remain estimates, not a hard
  cap; AWS Budgets is an alert, not a spending limit.
- Do not enable customer funds, signing, deposits, withdrawals, or other
  real-money operations until independent custody validation passes.
