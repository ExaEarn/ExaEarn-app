# ExaEarn AWS production load test plan

No load test or paid resource may be run without written approval.

## Required measurements

- EC2 CPU utilization
- EC2 CPU credit balance for burstable candidates
- Memory used and swap
- Disk use and I/O wait
- Docker container memory and restart count
- Laravel FPM worker saturation
- PostgreSQL connections, query latency and I/O
- Redis used memory and evictions
- Queue depth, retries and dead letters
- WebSocket connection count and message latency
- API status codes and p50/p95/p99 latency

## Test matrix

| Scenario | Target |
|---|---|
| Baseline | 50 concurrent API users |
| API burst | 100 requests/second |
| API sustained | 300 requests/second |
| WebSockets | 100 sessions |
| WebSocket burst | 500 sessions |
| Queue | 10,000 queued jobs |
| Sustained | 15 minutes |
| Endurance | 60 minutes |

## Safe initial capacity rule

Publish no commercial capacity number unless all gates pass:

- CPU below 60 percent sustained
- PostgreSQL below 70 percent of connection limit
- Redis below 70 percent memory limit
- API p95 below 500 ms
- API p99 below 1 second for non-financial reads
- 5xx below 0.5 percent
- no 10-minute queue growth
- no container, database or Redis restart
- restore and rollback test complete

Apply at least 30 percent operational headroom and document the measured
customer limit. Stop testing if database or custody-side effects become active.
