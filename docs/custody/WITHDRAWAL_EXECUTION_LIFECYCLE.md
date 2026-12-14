# Withdrawal Execution Lifecycle

The withdrawal lifecycle is:

`REQUESTED -> RISK REVIEW -> APPROVED/RESERVED -> SIGNING -> BROADCASTING -> CONFIRMING -> COMPLETED`

Failure/recovery states include rejected, failed, reconciliation-required and unknown-broadcast. Unknown-broadcast recovery checks a provider transaction before changing status and never invents a transaction hash.
