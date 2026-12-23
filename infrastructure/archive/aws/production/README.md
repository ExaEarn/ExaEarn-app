# ExaEarn AWS commercial-launch infrastructure baseline

**Archived design and historical readiness record.** This is not the active
production configuration. Use the Hetzner transition plan for current
repository intent; live AWS resources and costs are unverified.

This is the production deployment design and current readiness record. The
application host and GitHub OIDC deployment role are provisioned; Docker,
Compose, the CloudWatch agent, and the data volume are ready. No application
containers, images, migrations, or customer traffic are deployed. Custody
remains a separate, unimplemented boundary.

## Approved cost and feasibility

The approved monthly ceiling is **$220**, including observed existing account
charges. The current conservative low-volume estimate is **$212.57/month**;
see [COST_ESTIMATE.md](./COST_ESTIMATE.md). This is provisional, not a quote
or hard spend cap, and depends on an unvalidated custody-host estimate.

AWS Basic Support is retained at no extra account-plan charge.

| Candidate | RAM | On-demand EC2 estimate | Assessment |
|---|---:|---:|---|
| `m7g.large` | 8 GiB | $59.57/month | Application-host estimate; capacity requires workload validation |
| `t4g.small` | 2 GiB | $12.26/month | Provisional custody-host cost only; capacity and signing design are unvalidated |
| `t4g.xlarge` | 16 GiB | about $98.11/month | Burstable; unsuitable for steady financial/WebSocket workloads |
| `m7g.xlarge` | 16 GiB | about $124.40/month | Candidate larger application host |
| `m7g.2xlarge` | 32 GiB | about $248.80/month | Candidate after sustained load growth |

The `m7g.large` is the only stable 8 GiB budget match. It is not a promise of
safe commercial capacity: representative load testing and restore testing are
mandatory before customer traffic.

The existing Kubernetes manifests declare peak limits of roughly 19.5 vCPU and
19.75 GiB, well above this single-host baseline. The Compose resource limits
are intentionally capped to fit the budget, so this is not evidence that the
full existing workload or any customer count is supported. Keep customer
traffic, financial workers, custody, and blockchain execution disabled until
production-shaped load, restore, and feature-level safety tests pass.

Do not treat the instance-price comparison as proof that the full feature set
or custody workload fits. Recompute the full architecture cost before adding
chargeable resources; do not use Spot capacity for PostgreSQL, Redis or
custody-bearing workloads.

## Commercial service model

The host runs the complete backend feature set as Docker containers:

- Laravel API Gateway
- PostgreSQL
- Redis
- Node blockchain/realtime service
- Laravel queue workers
- Laravel scheduler
- Nginx/Cloudflare origin
- WebSocket/realtime gateways
- Backups and monitoring agents

Frontend applications remain deployed in their existing platforms:

- Corporate website
- Exchange web app
- Admin dashboard
- Developer platform
- Listing platform
- ExaLaunch platform
- Mobile API connectivity

Public edge traffic uses `api.exaearn.com` through Cloudflare. Cloudflare
Authenticated Origin Pull is required. Direct origin access is not an accepted
deployment model.

## Itemized budget estimate

The [current cost estimate](./COST_ESTIMATE.md) includes the application and
provisional custody hosts, eight private interface endpoints, KMS keys,
storage/backup/monitoring allowance, current account charges, estimated tax,
and a usage reserve. It projects **$212.57/month** against the approved
**$220** ceiling. The custody design and its host sizing are not validated;
recalculate from the completed templates before adding further chargeable
resources.

Price references:

- [EC2 pricing](https://aws.amazon.com/ec2/pricing/on-demand/)
- [EBS pricing](https://aws.amazon.com/ebs/pricing/)
- [Public IPv4/VPC pricing](https://aws.amazon.com/vpc/pricing/)
- [AWS Backup pricing](https://aws.amazon.com/backup/pricing/)
- [CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/)
- [S3 pricing](https://aws.amazon.com/s3/pricing/)
- [ECR pricing](https://aws.amazon.com/ecr/pricing/)
- [AWS Budgets](https://aws.amazon.com/aws-cost-management/aws-budgets/)
- [AWS Pricing Calculator](https://calculator.aws/)

AWS Price List rates were checked on 2026-12-15. Public offer indexes,
Reserved Instance/Savings Plan discounts, account invoices, taxes, and actual
usage can change estimates. Do not provision additional chargeable resources
if the updated projected total exceeds the approved ceiling.

## Architecture

- One ARM64 `m7g.large` EC2 host in one Availability Zone
- Docker Compose is installed as the pinned ARM64 v5.8.1 plugin and
  SHA-256 verified during host bootstrap
- 30 GiB encrypted gp3 root volume
- 60 GiB encrypted gp3 data volume
- Docker data root on the data volume
- PostgreSQL and Redis on private Docker networks
- Laravel API as PHP-FPM behind Nginx
- Queue workers and scheduler behind approved Docker profiles
- Node blockchain/realtime service behind an internal-only profile
- Public TCP 443 only
- No SSH ingress
- SSM Session Manager administration
- IMDSv2 required
- No NAT Gateway
- No public ALB or RDS/ElastiCache in this budget baseline

This is a launch-preparation architecture, not high availability. It provides
one application host and one database stateful domain. It does not provide
cross-AZ failover. Database and volume backups reduce recovery loss but do not
prevent a host/AZ outage.

The single-host stack requires `BackupBucketName` and reuses the approved
existing backup bucket; it does not create a second bucket. Verify the selected
bucket's encryption, versioning, public-access block, policy, and lifecycle
before deployment. The stack exports its VPC, application subnet, and
application security-group IDs for a separately reviewed private custody
stack.

## Secure Docker deployment

1. GitHub Actions assumes a dedicated AWS IAM role through OIDC.
2. CI builds ARM64 API, blockchain, and patched PostgreSQL images.
3. CI validates tests, dependency audits and container scans; the production
   workflow rescans all five exact image digests and blocks HIGH/CRITICAL
   findings, including unfixed findings, before calling SSM.
4. CI publishes immutable digests to approved ECR repositories.
5. An approved deployer pulls digests through ECR on the host.
6. Docker Compose deploy validates migration, health and rollback state.
7. Queue and scheduler services use explicit approval profiles.
8. Blockchain financial execution remains disabled until a separate approval.

The SSM loader preserves Laravel-facing RPC keys and supplies the Node service's
canonical names for the existing aliases (`ETH` to `ETHEREUM`, `BNB` to `BSC`,
`BTC` to `BITCOIN`, `BTC_RPC_` to `BTC_RPC_BACKUP`, `SOL` to `SOLANA`, and
`XRP` to `XRPL`). The known `_PYTHON_TEST` parameter is retained in SSM but
excluded from the production environment because it is not a valid environment
key. Compose passes only the RPC settings needed by the blockchain service; it
does not expose the full application environment to that container. Missing
provider settings remain unconfigured and must be securely supplied before
their chain integrations are validated or enabled.

Before enabling the manual production workflow, configure the GitHub
`Production` environment to allow only `main` and require an authorized reviewer.
Set the repository variables `AWS_PRODUCTION_INSTANCE_ID`,
`AWS_PRODUCTION_BACKUP_BUCKET`, `AWS_PRODUCTION_DEPLOY_ROLE_ARN`,
`AWS_PRODUCTION_POSTGRES_IMAGE`, and `AWS_PRODUCTION_NGINX_IMAGE`. The
PostgreSQL and Nginx service image values must be reviewed, scanned, and pinned
by SHA-256 digest. Redis is rebuilt from its pinned Alpine base, upgraded, published
to the dedicated immutable ECR repository, and deployed by digest.

The PostgreSQL candidate image is defined in `Dockerfile.postgres`. Its PR
security workflow rebuilds the upstream `gosu` binary with a pinned Go 1.27.5
toolchain and scans the ARM64 image for HIGH and CRITICAL findings without
publishing it. The separate `cloudformation/postgres-ecr.yaml` template defines
the dedicated production repository and scoped publisher/host-pull policies.
After that stack is separately approved and applied, the protected production
workflow builds the image from the digest-pinned
`AWS_PRODUCTION_POSTGRES_IMAGE` base, publishes it to the dedicated ECR
repository, scans the published digest, and passes only that digest to SSM.
The base-image variable is not deployed directly.

The ECR repository retains the 30 newest tagged images for rollback and expires
untagged images after 14 days. A failed build or HIGH/CRITICAL scan blocks the
SSM deployment step. Runtime rollback is not automatic: use a separately
reviewed deployment of a retained immutable image digest, and do not reverse
database migrations automatically. The deployment script creates a verified
pre-migration backup before applying migrations.

Keep the environment variable `DEPLOY_PRODUCTION` unset or `false` until a
separate production approval authorizes deployment. The protected host must
have reviewed Cloudflare proxy ranges (set `TRUSTED_PROXIES` in the approved SSM
parameters before deployment) and the origin TLS bundle in the approved
Secrets Manager secret. The instance role permits `GetParametersByPath` only
for `/exaearn/production/app` and its descendants after the reviewed stack
update is applied. The deployment document loads that namespace to a mode-600
environment file immediately before deployment; values are not printed.
Workflow dispatch does not provision AWS resources, configure those
protections, or enable financial operations. The updated template explicitly
denies SSM parameter reads from `/exaearn/production/custody`, overriding the
broader read grant in the AWS-managed SSM core policy.
Secret provisioning requires an existing approved customer-managed KMS key
and the matching scoped instance-role policy; the template does not create
that key. The deployed role still needs the reviewed stack update before this
parent-path permission takes effect.
The host AMI is pinned to the image already running in production. Change its
AMI ID only through a reviewed replacement plan for the instance, volume
attachment, and Elastic IP association.

No static AWS access key is stored in GitHub or on the host. The deployment
role is limited to the ECR repositories and the approved SSM parameters. No
rollback workflow reverses migrations automatically.

## Cloudflare and `api.exaearn.com`

Cloudflare is the public edge. Configure:

- `api.exaearn.com` to the approved Elastic IP
- Proxied DNS record
- Authenticated Origin Pull
- Origin certificate only, never private origin CA
- Strict TLS validation
- Verified Cloudflare IP ranges as trusted proxies
- TLS minimum 1.2
- DNS and origin changes through separate approval

Nginx must reject non-Cloudflare clients at the application layer and require
the configured origin client certificate. The EC2 security group cannot rely on
hard-coded Cloudflare CIDRs because the range can change.

## Backups, monitoring and recovery

- PostgreSQL logical dump daily to encrypted S3
- PostgreSQL dump lifecycle of 35 days
- AWS Backup daily incremental EBS snapshots
- Snapshot retention of 35 days
- CloudWatch CPU, memory, disk and Docker/container health metrics
- CloudWatch log retention of 14 days
- SNS budget and host alerts
- AWS Basic Support
- Weekly automated restore validation after implementation
- Quarterly full restore drill

RPO target: 24 hours for logical database dumps, with snapshot verification
required. RTO is not established until restore drills run on a replacement host.

## Budget alerts

The existing monthly AWS budget alert is set to **$220**. Confirm notification
recipients and actual/forecasted alert thresholds before deployment. Budgets
send alerts; they do not hard-cap AWS spending. Recalculate before adding
chargeable resources and stop if projected total account spend exceeds the
approved ceiling.

## Load testing and safe initial capacity

Do not publish a customer capacity number before the exact EC2 instance, database
and Redis limits are measured. The initial test matrix is:

- 50 concurrent API users
- 100 WebSocket sessions
- 500 WebSocket sessions
- 100 API requests/second
- 300 API requests/second
- PostgreSQL connection saturation
- Redis memory saturation
- Queue backlog of 10,000 jobs
- 15-minute sustained run
- 60-minute sustained run

Safe initial capacity is the lowest result across the following gates:

- CPU utilization below 60 percent sustained
- CPU credits remain positive for burst instance candidates
- PostgreSQL connections below 70 percent of the configured limit
- Redis memory below 70 percent
- API p95 below 500 ms
- p99 below 1 second for non-financial reads
- No 5xx increase above 0.5 percent
- no queue retry/dead-letter growth
- no PostgreSQL/Redis/OOM restarts

Add 30 percent headroom. Any limit that fails is not to be hidden by marketing
capacity claims.

## Scaling strategy

This baseline scales in stages without replacing the application architecture:

1. `m7g.large` 8 GiB launch-preparation host.
2. `m7g.xlarge` 16 GiB after sustained CPU, memory or database pressure.
3. Move PostgreSQL to RDS PostgreSQL Private Subnet with PITR and backups.
4. Move Redis to ElastiCache Private Subnet with encryption and failover.
5. Split API, queue, scheduler and blockchain into separate ECS services.
6. Add a second host and application-load balancer across two AZs.
7. Add cross-region recovery only after RTO, RPO and legal requirements are approved.

Do not introduce EKS, NAT, ALB or managed databases merely to satisfy a
diagram. Cost approval is required at every stage.

## Financial security and custody isolation

- Deposits, withdrawals and custody signing remain disabled until separate approval.
- `BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED=false` until reviewed.
- `BLOCKCHAIN_EVENT_LISTENER_ENABLED=false` on launch unless an approved monitor-only mode is implemented.
- Signing keys never enter the application image or Compose environment.
- Custody signing remains isolated from the API host. Add an independent private
  custody gateway only after its threat model and key custody boundary are approved.
- Scheduled and queued financial side effects require review and explicit enablement.
- Database backups are encrypted and access-controlled.
- Migrations require backup, classification and rollback review.
- No destructive database command is part of deployment automation.

## PR #12 compatibility

The baseline must remain compatible with the production integration candidate:

- PHP 8.3 Laravel container
- Redis and PostgreSQL environment names
- Existing API routes and health endpoint
- Existing Docker Compose service names
- Existing frontend API origins
- Existing immutable ECR image publishing
- Existing SSM secrets under `/exaearn/production/app/*`
- Existing financial kill switches and custody boundaries

PR #12's implementation status, tests and security findings remain separate
from infrastructure readiness. Infrastructure implementation does not change
an application's runtime readiness or mark a feature complete.

## Blockers

The current $220 projection does not establish that the following are
available or validated:

- A 16 GiB dedicated EC2 host with 100 GiB storage and all backups/monitoring
- A third-party managed PostgreSQL and Redis HA pair
- Cross-AZ application/database redundancy
- A production load-tested commercial customer count
- A custody-signing HSM or full multi-region disaster recovery architecture

These are explicit capacity/security readiness constraints, not feature
exclusions. Do not remove planned features to fit the budget.
