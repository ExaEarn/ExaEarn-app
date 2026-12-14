# Deposit and Sweep Infrastructure

The existing deposit monitor provides duplicate-chain identity detection, confirmation tracking, reorg quarantine and exactly-once ledger credit.

Sweep evaluation exists and sweep execution is fail-closed. Production sweep execution rejects until a network-specific signed transaction, approved signer and hot-wallet destination are available.
