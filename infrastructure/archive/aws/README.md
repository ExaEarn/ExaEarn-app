# Archived AWS infrastructure and deployment assets

**Status: preserved for possible future migration; not the current production
target.** Hetzner is the intended production host. The AWS production workflow
has been moved out of `.github/workflows/`, so GitHub Actions will not discover
or run it from this archive. Do not copy it back or apply any archived template
without separate review and approval.

No AWS account, IAM role, server, registry, database, secret, DNS record, or
firewall was queried or changed for this transition. Repository templates and
historical reports are not evidence that a resource exists.

The former SSM deployment document and any AWS-side IAM permissions were not
disabled because no AWS account changes were authorized. If an AWS role or SSM
document exists, its direct/manual invocation status is unknown; repository
workflow archival alone does not revoke external permissions.

## Archived assets

| Archive path | Preserved material |
| --- | --- |
| [`production/`](./production/) | AWS CloudFormation, production Compose, image definitions, Nginx, build/load-test assets, deploy, publish, backup, restore, rollback, and secret/TLS scripts |
| [`aws-production-deploy.yml`](./aws-production-deploy.yml) | Original GitHub Actions workflow, preserved outside the active workflow directory |
| [`secrets/`](./secrets/) | AWS SSM provisioning instructions and scripts previously placed in the shared production directory |
| [`iam/production/`](./iam/production/) | AWS production OIDC, deployer, and instance-role policy examples |
| [`iam/custody/`](./iam/custody/) | AWS custody/KMS instance-role policy example |
| [`lightsail-production-reference.md`](./lightsail-production-reference.md) | Historical two-instance Lightsail design, distinct from both the old EC2 design and current Hetzner target |
| [`staging/`](./staging/) | AWS staging preparation, resource, IAM, security-readiness, and dependency-audit documents |

AWS-only application adapters remain in the application where they are part of
existing functionality. In particular, Laravel retains optional S3, SQS, SES,
and DynamoDB configuration, and the custody service retains its fail-closed
AWS KMS adapter. These are not enabled by this archive operation and must not
be removed as part of the hosting transition.

Historical AWS documentation also remains clearly labeled under
`docs/custody/`, `docs/security/`, and `docs/audit/pre-production/`, and the
repository-level `AWS_PRODUCTION_DEPLOYMENT_REPORT.md` is explicitly marked as
a historical, unverified status report. The dormant custody Compose/service
assets remain separate under `infrastructure/production/custody/`; their
presence does not authorize custody or signing.

## Classification

| Class | Components and disposition |
| --- | --- |
| Reusable / cloud-independent | Environment-driven Laravel and Node configuration; PostgreSQL and Redis; Compose health checks, isolation, resource limits and safety flags; image scanning and immutable digest concepts; migration review, backup verification and application rollback concepts. Reuse these controls, not AWS service assumptions. |
| AWS-specific, preserve | EC2/VPC/EBS/address/security-group templates; IAM and GitHub OIDC; SSM deployment document and Parameter Store; ECR; S3 backup scripts; Secrets Manager TLS retrieval; KMS; CloudWatch, SNS and AWS Budgets; AWS staging plans; the archived Lightsail proposal. |
| Replace for Hetzner | AWS compute/network/firewall and public address; SSM/IAM deployment authorization; ECR and host registry authentication; S3/Snapshot backup; CloudWatch/SNS monitoring; AWS budget controls. The Hetzner Compose and host scripts are separate candidates, not an assumed drop-in replacement. |
| Proven obsolete | None established from repository evidence. The AWS production workflow is disabled in this repository, but its source and infrastructure definitions are retained. External AWS access and resources were not inspected. |

## Detailed AWS design inventory

The archived `production/cloudformation/single-host.yaml` describes a proposed
single-AZ EC2 host (default `m7g.large`), VPC/subnet/routes, Cloudflare-restricted
HTTPS security-group ingress, an Elastic IP, encrypted root/data EBS volumes,
instance role/extensions, CloudWatch logs/alarms and AWS Backup. It expects a
pre-existing backup bucket and instance role. The exact resources described by
this template are not confirmed live.
The repository search found CloudFormation templates but no Terraform
configuration.

`production/cloudformation/oidc-github.yaml` defines GitHub OIDC trust, a scoped
ECR publisher and an SSM production deployment document that downloads a
repository release and executes `infrastructure/aws-production/scripts/deploy.sh`.
Separate ECR templates define immutable PostgreSQL and Redis repositories with
image scan-on-push and lifecycle rules. The production workflow also expects API
and blockchain ECR repositories, but the reviewed ECR templates do not define
those two repositories; whether they exist is unverified.

The AWS Compose file describes PostgreSQL/Redis, Laravel API, Node blockchain
service and gated queue/scheduler profiles. AWS deployment scripts add S3
database backup/restore, ECR authentication and image rollback, SSM/Secrets
Manager secret and TLS retrieval. The generic production directory also held
AWS SSM secret loader/provisioning scripts and AWS IAM policy examples; these
have been moved here so the Hetzner deploy path no longer has an AWS secret
fallback.

Active GitHub workflow review found:

- The former AWS production deploy workflow is archived outside
  `.github/workflows/`.
- The renamed `production-config-validation.yml` performs local static
  validation only.
- `postgres-image-security.yml` builds/scans archived PostgreSQL and Redis
  image definitions; it does not authenticate to AWS or deploy.
- `aws-staging-security.yml` runs CI-only tests/builds and contains no AWS
  provisioning or deployment credentials.
- `hetzner-production-deploy.yml` remains an unconditional disabled stub.

## AWS resource and cost inventory

The CloudFormation files describe or reference EC2, VPC/subnet/routes, security
groups, an Elastic IP, encrypted EBS, CloudWatch logs/alarms, SNS, AWS Backup,
ECR repositories, IAM roles/policies, an SSM deployment document, and an
existing backup bucket. The designs also reference SSM Parameter Store,
Secrets Manager, KMS, CloudWatch agent, and a budget. Separate staging material
describes EC2, EBS, public IPv4, SSM, CloudWatch, S3 backup, and testnet egress.
These are **potential resource/cost categories only**; whether any are live is
unverified.

Potential recurring charges include compute hours, EBS and snapshots, public
IPv4, ECR storage/scanning, S3 storage/requests/transfer, AWS Backup, CloudWatch
metrics and log ingestion/retention, SNS, interface endpoints, KMS keys and
signing requests, data transfer, support, and any Lightsail instances or
snapshots. No AWS resources were deleted or shut down.

The checked-in estimates conflict and are not current quotes or verified
spend:

- The archived AWS README reports **$212.57/month** against a stated $220
  budget.
- Its `COST_ESTIMATE.md` reports **$212.94/month**, with a separate estimated
  app-only figure of **$128.73/month**.
- The archived Lightsail proposal reports **$56/month** before optional
  KMS, endpoints, snapshots, monitoring, logs, transfer, and other costs.
- AWS staging notes report **$19.81/month** before several usage charges.
- Other reports describe different targets and historical account observations.

These are incompatible scopes, dates, assumptions, and account-status claims.
The repository also contains conflicting statements about whether an AWS
production host or OIDC role exists. Treat all live resource status and actual
billing as **unverified** until an authorized owner supplies a current
read-only inventory and billing evidence.

## Reactivation boundary

The archived deployment workflow and SSM document were designed around source
paths such as `infrastructure/aws-production/scripts/deploy.sh`. Archived
scripts must not be executed in-place. A future AWS migration would require a
reviewed restoration of the archived infrastructure to its original paths,
validation of all build contexts and workflow triggers, current AWS/IAM/resource
inventory, fresh cost approval, secret rotation/provisioning, database transfer
and reconciliation, and a separate production approval. Restoring files alone
does not authorize an AWS deployment.
