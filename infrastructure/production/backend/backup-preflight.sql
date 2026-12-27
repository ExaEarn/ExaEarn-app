\set ON_ERROR_STOP on

SELECT format(
    $database_check$
        DO $check$
        BEGIN
            IF current_database() <> %L THEN
                RAISE EXCEPTION 'Backup preflight failed: selected database does not match DB_DATABASE.';
            END IF;
        END
        $check$;
    $database_check$,
    :'expected_database'
)
\gexec

DO $preflight$
DECLARE
    relation_name text;
    api_migration_count bigint;
    reward_migration_count bigint;
BEGIN
    FOREACH relation_name IN ARRAY ARRAY[
        'public.migrations',
        'public.users',
        'public.accounts',
        'public.ledger_transactions',
        'public.ledger_entries',
        'reward_service.reward_migrations',
        'reward_service.daily_checkins',
        'reward_service.user_points'
    ] LOOP
        IF to_regclass(relation_name) IS NULL THEN
            RAISE EXCEPTION 'Backup preflight failed: required relation is missing: %',
                relation_name;
        END IF;
    END LOOP;

    EXECUTE 'SELECT count(*) FROM public.migrations'
        INTO api_migration_count;
    EXECUTE 'SELECT count(*) FROM reward_service.reward_migrations'
        INTO reward_migration_count;

    IF api_migration_count = 0 THEN
        RAISE EXCEPTION 'Backup preflight failed: API migration history is empty.';
    END IF;
    IF reward_migration_count = 0 THEN
        RAISE EXCEPTION 'Backup preflight failed: reward migration history is empty.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.migrations
        WHERE migration = '2026_04_30_080000_create_double_entry_ledger_tables'
    ) THEN
        RAISE EXCEPTION 'Backup preflight failed: ledger migration is not recorded.';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM reward_service.reward_migrations
        WHERE migration = '2026_05_11_000001_create_daily_reward_tables'
    ) THEN
        RAISE EXCEPTION 'Backup preflight failed: required reward migration is not recorded.';
    END IF;
END
$preflight$;

SELECT json_build_object(
    'database', current_database(),
    'schemas', json_build_array('public', 'reward_service'),
    'expected_tables', json_build_array(
        'public.migrations',
        'public.users',
        'public.accounts',
        'public.ledger_transactions',
        'public.ledger_entries',
        'reward_service.reward_migrations',
        'reward_service.daily_checkins',
        'reward_service.user_points'
    ),
    'migration_history', json_build_object(
        'api', (
            SELECT coalesce(
                json_agg(json_build_object('migration', migration, 'batch', batch)
                         ORDER BY batch, migration),
                '[]'::json
            )
            FROM public.migrations
        ),
        'reward', (
            SELECT coalesce(
                json_agg(json_build_object('migration', migration, 'batch', batch)
                         ORDER BY batch, migration),
                '[]'::json
            )
            FROM reward_service.reward_migrations
        )
    ),
    'schema_catalog', json_build_object(
        'schemas', json_build_array('public', 'reward_service'),
        'tables', (
            SELECT coalesce(
                json_agg(json_build_object(
                    'schema', namespace.nspname,
                    'name', relation.relname,
                    'kind', CASE relation.relkind
                        WHEN 'p' THEN 'partitioned_table'
                        ELSE 'table'
                    END
                ) ORDER BY namespace.nspname, relation.relname),
                '[]'::json
            )
            FROM pg_class AS relation
            JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
            WHERE namespace.nspname IN ('public', 'reward_service')
              AND relation.relkind IN ('r', 'p')
        ),
        'columns', (
            SELECT coalesce(
                json_agg(json_build_object(
                    'schema', table_schema,
                    'table', table_name,
                    'name', column_name,
                    'ordinal_position', ordinal_position,
                    'data_type', data_type,
                    'udt_name', udt_name,
                    'nullable', is_nullable = 'YES',
                    'default', column_default,
                    'identity', is_identity = 'YES',
                    'identity_generation', identity_generation,
                    'generated', is_generated,
                    'generation_expression', generation_expression
                ) ORDER BY table_schema, table_name, ordinal_position),
                '[]'::json
            )
            FROM information_schema.columns
            WHERE table_schema IN ('public', 'reward_service')
        ),
        'indexes', (
            SELECT coalesce(
                json_agg(json_build_object(
                    'schema', table_namespace.nspname,
                    'table', table_relation.relname,
                    'name', index_relation.relname,
                    'definition', pg_get_indexdef(index_relation.oid),
                    'unique', index_definition.indisunique,
                    'primary', index_definition.indisprimary,
                    'valid', index_definition.indisvalid,
                    'ready', index_definition.indisready
                ) ORDER BY table_namespace.nspname, table_relation.relname,
                           index_relation.relname),
                '[]'::json
            )
            FROM pg_index AS index_definition
            JOIN pg_class AS index_relation ON index_relation.oid = index_definition.indexrelid
            JOIN pg_class AS table_relation ON table_relation.oid = index_definition.indrelid
            JOIN pg_namespace AS table_namespace
                ON table_namespace.oid = table_relation.relnamespace
            WHERE table_namespace.nspname IN ('public', 'reward_service')
        ),
        'constraints', (
            SELECT coalesce(
                json_agg(json_build_object(
                    'schema', table_namespace.nspname,
                    'table', table_relation.relname,
                    'name', constraint_definition.conname,
                    'type', CASE constraint_definition.contype
                        WHEN 'c' THEN 'check'
                        WHEN 'f' THEN 'foreign_key'
                        WHEN 'p' THEN 'primary_key'
                        WHEN 'u' THEN 'unique'
                        WHEN 'x' THEN 'exclusion'
                    END,
                    'deferrable', constraint_definition.condeferrable,
                        'initially_deferred', constraint_definition.condeferred,
                        'validated', constraint_definition.convalidated,
                        'columns', constraint_definition.conkey
                ) ORDER BY table_namespace.nspname, table_relation.relname,
                           constraint_definition.conname),
                '[]'::json
            )
            FROM pg_constraint AS constraint_definition
            JOIN pg_class AS table_relation ON table_relation.oid = constraint_definition.conrelid
            JOIN pg_namespace AS table_namespace
                ON table_namespace.oid = table_relation.relnamespace
            WHERE table_namespace.nspname IN ('public', 'reward_service')
        ),
        'foreign_keys', (
            SELECT coalesce(
                json_agg(json_build_object(
                    'schema', table_namespace.nspname,
                    'table', table_relation.relname,
                    'name', constraint_definition.conname,
                    'referenced_schema', referenced_namespace.nspname,
                    'referenced_table', referenced_relation.relname,
                    'definition', pg_get_constraintdef(constraint_definition.oid, true)
                ) ORDER BY table_namespace.nspname, table_relation.relname,
                           constraint_definition.conname),
                '[]'::json
            )
            FROM pg_constraint AS constraint_definition
            JOIN pg_class AS table_relation ON table_relation.oid = constraint_definition.conrelid
            JOIN pg_namespace AS table_namespace
                ON table_namespace.oid = table_relation.relnamespace
            JOIN pg_class AS referenced_relation ON referenced_relation.oid = constraint_definition.confrelid
            JOIN pg_namespace AS referenced_namespace
                ON referenced_namespace.oid = referenced_relation.relnamespace
            WHERE table_namespace.nspname IN ('public', 'reward_service')
              AND constraint_definition.contype = 'f'
        )
    )
)::text;
