import hashlib
import io
import json
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

from infrastructure.production.hetzner.safe_extract_storage_archive import (
    UnsafeArchiveError,
    extract_storage_archive,
)


ROOT = Path(__file__).resolve().parents[2]
EXTRACTOR = (
    ROOT
    / "infrastructure"
    / "production"
    / "hetzner"
    / "safe_extract_storage_archive.py"
)
RESTORE_SCRIPT = ROOT / "infrastructure" / "production" / "hetzner" / "restore-drill.sh"
BACKUP_SCRIPT = ROOT / "infrastructure" / "production" / "hetzner" / "backup.sh"
BUNDLE_EXTRACTOR = (
    ROOT
    / "infrastructure"
    / "production"
    / "hetzner"
    / "safe_extract_backup_bundle.py"
)

BUNDLE_FILES = (
    "database.dump",
    "globals.sql",
    "api-storage.tar.gz",
    "reward-storage.tar.gz",
    "caddy-data.tar.gz",
    "caddy-config.tar.gz",
    "redis.rdb",
    "production-compose.yaml",
    "production-caddy.conf",
    "production-nginx.conf",
    "production-reward-nginx.conf",
    "production-postgres-init.sql",
    "production-postgres-reward-check.sql",
    "production-postgres-reward-grants.sql",
    "production-financial-invariants.sql",
    "production-backup-preflight.sql",
    "production-schema-catalog-postgresql16.json",
    "backup-manifest.json",
)


class HetznerRestoreArchiveTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.root = Path(self.temp_dir.name)
        self.archive_path = self.root / "storage.tar.gz"
        self.destination = self.root / "destination"
        self.destination.mkdir()

    def tearDown(self):
        self.temp_dir.cleanup()

    @staticmethod
    def _directory(name):
        member = tarfile.TarInfo(name)
        member.type = tarfile.DIRTYPE
        return member, None

    @staticmethod
    def _file(name, contents=b"test"):
        member = tarfile.TarInfo(name)
        member.type = tarfile.REGTYPE
        member.size = len(contents)
        return member, contents

    def _write_archive(self, entries):
        with tarfile.open(self.archive_path, mode="w:gz") as archive:
            for member, contents in entries:
                data = io.BytesIO(contents) if contents is not None else None
                archive.addfile(member, data)

    def test_extracts_regular_app_storage_files(self):
        self._write_archive(
            [
                self._directory("app/"),
                self._directory("app/uploads/"),
                self._file("app/uploads/example.txt", b"stored"),
            ]
        )

        extract_storage_archive(self.archive_path, self.destination)

        self.assertEqual(
            (self.destination / "app" / "uploads" / "example.txt").read_bytes(),
            b"stored",
        )

    def test_extracts_caddy_state_archives_with_storage_safety_rules(self):
        for archive_name, directories, relative_path in (
            ("caddy-data.tar.gz", ("app/", "app/certificates/"), "app/certificates/test.pem"),
            ("caddy-config.tar.gz", ("app/",), "app/autosave.json"),
        ):
            with self.subTest(archive=archive_name):
                archive_path = self.root / archive_name
                destination = self.root / archive_name.replace(".tar.gz", "-extract")
                destination.mkdir()
                member = tarfile.TarInfo(relative_path)
                contents = b"test-state"
                member.size = len(contents)
                with tarfile.open(archive_path, mode="w:gz") as archive:
                    for directory in directories:
                        archive.addfile(self._directory(directory)[0])
                    archive.addfile(member, io.BytesIO(contents))

                extract_storage_archive(archive_path, destination)

                self.assertEqual(
                    (destination / Path(relative_path)).read_bytes(),
                    contents,
                )

    def test_rejects_traversal_before_extracting_any_member(self):
        self._write_archive(
            [
                self._directory("app/"),
                self._file("app/valid.txt"),
                self._file("app/../../escaped.txt", b"outside"),
            ]
        )

        with self.assertRaises(UnsafeArchiveError):
            extract_storage_archive(self.archive_path, self.destination)

        self.assertEqual(list(self.destination.iterdir()), [])
        self.assertFalse((self.root / "escaped.txt").exists())

    def test_rejects_absolute_paths_and_members_outside_app(self):
        for unsafe_name in ("/tmp/exaearn-restore-escape", "etc/passwd"):
            with self.subTest(member=unsafe_name):
                self._write_archive(
                    [
                        self._directory("app/"),
                        self._file(unsafe_name),
                    ]
                )

                with self.assertRaises(UnsafeArchiveError):
                    extract_storage_archive(self.archive_path, self.destination)

                self.assertEqual(list(self.destination.iterdir()), [])

    def test_rejects_symbolic_and_hard_links(self):
        for member_type in (tarfile.SYMTYPE, tarfile.LNKTYPE):
            with self.subTest(member_type=member_type):
                link = tarfile.TarInfo("app/escape")
                link.type = member_type
                link.linkname = "../../outside"
                self._write_archive([self._directory("app/"), (link, None)])

                with self.assertRaises(UnsafeArchiveError):
                    extract_storage_archive(self.archive_path, self.destination)

                self.assertEqual(list(self.destination.iterdir()), [])

    def test_command_line_refuses_unsafe_archives(self):
        self._write_archive(
            [
                self._directory("app/"),
                self._file("app/../../escaped.txt", b"outside"),
            ]
        )

        result = subprocess.run(
            [sys.executable, str(EXTRACTOR), str(self.archive_path), str(self.destination)],
            capture_output=True,
            text=True,
            check=False,
        )

        self.assertEqual(result.returncode, 1, result.stderr)
        self.assertIn("Refusing storage archive", result.stderr)
        self.assertEqual(list(self.destination.iterdir()), [])

    def test_rejects_special_files_duplicates_and_file_ancestors(self):
        fifo = tarfile.TarInfo("app/pipe")
        fifo.type = tarfile.FIFOTYPE
        duplicate = self._file("app/repeated.txt")
        parent_file = self._file("app/not-a-directory")

        unsafe_archives = (
            [self._directory("app/"), (fifo, None)],
            [self._directory("app/"), duplicate, self._file("app/repeated.txt")],
            [
                self._directory("app/"),
                parent_file,
                self._file("app/not-a-directory/child.txt"),
            ],
        )
        for entries in unsafe_archives:
            with self.subTest(entries=[member.name for member, _ in entries]):
                self._write_archive(entries)

                with self.assertRaises(UnsafeArchiveError):
                    extract_storage_archive(self.archive_path, self.destination)

                self.assertEqual(list(self.destination.iterdir()), [])

    def test_restore_drill_uses_the_safe_extractor(self):
        script = RESTORE_SCRIPT.read_text(encoding="utf-8")

        self.assertIn("safe_extract_storage_archive.py", script)
        self.assertNotIn('tar -xzf "$STORAGE_DUMP"', script)

    def test_restore_drill_requires_offhost_private_identity(self):
        script = RESTORE_SCRIPT.read_text(encoding="utf-8")

        self.assertIn("if [[ -e /srv/exaearn/backend.env ]]", script)
        self.assertIn('IDENTITY_FILE="${HETZNER_BACKUP_IDENTITY_FILE:-}"', script)
        self.assertIn('"$(id -u):700"', script)
        self.assertIn('"$(id -u):600"', script)
        self.assertNotIn('IDENTITY_FILE" != "/etc/exaearn/secrets/backup_identity"', script)

    def test_backup_encrypts_and_offsite_verifies_all_financial_state(self):
        backup = BACKUP_SCRIPT.read_text(encoding="utf-8")
        restore = RESTORE_SCRIPT.read_text(encoding="utf-8")

        for component in (
            "database.dump", "globals.sql", "api-storage.tar.gz", "reward-storage.tar.gz",
            "caddy-data.tar.gz", "caddy-config.tar.gz", "redis.rdb",
            "production-compose.yaml", "production-caddy.conf", "production-nginx.conf",
            "production-reward-nginx.conf", "production-postgres-init.sql",
            "production-postgres-reward-check.sql", "production-postgres-reward-grants.sql",
            "production-financial-invariants.sql", "production-backup-preflight.sql",
            "backup-manifest.json",
        ):
            self.assertIn(component, backup)
        self.assertIn('age -r "$RECIPIENT"', backup)
        self.assertIn("rclone copyto --immutable", backup)
        self.assertIn('rclone copyto "$remote_bundle" "$verified_bundle"', backup)
        self.assertIn('rclone copyto "$remote_checksum" "$verified_checksum"', backup)
        self.assertIn("verify_backup_readback.py", backup)
        self.assertIn("write_backup_manifest.py", backup)
        self.assertIn("--verify-migrations", backup)
        self.assertLess(
            backup.index("--verify-migrations"),
            backup.index("set_phase postgres_dump"),
        )
        self.assertIn("assert_compose_container", backup)
        self.assertIn("backup_event=failed", backup)
        self.assertNotIn("set -x", backup)
        self.assertNotIn("BASH_COMMAND", backup)
        self.assertNotIn("rclone check --download", backup)
        self.assertIn('sha256sum -c "$(basename "$BUNDLE_FILE").sha256"', restore)
        self.assertIn("production-backup-preflight.sql", restore)
        self.assertIn("--verify-restored-history", restore)
        self.assertIn("financial-invariants.sql", restore)
        self.assertIn("INFO keyspace", restore)
        self.assertIn("safe_extract_backup_bundle.py", restore)
        self.assertIn("caddy-data.tar.gz", restore)
        self.assertIn("caddy-config.tar.gz", restore)
        self.assertIn("--network none", restore)
        self.assertNotIn("docker compose", restore)
        self.assertNotIn("EXAEARN_RESTORE_UNCHECKSUMMED_APPROVED", restore)

    def test_bundle_extractor_rejects_traversal_and_checksum_mismatch(self):
        data = self._valid_bundle_payload()
        checksums = self._checksums(data)
        self._write_bundle(
            [*[(name, data[name]) for name in BUNDLE_FILES], ("SHA256SUMS", checksums)]
        )
        result = subprocess.run(
            [sys.executable, str(BUNDLE_EXTRACTOR), str(self.archive_path), str(self.destination)],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.destination / "database.dump").read_bytes(), b"database.dump")

        self.destination.joinpath("database.dump").unlink()
        for child in self.destination.iterdir():
            child.unlink()
        self.destination.rmdir()
        self.destination.mkdir()
        self._write_bundle(
            [
                *[(name, data[name]) for name in BUNDLE_FILES],
                ("SHA256SUMS", checksums),
                ("../escape", b"no"),
            ]
        )
        result = subprocess.run(
            [sys.executable, str(BUNDLE_EXTRACTOR), str(self.archive_path), str(self.destination)],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, 1)
        self.assertEqual(list(self.destination.iterdir()), [])

    def test_bundle_extractor_rejects_corrupted_payload(self):
        data = self._valid_bundle_payload()
        checksums = self._checksums(data)
        data["database.dump"] = b"corrupt"
        self._write_bundle(
            [*[(name, data[name]) for name in BUNDLE_FILES], ("SHA256SUMS", checksums)]
        )
        result = subprocess.run(
            [sys.executable, str(BUNDLE_EXTRACTOR), str(self.archive_path), str(self.destination)],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, 1)
        self.assertIn("checksum mismatch", result.stderr)

    def test_bundle_extractor_rejects_link_members_before_extraction(self):
        data = self._valid_bundle_payload()
        checksums = self._checksums(data)
        with tarfile.open(self.archive_path, mode="w:gz") as archive:
            for name in BUNDLE_FILES:
                if name == "database.dump":
                    link = tarfile.TarInfo(name)
                    link.type = tarfile.SYMTYPE
                    link.linkname = "../outside"
                    archive.addfile(link)
                    continue
                member = tarfile.TarInfo(name)
                member.size = len(data[name])
                archive.addfile(member, io.BytesIO(data[name]))
            manifest = tarfile.TarInfo("SHA256SUMS")
            manifest.size = len(checksums)
            archive.addfile(manifest, io.BytesIO(checksums))

        result = subprocess.run(
            [sys.executable, str(BUNDLE_EXTRACTOR), str(self.archive_path), str(self.destination)],
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(result.returncode, 1)
        self.assertEqual(list(self.destination.iterdir()), [])

    def test_bundle_extractor_rejects_manifest_artifact_hash_mismatch(self):
        data = self._valid_bundle_payload()
        manifest = json.loads(data["backup-manifest.json"])
        manifest["artifact_sha256"]["database.dump"] = "0" * 64
        data["backup-manifest.json"] = json.dumps(manifest).encode("utf-8")
        checksums = self._checksums(data)
        self._write_bundle(
            [*[(name, data[name]) for name in BUNDLE_FILES], ("SHA256SUMS", checksums)]
        )

        result = subprocess.run(
            [sys.executable, str(BUNDLE_EXTRACTOR), str(self.archive_path), str(self.destination)],
            capture_output=True,
            text=True,
            check=False,
        )

        self.assertEqual(result.returncode, 1)
        self.assertIn("artifact checksums do not match", result.stderr)

    def test_bundle_extractor_rejects_incomplete_migration_history(self):
        data = self._valid_bundle_payload()
        manifest = json.loads(data["backup-manifest.json"])
        manifest["migration_history"]["api"].pop()
        data["backup-manifest.json"] = json.dumps(manifest).encode("utf-8")
        self._write_bundle(
            [*[(name, data[name]) for name in BUNDLE_FILES], ("SHA256SUMS", self._checksums(data))]
        )

        result = subprocess.run(
            [sys.executable, str(BUNDLE_EXTRACTOR), str(self.archive_path), str(self.destination)],
            capture_output=True,
            text=True,
            check=False,
        )

        self.assertEqual(result.returncode, 1)
        self.assertIn("does not match its source inventory", result.stderr)

    def test_wal_upload_removes_local_archive_only_after_remote_verification(self):
        script = (ROOT / "infrastructure" / "production" / "hetzner" / "wal-archive-upload.sh").read_text(
            encoding="utf-8"
        )
        wal_verification = script.index('rclone check --download "$encrypted_temp" "$remote_file"')
        checksum_verification = script.index('rclone check --download "$checksum_temp" "$remote_checksum"')
        local_removal = script.index('rm -f -- "$wal_file"')

        self.assertLess(wal_verification, local_removal)
        self.assertLess(checksum_verification, local_removal)
        self.assertIn("rclone copyto --immutable", script)

    def _write_bundle(self, entries):
        with tarfile.open(self.archive_path, mode="w:gz") as archive:
            for name, contents in entries:
                member = tarfile.TarInfo(name)
                member.type = tarfile.REGTYPE
                member.size = len(contents)
                archive.addfile(member, io.BytesIO(contents))

    @staticmethod
    def _checksums(data):
        return "\n".join(
            f"{hashlib.sha256(data[name]).hexdigest()}  {name}"
            for name in BUNDLE_FILES
        ).encode("ascii")

    @staticmethod
    def _valid_bundle_payload():
        data = {
            name: name.encode("ascii")
            for name in BUNDLE_FILES
            if name not
            in ("backup-manifest.json", "production-schema-catalog-postgresql16.json")
        }
        data["production-schema-catalog-postgresql16.json"] = json.dumps({
            "format_version": 1,
            "postgresql_major": 16,
            "schema_catalog_sha256": "a11caeab4e993ce8c96dfb898feca8c564db29e606358e6d199df93dca36d458",
            "schemas": ["public", "reward_service"],
            "counts": {
                "tables": 1,
                "columns": 1,
                "indexes": 0,
                "constraints": 0,
                "foreign_keys": 0,
            },
        }).encode("utf-8")
        release_dir = "/srv/exaearn/releases/" + ("a" * 40)
        working_dir = f"{release_dir}/infrastructure/production/backend"
        expected_tables = [
            "public.migrations",
            "public.users",
            "public.accounts",
            "public.ledger_transactions",
            "public.ledger_entries",
            "reward_service.reward_migrations",
            "reward_service.daily_checkins",
            "reward_service.user_points",
        ]
        manifest = {
            "format_version": 3,
            "created_at_utc": "2026-12-27T00:00:00Z",
            "database": "exaearn_production",
            "schemas": ["public", "reward_service"],
            "schema_catalog_sha256": "a11caeab4e993ce8c96dfb898feca8c564db29e606358e6d199df93dca36d458",
            "schema_catalog": {
                "schemas": ["public", "reward_service"],
                "tables": [{"schema": "public", "name": "users", "kind": "table"}],
                "columns": [{"schema": "public", "table": "users", "name": "id"}],
                "indexes": [],
                "constraints": [],
                "foreign_keys": [],
            },
            "expected_tables": expected_tables,
            "migration_history": {
                "api": [
                    {
                        "migration": "2026_04_30_080000_create_double_entry_ledger_tables",
                        "batch": 1,
                    },
                    {
                        "migration": "2026_05_01_000001_create_notifications_table",
                        "batch": 1,
                    },
                ],
                "reward": [
                    {
                        "migration": "2026_05_08_204403_create_activity_logs_table",
                        "batch": 1,
                    },
                    {
                        "migration": "2026_05_11_000001_create_daily_reward_tables",
                        "batch": 1,
                    },
                ],
            },
            "expected_migrations": {
                "api": [
                    "2026_04_30_080000_create_double_entry_ledger_tables",
                    "2026_05_01_000001_create_notifications_table",
                ],
                "reward": [
                    "2026_05_08_204403_create_activity_logs_table",
                    "2026_05_11_000001_create_daily_reward_tables",
                ],
            },
            "postgres": {
                "project": "exaearn-production",
                "service": "postgres",
                "working_dir": working_dir,
                "config_files": f"{working_dir}/compose.yaml",
                "release_dir": release_dir,
                "release_id": Path(release_dir).name,
                "container_id": "1" * 64,
            },
            "redis": {
                "project": "exaearn-production",
                "service": "redis",
                "working_dir": working_dir,
                "config_files": f"{working_dir}/compose.yaml",
                "release_dir": release_dir,
                "release_id": Path(release_dir).name,
                "container_id": "2" * 64,
                "keyspace_counts": {"0": 0, "1": 2},
                "configured_database_count": 2,
                "keyspace_counts_observed_at_utc": "2026-12-27T00:00:00Z",
                "keyspace_counts_are_pre_snapshot_observations": True,
            },
            "backup_script_compose_dir": working_dir,
            "artifact_sha256": {
                name: hashlib.sha256(contents).hexdigest()
                for name, contents in data.items()
            },
            "encrypted_bundle_checksum": {
                "file": "adjacent .sha256 sidecar",
                "computed_after_encryption": True,
            },
        }
        data["backup-manifest.json"] = json.dumps(manifest).encode("utf-8")
        return data


if __name__ == "__main__":
    unittest.main()
