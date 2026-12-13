# ExaEarn AWS cost estimate

Planning date: 2026-12-13
Region: US East (N. Virginia), `us-east-1`
Architecture: one ARM64 EC2 host, local PostgreSQL, local Redis, EBS, S3, CloudWatch

## Primary monthly estimate

| Component | Quantity | Unit basis | Monthly estimate |
|---|---:|---:|---:|
| EC2 `m7g.large` | 730 hours | $0.0852/hour | $62.20 |
| Root gp3 | 30 GiB | $0.08/GiB-month | $2.40 |
| Data gp3 | 60 GiB | $0.08/GiB-month | $4.80 |
| Public IPv4 | 730 hours | $0.005/hour | $3.65 |
| AWS Backup snapshots | 60 GiB allowance | variable | $2.00 |
| S3 backup | 10 GiB | $0.023/GiB-month | $0.23 |
| CloudWatch | logs/metrics/alarms | allowance | $2.50 |
| ECR | 5 GiB | $0.10/GiB-month | $0.50 |
| SSM/KMS/SNS | low volume | allowance | $0.50 |
| AWS Basic Support | account plan | $0 | $0 |
| **Total** | | | **$79.78** |

This estimate has no growth reserve. Data transfer, RPC-provider, Cloudflare,
email, KYC, tax and Support-plan charges are excluded. AWS Basic Support is
the required support plan for the baseline.

## Candidate comparisons

| Host | RAM | vCPU | EC2 estimate |
|---|---:|---:|---:|
| `m7g.large` | 8 GiB | 2 | $62.20 |
| `t4g.xlarge` | 16 GiB | 4 | $98.11 |
| `m7g.xlarge` | 16 GiB | 4 | about $124.40 |
| `m7g.2xlarge` | 32 GiB | 8 | about $248.80 |

An exact full estimate cannot be generated without account credentials and the
AWS Pricing Calculator. This document is a planning estimate, not a quote.

## Budget alert thresholds

Create AWS Budget alerts at actual and forecasted:

- $50
- $65
- $75
- $80

Alerts are notifications, not hard spend controls.
