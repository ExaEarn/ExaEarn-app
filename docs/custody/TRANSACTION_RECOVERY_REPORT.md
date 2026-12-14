# Transaction Recovery Report

Unknown-broadcast recovery now:

- Requires an existing attempt/tx hash before changing status.
- Quarantines operations with no known broadcast.
- Queries provider status before marking confirming.
- Never fabricates transaction hashes.
- Never automatically releases reserved funds.

Remaining test scenarios require live PostgreSQL workers, Redis queues, RPC outages and actual provider indexing.
