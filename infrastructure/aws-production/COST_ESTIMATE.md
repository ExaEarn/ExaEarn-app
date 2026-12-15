# ExaEarn AWS production cost estimate

Updated: 2026-12-15
Region: US East (N. Virginia), `us-east-1`
Approved monthly ceiling: **$220**, including existing account charges.

## Provisional low-volume monthly estimate

| Component | Estimate basis | USD/month |
|---|---|---:|
| Application host, `m7g.large` | $0.0816/hour × 730 | $59.57 |
| Custody host, `t4g.small` | $0.0168/hour × 730; sizing unvalidated | $12.26 |
| PrivateLink endpoints | 8 endpoints × $0.01/hour × 730 | $58.40 |
| EBS, backup, ECR, and baseline monitoring allowance | Provisional combined allowance | $22.12 |
| App SSM CMK and prospective separate custody key | $1/month per key | $2.00 |
| **Estimated infrastructure subtotal** | | **$154.35** |
| Existing account charges | Observed Dec 1-15, 2026 | $31.55 |
| Estimated tax | 7.52% of new infrastructure; actual tax unverified | $11.60 |
| Variable-usage reserve | 10% of infrastructure subtotal | $15.44 |
| **Conservative projected total** | | **$212.94** |

The eight one-AZ interface endpoints are three SSM, two ECR, two CloudWatch,
and one KMS endpoint. PrivateLink data processing is $0.01/GB. Price List
rates were $0.0816/hour for `m7g.large` and $0.0168/hour for `t4g.small`.
The custody host and key are estimates only: there is no validated custody
stack, and the instance may need stronger sizing. The $212.94 projection
includes a $0.75 contingency for a possible omitted custody root-volume
allowance over the underlying $212.19 model.

This estimate is provisional, not a quote or spending cap. Cost Explorer
cannot forecast because account history is insufficient. Taxes, endpoint data
processing, egress, storage and backup growth, workload logging, RPC vendors,
Cloudflare, email, KYC, and support-plan charges may increase actual costs.
Recalculate against the complete custody template and AWS Pricing Calculator
before adding further chargeable resources; stop and obtain approval if the
forecast exceeds $220. AWS Budgets provides alerts, not a hard spend limit.

## Current app-only scope and cost opportunities

Cost Explorer recorded **$31.55** in unblended account charges for Dec 1-15,
including $29.00 of AWS Business Support+ and $2.20 in tax. The production VPC
currently has zero VPC endpoints; only the existing `m7g.large` production
host is running. No custody host or custody KMS key is deployed.

The full-build estimate above includes $58.40/month for eight prospective
interface endpoints, $12.26/month for a custody host, and $1.00/month for a
separate custody key. Keeping these unbuilt until their private-connectivity
and custody requirements are independently approved avoids $71.66/month in
planned infrastructure, without removing any currently deployed capability.
On the same conservative model, the current app-only run rate is about
**$128.73/month**: $82.69 infrastructure, $31.55 observed account charges,
$6.22 estimated tax, and an $8.27 usage reserve. This is a projection, not a
hard cap; revisit it after deployment usage is observable.

Do not downgrade AWS Business Support+ without reviewing the support and
incident-response impact, or downsize the app host before production load and
memory tests. Keep the existing TLS, image scanning, backups, and monitoring.

## Candidate instance rates

| Host | RAM | vCPU | EC2 estimate |
|---|---:|---:|---:|
| `m7g.large` | 8 GiB | 2 | $59.57 |
| `t4g.small` | 2 GiB | 2 | $12.26 |
| `t4g.xlarge` | 16 GiB | 4 | $98.11 |
| `m7g.xlarge` | 16 GiB | 4 | about $124.40 |
| `m7g.2xlarge` | 32 GiB | 8 | about $248.80 |

These are instance rates only; they do not establish that the instance
footprints support the complete application or custody workloads.
