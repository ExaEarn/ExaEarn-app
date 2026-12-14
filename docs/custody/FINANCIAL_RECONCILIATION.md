# Financial Reconciliation

The ledger, reservation and custody withdrawal services preserve one ledger reference per deposit or completed withdrawal. Reconciliation services compare balances, transactions and custody snapshots.

Discrepancies must be quarantined and resolved by authorized operators. The implementation must not automatically rewrite customer balances to conceal discrepancies.
