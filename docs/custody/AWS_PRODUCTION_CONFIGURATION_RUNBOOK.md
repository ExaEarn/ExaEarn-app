# AWS Production Configuration Runbook

**Historical AWS-only procedure.** AWS deployment is not the active production
target. The former production configuration is archived; do not execute these
steps as part of the Hetzner deployment.

## Prerequisites

- Approved AWS account and region.
- No permanent custody access keys.
- Separate backend and custody hosts.
- KMS key ARNs and workload identity.
- Mutually authenticated private channel.
- SSM/secret manager parameters.
- Backup, monitoring and alert destinations.

## Validation commands

- Parse archived AWS Compose: `docker compose -f infrastructure/archive/aws/production/compose.production.yaml config`
- Parse custody Compose: `docker compose -f infrastructure/production/custody/compose.yaml config`
- Validate shell: `bash -n infrastructure/production/custody/*.sh`
- Validate JSON: `node -e "JSON.parse(require('fs').readFileSync(...))"`

Docker is not available in this workspace when this historical note was
written. The current workspace has separate validation evidence; do not treat
this runbook as proof that any AWS or custody service is running.

## Deployment sequence

1. Build and scan immutable images.
2. Enroll workload identity and KMS.
3. Configure SSM secrets.
4. Start backend with financial flags false.
5. Start custody with signing false.
6. Validate private mTLS and replay protection.
7. Run backup/restore and rollback drills.
8. Obtain independent security approval.
9. Begin testnet-only cutover.
10. Keep production real-money operations disabled until written approval.
