# AWS Infrastructure and Cost Audit

## Evidence

Historical AWS preparation assets are preserved under
[`infrastructure/archive/aws`](../../../infrastructure/archive/aws/).
The active production target is Hetzner. No live AWS resource inventory was
performed for the hosting transition, and prior repository status/cost claims
conflict; treat live resource status and costs as unverified.

## Costs

- Existing $25/month budget: insufficient for documented secure architectures.
- Archived AWS estimates are inconsistent and scope/date dependent; see the archive index. They are not current quotes or verified spend.
- Hetzner recurring cost cannot be estimated reliably until server size, storage, backup, traffic, and monitoring choices are approved.
- These are planning estimates, not live AWS quotes.

## Blockers

No AWS identity, resources, ECR publication, SSM parameters, DNS, TLS,
monitoring, backups, or restore validation was performed for this transition.
