DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM ledger_transactions AS t
        WHERE t.status IN ('completed', 'reversed')
          AND NOT EXISTS (
              SELECT 1
              FROM ledger_entries AS e
              WHERE e.reference = t.reference
          )
    ) THEN
        RAISE EXCEPTION 'completed or reversed ledger transaction has no entries';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM ledger_entries AS e
        JOIN ledger_transactions AS t ON t.reference = e.reference
        WHERE t.status IN ('completed', 'reversed')
        GROUP BY e.reference, upper(e.asset)
        HAVING sum(e.amount) <> 0
    ) THEN
        RAISE EXCEPTION 'completed or reversed ledger transaction is not balanced per asset';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM ledger_transactions
        GROUP BY reference
        HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'duplicate ledger transaction reference';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM accounts
        WHERE user_id IS NOT NULL AND balance < 0
    ) THEN
        RAISE EXCEPTION 'user account has a negative balance';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM (
            SELECT DISTINCT ON (account_id) account_id, balance_after
            FROM ledger_entries
            ORDER BY account_id, created_at DESC, id DESC
        ) AS latest
        JOIN accounts AS a ON a.id = latest.account_id
        WHERE a.balance <> latest.balance_after
    ) THEN
        RAISE EXCEPTION 'account balance differs from its latest ledger projection';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM reservations AS r
        JOIN accounts AS a ON a.id = r.account_id
        WHERE r.status IN ('active', 'partially_consumed')
        GROUP BY a.id, a.balance
        HAVING sum(r.remaining_amount) > a.balance
    ) THEN
        RAISE EXCEPTION 'active reservations exceed account balance';
    END IF;
END;
$$;
