# ExaEarn AWS commercial-launch infrastructure baseline

This is a deployment-ready design, not an executed deployment. No AWS resource,
DNS record, secret, image promotion, migration or customer traffic may be created
or changed without separate written approval.

## Approved cost and feasibility

The approved monthly infrastructure budget is **$50–80**, excluding taxes and
Cloudflare, RPC-provider, email, KYC, support and data-charge growth.

AWS Basic Support is retained at no extra account-plan charge.

| Candidate | RAM | On-demand EC2 estimate | Assessment |
|---|---:|---:|---|
| `m7g.large` | 8 GiB | about $62/month | Recommended initial commercial baseline |
| `t4g.xlarge` | 16 GiB | about $98/month | Burstable; unsuitable for steady financial/WebSocket workloads |
| `m7g.xlarge` | 16 GiB | about $124/month | Target steady commercial host; exceeds base budget |
| `m7g.2xlarge` | 32 GiB | about $249/month | Required only after sustained load growth |

The `m7g.large` is the only stable 8 GiB budget match. It is not a promise of
safe commercial capacity: representative load testing and restore testing are
mandatory before customer traffic.

The existing Kubernetes manifests declare peak limits of roughly 19.5 vCPU and
19.75 GiB, well above this single-host baseline. The Compose resource limits
are intentionally capped to fit the budget, so this is not evidence that the
full existing workload or any customer count is supported. Keep customer
traffic, financial workers, custody, and blockchain execution disabled until
production-shaped load, restore, and feature-level safety tests pass.

If a 16 GiB host is mandatory from day one, the approved budget cannot satisfy
it through on-demand EC2 plus storage, IPv4, backups and monitoring. A one-year
Savings Plan or capacity reservation must be quoted before approval. Do not use
Spot capacity for PostgreSQL, Redis or custody-bearing workloads.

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

Planning basis: US East (N. Virginia), Linux ARM64, 730 hours/month, before tax.

| Item | Basis | USD/month |
|---|---|---:|
| EC2 `m7g.large` | about $0.0852/hour × 730 | $62.20 |
| gp3 root | 30 GiB × about $0.08 | $2.40 |
| gp3 data | 60 GiB × about $0.08 | $4.80 |
| Public IPv4 | about $0.005/hour × 730 | $3.65 |
| AWS Backup/Snapshots | 60 GiB incremental allowance | $2.00 |
| S3 PostgreSQL dumps | 10 GiB allowance × $0.023 | $0.23 |
| CloudWatch logs/metrics/alarms | bounded low-volume allowance | $2.50 |
| ECR image storage | 5 GiB × about $0.10 | $0.50 |
| KMS/SSM/SNS | low-volume request allowance | $0.50 |
| AWS Basic Support | $0 | $0 |
| **Planning subtotal** | | **$79.78** |

The estimate is approximately $20–30 below the `m7g.xlarge` baseline and leaves
essentially no growth allowance. Refresh account-specific prices and support
charges in the AWS Pricing Calculator before approval.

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

AWS Pricing was checked from public pricing pages on 2026-12-13. Public offer
indexes, Reserved Instance/Savings Plan discounts and account invoices can
change estimates. The host is not to be provisioned until a current calculator
estimate is attached to the approval record.

## Architecture

- One ARM64 `m7g.large` EC2 host in one Availability Zone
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
2. CI builds ARM64 API and blockchain images.
3. CI validates tests, dependency audits and container scans; the production
   workflow rescans all five exact image digests and blocks HIGH/CRITICAL
   findings, including unfixed findings, before calling SSM.
4. CI publishes immutable digests to existing or newly approved ECR repositories.
5. An approved deployer pulls digests through ECR on the host.
6. Docker Compose deploy validates migration, health and rollback state.
7. Queue and scheduler services use explicit approval profiles.
8. Blockchain financial execution remains disabled until a separate approval.

Before enabling the manual production workflow, configure the GitHub
`production` environment to allow only `main` and require an authorized reviewer.
Set the repository variables `AWS_PRODUCTION_INSTANCE_ID`,
`AWS_PRODUCTION_BACKUP_BUCKET`, `AWS_PRODUCTION_DEPLOY_ROLE_ARN`,
`AWS_PRODUCTION_DEPLOYMENT_ROLE_ARN`, `AWS_PRODUCTION_POSTGRES_IMAGE`,
`AWS_PRODUCTION_REDIS_IMAGE`, and `AWS_PRODUCTION_NGINX_IMAGE`. The three
service image values must be reviewed, scanned, and pinned by SHA-256 digest.
Keep the environment variable `DEPLOY_PRODUCTION` unset or `false` until a
separate production approval authorizes deployment. The protected host must
already have the mode-600 environment file populated from SSM, the reviewed
Cloudflare proxy ranges (set `TRUSTED_PROXIES` in the approved local secret
source before provisioning), and origin TLS files. Workflow dispatch does not
provision AWS resources, configure those protections, or enable financial
operations. Secret provisioning requires an existing approved customer-managed
KMS key ARN in `SSM_KMS_KEY_ID` and the matching scoped instance-role policy;
the template does not create that key.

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

Create AWS Budget thresholds for actual and forecasted spend:

- $50
- $65
- $75
- $80

Send alerts to an approved financial/operations operator. Alert thresholds do not
spend-cap AWS; they provide warning before the hard plan ceiling.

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

Within $50–80, the following cannot be guaranteed:

- A 16 GiB dedicated EC2 host with 100 GiB storage and all backups/monitoring
- A third-party managed PostgreSQL and Redis HA pair
- Cross-AZ application/database redundancy
- A production load-tested commercial customer count
- A custody-signing HSM or full multi-region disaster recovery architecture

These are explicit budget/capacity constraints, not feature exclusions.
