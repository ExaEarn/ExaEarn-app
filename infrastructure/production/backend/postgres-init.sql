\getenv app_user DB_APP_USERNAME
\getenv app_password DB_APP_PASSWORD
\getenv reward_user DB_REWARD_USERNAME
\getenv reward_password DB_REWARD_PASSWORD

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'app_user', :'app_password') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'app_user') \gexec
SELECT format('GRANT USAGE, CREATE ON SCHEMA public TO %I', :'app_user') \gexec

SELECT format('CREATE ROLE %I LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L', :'reward_user', :'reward_password') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), :'reward_user') \gexec
SELECT format('CREATE SCHEMA reward_service AUTHORIZATION %I', :'reward_user') \gexec
