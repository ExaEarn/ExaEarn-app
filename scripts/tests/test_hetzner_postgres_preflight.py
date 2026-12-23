import os
import re
import secrets
import shutil
import subprocess
import unittest

from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
PREFLIGHT = ROOT / "infrastructure" / "production" / "backend" / "postgres-check-reward-role.sql"


def _test_database_config():
    host = os.environ.get("EXAEARN_TEST_PGHOST")
    database = os.environ.get("EXAEARN_TEST_PGDATABASE")
    user = os.environ.get("EXAEARN_TEST_PGUSER")
    password = os.environ.get("EXAEARN_TEST_PGPASSWORD")
    port = os.environ.get("EXAEARN_TEST_PGPORT", "5432")
    psql = os.environ.get("EXAEARN_TEST_PSQL") or shutil.which("psql")

    if not all((host, database, user, password, psql)):
        raise unittest.SkipTest(
            "Set EXAEARN_TEST_PGHOST/PGDATABASE/PGUSER/PGPASSWORD and provide psql to run isolated PostgreSQL tests."
        )
    if host not in ("127.0.0.1", "localhost", "::1") or not database.startswith("exaearn_test_"):
        raise RuntimeError("PostgreSQL tests require loopback and an exaearn_test_ database name.")
    if not re.fullmatch(r"exaearn_test_[a-zA-Z0-9_]+", database):
        raise RuntimeError("EXAEARN_TEST_PGDATABASE must be a simple exaearn_test_ identifier.")
    if not re.fullmatch(r"[a-zA-Z_][a-zA-Z0-9_]*", user):
        raise RuntimeError("EXAEARN_TEST_PGUSER must be a simple PostgreSQL identifier.")
    if not port.isdecimal() or not (1 <= int(port) <= 65535):
        raise RuntimeError("EXAEARN_TEST_PGPORT must be a valid TCP port.")

    return host, int(port), database, user, password, psql


class RewardRolePreflightPostgresTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host, cls.port, cls.database, cls.admin_user, cls.admin_password, cls.psql = (
            _test_database_config()
        )
        cls.admin_env = os.environ.copy()
        cls.admin_env["PGPASSWORD"] = cls.admin_password
        cls.admin_env["PGAPPNAME"] = "exaearn-reward-role-preflight-test"

        result = cls._run_psql(
            "SELECT rolsuper FROM pg_roles WHERE rolname = current_user;",
            env=cls.admin_env,
        )
        if result.returncode or result.stdout.strip() != "t":
            raise RuntimeError("The isolated PostgreSQL test user must be a superuser.")

    @classmethod
    def _run_psql(cls, sql=None, env=None, file=None, user=None, password=None):
        command = [
            cls.psql,
            "-X",
            "-v",
            "ON_ERROR_STOP=1",
            "-h",
            cls.host,
            "-p",
            str(cls.port),
            "-U",
            user or cls.admin_user,
            "-d",
            cls.database,
            "-A",
            "-t",
        ]
        if file:
            command.extend(["-f", str(file)])
        else:
            command.extend(["-c", sql or ""])

        run_env = (env or cls.admin_env).copy()
        if password is not None:
            run_env["PGPASSWORD"] = password
        return subprocess.run(command, env=run_env, capture_output=True, text=True, check=False)

    def setUp(self):
        suffix = secrets.token_hex(6)
        self.role = "exaearn_test_reward_" + suffix
        self.password = secrets.token_hex(32)
        self.table = "exaearn_test_owned_" + suffix
        self.extra_schema = "exaearn_test_schema_" + suffix

        self._sql(
            "CREATE ROLE {role} LOGIN NOINHERIT NOSUPERUSER NOCREATEDB "
            "NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '{password}'; "
            "GRANT CONNECT ON DATABASE {database} TO {role}; "
            "DROP SCHEMA IF EXISTS reward_service CASCADE; "
            "CREATE SCHEMA reward_service AUTHORIZATION {role};".format(
                role=self.role,
                password=self.password,
                database=self.database,
            )
        )

    def tearDown(self):
        self._sql(
            "ALTER DATABASE {database} OWNER TO {admin}; "
            "DROP TABLE IF EXISTS public.{table}; "
            "DROP SCHEMA IF EXISTS {schema} CASCADE; "
            "DROP SCHEMA IF EXISTS reward_service CASCADE; "
            "DROP OWNED BY {role}; "
            "DROP ROLE {role};".format(
                database=self.database,
                admin=self.admin_user,
                table=self.table,
                schema=self.extra_schema,
                role=self.role,
            )
        )

    def _sql(self, sql):
        result = self._run_psql(sql)
        self.assertEqual(result.returncode, 0, result.stderr)

    def _run_preflight(self):
        env = self.admin_env.copy()
        env["DB_REWARD_USERNAME"] = self.role
        return self._run_psql(env=env, file=PREFLIGHT)

    def test_least_privilege_role_passes(self):
        result = self._run_preflight()
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_public_create_privilege_is_rejected(self):
        self._sql("GRANT CREATE ON SCHEMA public TO {role};".format(role=self.role))
        self.assertNotEqual(self._run_preflight().returncode, 0)

    def test_database_create_privilege_is_rejected(self):
        self._sql(
            "GRANT CREATE ON DATABASE {database} TO {role};".format(
                database=self.database,
                role=self.role,
            )
        )
        self.assertNotEqual(self._run_preflight().returncode, 0)

    def test_superuser_role_is_rejected(self):
        self._sql("ALTER ROLE {role} SUPERUSER;".format(role=self.role))
        self.assertNotEqual(self._run_preflight().returncode, 0)

    def test_non_reward_schema_owner_is_rejected(self):
        self._sql(
            "CREATE SCHEMA {schema} AUTHORIZATION {role};".format(
                schema=self.extra_schema,
                role=self.role,
            )
        )
        self.assertNotEqual(self._run_preflight().returncode, 0)

    def test_database_owner_is_rejected(self):
        self._sql(
            "ALTER DATABASE {database} OWNER TO {role};".format(
                database=self.database,
                role=self.role,
            )
        )
        self.assertNotEqual(self._run_preflight().returncode, 0)

    def test_non_reward_table_owner_is_rejected(self):
        self._sql(
            "CREATE TABLE public.{table} (id integer); "
            "ALTER TABLE public.{table} OWNER TO {role};".format(
                table=self.table,
                role=self.role,
            )
        )
        self.assertNotEqual(self._run_preflight().returncode, 0)

    def test_host_auth_rejects_an_invalid_password(self):
        good = self._run_psql(
            "SELECT 1;",
            user=self.role,
            password=self.password,
        )
        self.assertEqual(good.returncode, 0, good.stderr)

        bad = self._run_psql(
            "SELECT 1;",
            user=self.role,
            password=self.password + "-invalid-auth-probe",
        )
        self.assertNotEqual(bad.returncode, 0)


if __name__ == "__main__":
    unittest.main()
