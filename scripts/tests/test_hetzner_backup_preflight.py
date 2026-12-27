import json
import os
import re
import secrets
import shutil
import subprocess
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
PREFLIGHT = (
    ROOT
    / "infrastructure"
    / "production"
    / "backend"
    / "backup-preflight.sql"
)


def _test_database_config():
    host = os.environ.get("EXAEARN_TEST_PGHOST")
    database = os.environ.get("EXAEARN_TEST_PGDATABASE")
    user = os.environ.get("EXAEARN_TEST_PGUSER")
    password = os.environ.get("EXAEARN_TEST_PGPASSWORD")
    port = os.environ.get("EXAEARN_TEST_PGPORT", "5432")
    psql = os.environ.get("EXAEARN_TEST_PSQL") or shutil.which("psql")

    if not all((host, database, user, password, psql)):
        raise unittest.SkipTest(
            "Set EXAEARN_TEST_PGHOST/PGDATABASE/PGUSER/PGPASSWORD and provide psql "
            "to run disposable PostgreSQL backup-preflight tests."
        )
    if host not in ("127.0.0.1", "::1"):
        raise RuntimeError("Backup-preflight tests require a loopback PostgreSQL host.")
    if not re.fullmatch(r"exaearn_test_[A-Za-z0-9_]+", database):
        raise RuntimeError("EXAEARN_TEST_PGDATABASE must begin with exaearn_test_.")
    if not re.fullmatch(r"[a-zA-Z_][a-zA-Z0-9_]*", user):
        raise RuntimeError("EXAEARN_TEST_PGUSER must be a simple PostgreSQL identifier.")
    if not port.isdecimal() or not (1 <= int(port) <= 65535):
        raise RuntimeError("EXAEARN_TEST_PGPORT must be a valid TCP port.")

    return host, int(port), database, user, password, psql


class BackupPreflightPostgresTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.host, cls.port, cls.base_database, cls.user, cls.password, cls.psql = (
            _test_database_config()
        )
        cls.env = os.environ.copy()
        cls.env["PGPASSWORD"] = cls.password
        cls.env["PGAPPNAME"] = "exaearn-backup-preflight-test"

        result = cls._run_psql(
            cls.base_database,
            "SELECT rolsuper FROM pg_roles WHERE rolname = current_user;",
        )
        if result.returncode or result.stdout.strip() != "t":
            raise RuntimeError("The isolated PostgreSQL test user must be a superuser.")

    @classmethod
    def _run_psql(cls, database, sql=None, expected_database=None, file=None):
        command = [
            cls.psql,
            "-X",
            "-q",
            "-v",
            "ON_ERROR_STOP=1",
            "-h",
            cls.host,
            "-p",
            str(cls.port),
            "-U",
            cls.user,
            "-d",
            database,
            "-A",
            "-t",
        ]
        if expected_database is not None:
            command.extend(["-v", f"expected_database={expected_database}"])
        if file is not None:
            command.extend(["-f", str(file)])
        else:
            command.extend(["-c", sql or ""])
        return subprocess.run(
            command,
            env=cls.env,
            capture_output=True,
            text=True,
            check=False,
        )

    def setUp(self):
        self.database = "exaearn_test_backup_" + secrets.token_hex(6)
        self.database_created = False
        try:
            result = self._run_psql(
                "postgres",
                f'CREATE DATABASE "{self.database}";',
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            self.database_created = True
            self._seed_complete_database()
        except Exception:
            self._drop_database()
            raise

    def tearDown(self):
        self._drop_database()

    def _drop_database(self):
        database = getattr(self, "database", None)
        if (
            getattr(self, "database_created", False)
            and database is not None
            and re.fullmatch(r"exaearn_test_backup_[a-f0-9]{12}", database)
        ):
            result = self._run_psql(
                "postgres",
                f'DROP DATABASE IF EXISTS "{database}";',
            )
            if result.returncode:
                raise RuntimeError(f"Could not remove disposable test database: {result.stderr}")
            self.database_created = False

    def _seed_complete_database(self):
        result = self._run_psql(
            self.database,
            """
            CREATE SCHEMA reward_service;
            CREATE TABLE public.migrations (migration text, batch integer);
            CREATE TABLE public.users (id bigint);
            CREATE TABLE public.accounts (id bigint);
            CREATE TABLE public.ledger_transactions (id bigint);
            CREATE TABLE public.ledger_entries (id bigint);
            CREATE TABLE reward_service.reward_migrations (migration text, batch integer);
            CREATE TABLE reward_service.daily_checkins (id bigint);
            CREATE TABLE reward_service.user_points (id bigint);
            INSERT INTO public.migrations VALUES
              ('2026_04_30_080000_create_double_entry_ledger_tables', 1);
            INSERT INTO reward_service.reward_migrations VALUES
              ('2026_05_11_000001_create_daily_reward_tables', 1);
            """,
        )
        self.assertEqual(result.returncode, 0, result.stderr)

    def _run_preflight(self, expected_database=None):
        return self._run_psql(
            self.database,
            expected_database=expected_database or self.database,
            file=PREFLIGHT,
        )

    def test_complete_api_and_reward_baseline_passes(self):
        result = self._run_preflight()
        self.assertEqual(result.returncode, 0, result.stderr)
        metadata = json.loads(result.stdout.strip())
        self.assertEqual(metadata["database"], self.database)
        self.assertTrue(metadata["migration_history"]["api"])
        self.assertTrue(metadata["migration_history"]["reward"])

    def test_rejects_missing_required_relations_and_migration_records(self):
        incomplete_states = (
            "DROP TABLE public.migrations;",
            "DELETE FROM public.migrations;",
            "INSERT INTO public.migrations VALUES ('other_migration', 2); "
            "DELETE FROM public.migrations WHERE migration = "
            "'2026_04_30_080000_create_double_entry_ledger_tables';",
            "DROP TABLE public.ledger_transactions;",
            "DROP TABLE reward_service.reward_migrations;",
            "DELETE FROM reward_service.reward_migrations;",
            "INSERT INTO reward_service.reward_migrations VALUES ('other_migration', 2); "
            "DELETE FROM reward_service.reward_migrations WHERE migration = "
            "'2026_05_11_000001_create_daily_reward_tables';",
            "DROP TABLE reward_service.daily_checkins;",
        )
        for statement in incomplete_states:
            with self.subTest(statement=statement):
                dropped = self._run_psql("postgres", f'DROP DATABASE "{self.database}";')
                self.assertEqual(dropped.returncode, 0, dropped.stderr)
                self.database_created = False
                created = self._run_psql("postgres", f'CREATE DATABASE "{self.database}";')
                self.assertEqual(created.returncode, 0, created.stderr)
                self.database_created = True
                self._seed_complete_database()
                changed = self._run_psql(self.database, statement)
                self.assertEqual(changed.returncode, 0, changed.stderr)

                result = self._run_preflight()
                self.assertNotEqual(result.returncode, 0)
                self.assertIn("Backup preflight failed", result.stderr)

    def test_rejects_a_database_name_mismatch(self):
        result = self._run_preflight(expected_database="exaearn_test_wrong_database")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("does not match DB_DATABASE", result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
