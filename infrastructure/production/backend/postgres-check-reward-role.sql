\set ON_ERROR_STOP on

\getenv reward_user DB_REWARD_USERNAME

SELECT EXISTS (
    SELECT 1
    FROM pg_roles
    WHERE rolname = :'reward_user'
      AND rolcanlogin
      AND NOT rolsuper
      AND NOT rolcreatedb
      AND NOT rolcreaterole
      AND NOT rolinherit
      AND NOT rolreplication
      AND NOT rolbypassrls
      AND NOT has_database_privilege(oid, current_database(), 'CREATE')
      AND NOT has_schema_privilege(oid, 'public', 'CREATE')
      AND NOT EXISTS (
          SELECT 1
          FROM pg_database
          WHERE datdba = pg_roles.oid
      )
      AND EXISTS (
          SELECT 1
          FROM pg_namespace
          WHERE nspname = 'reward_service'
            AND nspowner = pg_roles.oid
      )
      AND NOT EXISTS (
          SELECT 1
          FROM pg_namespace
          WHERE nspowner = pg_roles.oid
            AND nspname <> 'reward_service'
      )
      AND NOT EXISTS (
          SELECT 1
          FROM pg_namespace AS n
          JOIN pg_class AS c ON c.relnamespace = n.oid
          WHERE c.relowner = pg_roles.oid
            AND n.nspname <> 'reward_service'
      )
      AND NOT EXISTS (
          SELECT 1
          FROM pg_namespace AS n
          JOIN pg_proc AS p ON p.pronamespace = n.oid
          WHERE p.proowner = pg_roles.oid
            AND n.nspname <> 'reward_service'
      )
      AND NOT EXISTS (
          SELECT 1
          FROM pg_namespace AS n
          JOIN pg_type AS t ON t.typnamespace = n.oid
          WHERE t.typowner = pg_roles.oid
            AND n.nspname <> 'reward_service'
            AND t.typtype <> 'p'
      )
      AND NOT EXISTS (
          SELECT 1
          FROM pg_namespace AS n
          WHERE n.nspname NOT IN ('reward_service', 'pg_catalog', 'information_schema')
            AND has_schema_privilege(pg_roles.oid, n.oid, 'CREATE')
      )
      AND NOT EXISTS (
          SELECT 1
          FROM pg_namespace AS n
          JOIN pg_class AS c ON c.relnamespace = n.oid
          WHERE c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
            AND n.nspname NOT IN ('reward_service', 'pg_catalog', 'information_schema')
            AND NOT (n.nspname = 'public' AND c.relname IN ('users', 'personal_access_tokens'))
            AND (
                has_table_privilege(pg_roles.oid, c.oid, 'SELECT')
                OR has_any_column_privilege(pg_roles.oid, c.oid, 'SELECT')
                OR has_table_privilege(pg_roles.oid, c.oid, 'INSERT')
                OR has_any_column_privilege(pg_roles.oid, c.oid, 'INSERT')
                OR has_table_privilege(pg_roles.oid, c.oid, 'UPDATE')
                OR has_any_column_privilege(pg_roles.oid, c.oid, 'UPDATE')
                OR has_table_privilege(pg_roles.oid, c.oid, 'DELETE')
                OR has_table_privilege(pg_roles.oid, c.oid, 'TRUNCATE')
                OR has_table_privilege(pg_roles.oid, c.oid, 'REFERENCES')
                OR has_any_column_privilege(pg_roles.oid, c.oid, 'REFERENCES')
                OR has_table_privilege(pg_roles.oid, c.oid, 'TRIGGER')
            )
      )
      AND NOT EXISTS (
          SELECT 1
          FROM pg_namespace AS n
          JOIN pg_class AS c ON c.relnamespace = n.oid
          WHERE n.nspname = 'public'
            AND c.relname = 'users'
            AND (
                has_table_privilege(pg_roles.oid, c.oid, 'INSERT')
                OR has_any_column_privilege(pg_roles.oid, c.oid, 'INSERT')
                OR has_table_privilege(pg_roles.oid, c.oid, 'UPDATE')
                OR has_any_column_privilege(pg_roles.oid, c.oid, 'UPDATE')
                OR has_table_privilege(pg_roles.oid, c.oid, 'DELETE')
                OR has_table_privilege(pg_roles.oid, c.oid, 'TRUNCATE')
                OR has_table_privilege(pg_roles.oid, c.oid, 'TRIGGER')
            )
      )
      AND NOT EXISTS (
          SELECT 1
          FROM pg_namespace AS n
          JOIN pg_class AS c ON c.relnamespace = n.oid
          WHERE n.nspname = 'public'
            AND c.relname = 'personal_access_tokens'
            AND (
                has_table_privilege(pg_roles.oid, c.oid, 'INSERT')
                OR has_any_column_privilege(pg_roles.oid, c.oid, 'INSERT')
                OR has_table_privilege(pg_roles.oid, c.oid, 'DELETE')
                OR has_table_privilege(pg_roles.oid, c.oid, 'TRUNCATE')
                OR has_table_privilege(pg_roles.oid, c.oid, 'REFERENCES')
                OR has_table_privilege(pg_roles.oid, c.oid, 'TRIGGER')
            )
      )
      AND NOT EXISTS (
          SELECT 1
          FROM pg_namespace AS n
          JOIN pg_class AS c ON c.relnamespace = n.oid
          JOIN pg_attribute AS a ON a.attrelid = c.oid
          WHERE n.nspname = 'public'
            AND c.relname = 'personal_access_tokens'
            AND a.attnum > 0
            AND NOT a.attisdropped
            AND a.attname <> 'last_used_at'
            AND has_column_privilege(pg_roles.oid, c.oid, a.attnum, 'UPDATE')
      )
      AND NOT EXISTS (
          SELECT 1
          FROM pg_auth_members
          WHERE member = pg_roles.oid
      )
) AS reward_role_ok \gset

\if :reward_role_ok
\else
\echo 'Reward database role missing or over-privileged; aborting before migrations.'
DO $preflight_failure$
BEGIN
    RAISE EXCEPTION 'Reward database role missing or over-privileged; aborting before migrations.';
END
$preflight_failure$;
\endif
