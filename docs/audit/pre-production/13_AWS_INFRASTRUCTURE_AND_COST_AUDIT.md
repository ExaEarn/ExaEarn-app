# AWS Infrastructure and Cost Audit

## Evidence

AWS preparation assets exist under [infrastructure/aws-production](../../../infrastructure/aws-production) and [infrastructure/production](../../../infrastructure/production).

## Costs

- Existing $25/month budget: insufficient for documented secure architectures.
- AWS audit estimates: single-host $260–$320/month; HA $1,840–$2,040/month.
- Lightsail two-instance planning estimate: approximately $56/month plus KMS/VPC/snapshots/logs/egress and provider charges.
- These are planning estimates, not live AWS quotes.

## Blockers

No AWS identity, resources, ECR publication, SSM parameters, DNS, TLS, monitoring, backups or restore validation was performed.
