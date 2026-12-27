#!/usr/bin/env python3

import hashlib
import json
import re
import shutil
import sys
import tarfile
from pathlib import Path, PurePosixPath


CHECKSUM_FILES = {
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
}
ALLOWED_MEMBERS = CHECKSUM_FILES | {"SHA256SUMS"}


class UnsafeBackupBundleError(ValueError):
    pass


def _validated_members(archive):
    members = archive.getmembers()
    if {member.name for member in members} != ALLOWED_MEMBERS or len(members) != len(ALLOWED_MEMBERS):
        raise UnsafeBackupBundleError("backup bundle must contain exactly the expected files")
    for member in members:
        if not member.isfile() or member.issparse():
            raise UnsafeBackupBundleError(f"unsupported backup member type: {member.name!r}")
    return members


def _verify_checksums(destination):
    checksum_file = destination / "SHA256SUMS"
    expected = {}
    for line in checksum_file.read_text(encoding="ascii").splitlines():
        match = re.fullmatch(r"([0-9a-f]{64})  ([A-Za-z0-9._-]+)", line)
        if not match:
            raise UnsafeBackupBundleError("backup checksum manifest is malformed")
        digest, name = match.groups()
        if name not in CHECKSUM_FILES or name in expected:
            raise UnsafeBackupBundleError("backup checksum manifest has an unexpected or duplicate entry")
        expected[name] = digest
    if set(expected) != CHECKSUM_FILES:
        raise UnsafeBackupBundleError("backup checksum manifest is incomplete")

    for name, digest in expected.items():
        hasher = hashlib.sha256()
        with (destination / name).open("rb") as source:
            while True:
                chunk = source.read(1024 * 1024)
                if not chunk:
                    break
                hasher.update(chunk)
        actual = hasher.hexdigest()
        if actual != digest:
            raise UnsafeBackupBundleError(f"backup checksum mismatch: {name}")
    return expected


def _verify_backup_manifest(destination, checksums):
    try:
        manifest = json.loads(
            (destination / "backup-manifest.json").read_text(encoding="utf-8")
        )
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise UnsafeBackupBundleError("backup metadata manifest is malformed") from error

    if not isinstance(manifest, dict) or manifest.get("format_version") != 3:
        raise UnsafeBackupBundleError("backup metadata manifest version is unsupported")
    if not isinstance(manifest.get("database"), str) or not manifest["database"]:
        raise UnsafeBackupBundleError("backup metadata manifest has no database name")
    if not isinstance(manifest.get("schemas"), list) or not all(
        isinstance(schema, str) for schema in manifest["schemas"]
    ):
        raise UnsafeBackupBundleError("backup metadata manifest has invalid schemas")
    if not {"public", "reward_service"}.issubset(set(manifest["schemas"])):
        raise UnsafeBackupBundleError("backup metadata manifest is missing an application schema")
    catalog = manifest.get("schema_catalog")
    if (
        not isinstance(catalog, dict)
        or catalog.get("schemas") != ["public", "reward_service"]
        or any(not isinstance(catalog.get(section), list) for section in (
            "tables", "columns", "indexes", "constraints", "foreign_keys"
        ))
        or not catalog.get("tables")
        or not catalog.get("columns")
    ):
        raise UnsafeBackupBundleError("backup metadata manifest has incomplete PostgreSQL schema catalog")
    catalog_digest = manifest.get("schema_catalog_sha256")
    if not isinstance(catalog_digest, str) or not re.fullmatch(r"[0-9a-f]{64}", catalog_digest):
        raise UnsafeBackupBundleError("backup metadata manifest has invalid schema catalog digest")
    encoded = json.dumps(catalog, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode("ascii")
    if hashlib.sha256(encoded).hexdigest() != catalog_digest:
        raise UnsafeBackupBundleError("backup metadata manifest schema catalog digest mismatch")

    try:
        contract = json.loads(
            (destination / "production-schema-catalog-postgresql16.json").read_text(encoding="utf-8")
        )
    except (OSError, UnicodeError, json.JSONDecodeError) as error:
        raise UnsafeBackupBundleError(
            "PostgreSQL schema catalog contract is malformed"
        ) from error
    if (
        not isinstance(contract, dict)
        or contract.get("format_version") != 1
        or contract.get("postgresql_major") != 16
        or contract.get("schemas") != ["public", "reward_service"]
        or contract.get("schema_catalog_sha256") != catalog_digest
        or not isinstance(contract.get("counts"), dict)
    ):
        raise UnsafeBackupBundleError(
            "PostgreSQL schema catalog contract does not match the backup manifest"
        )
    for section in ("tables", "columns", "indexes", "constraints", "foreign_keys"):
        if contract["counts"].get(section) != len(catalog[section]):
            raise UnsafeBackupBundleError(
                "PostgreSQL schema catalog contract counts do not match the backup"
            )
    if not isinstance(manifest.get("expected_tables"), list) or not all(
        isinstance(table, str) for table in manifest["expected_tables"]
    ):
        raise UnsafeBackupBundleError("backup metadata manifest has invalid expected tables")
    required_tables = {
        "public.migrations",
        "public.users",
        "public.accounts",
        "public.ledger_transactions",
        "public.ledger_entries",
        "reward_service.reward_migrations",
        "reward_service.daily_checkins",
        "reward_service.user_points",
    }
    if not required_tables.issubset(set(manifest["expected_tables"])):
        raise UnsafeBackupBundleError("backup metadata manifest is missing required tables")

    history = manifest.get("migration_history")
    if not isinstance(history, dict) or any(
        not isinstance(history.get(service), list) or not history[service]
        for service in ("api", "reward")
    ):
        raise UnsafeBackupBundleError("backup metadata manifest has incomplete migration history")
    for service in ("api", "reward"):
        if any(
            not isinstance(entry, dict)
            or not isinstance(entry.get("migration"), str)
            or not entry["migration"]
            or not isinstance(entry.get("batch"), int)
            or isinstance(entry.get("batch"), bool)
            or entry["batch"] < 1
            for entry in history[service]
        ):
            raise UnsafeBackupBundleError("backup metadata manifest has malformed migration history")
    expected_migrations = manifest.get("expected_migrations")
    if not isinstance(expected_migrations, dict) or set(expected_migrations) != {
        "api",
        "reward",
    }:
        raise UnsafeBackupBundleError(
            "backup metadata manifest has no complete migration source inventory"
        )
    migration_name_pattern = re.compile(r"[A-Za-z0-9_]+")
    for service in ("api", "reward"):
        expected_names = expected_migrations[service]
        if (
            not isinstance(expected_names, list)
            or not expected_names
            or any(
                not isinstance(name, str)
                or not migration_name_pattern.fullmatch(name)
                for name in expected_names
            )
            or expected_names != sorted(set(expected_names))
        ):
            raise UnsafeBackupBundleError(
                "backup metadata manifest has an invalid migration source inventory"
            )
        recorded_names = [
            entry["migration"] for entry in history[service]
        ]
        if (
            len(recorded_names) != len(set(recorded_names))
            or set(recorded_names) != set(expected_names)
        ):
            raise UnsafeBackupBundleError(
                f"backup metadata manifest {service} migration history does not "
                "match its source inventory"
            )
    required_migrations = {
        "api": "2026_04_30_080000_create_double_entry_ledger_tables",
        "reward": "2026_05_11_000001_create_daily_reward_tables",
    }
    for service, migration_name in required_migrations.items():
        if migration_name not in {
            entry["migration"] for entry in history[service]
        }:
            raise UnsafeBackupBundleError(
                f"backup metadata manifest is missing the required {service} migration"
            )

    postgres_source = manifest.get("postgres")
    if not isinstance(postgres_source, dict):
        raise UnsafeBackupBundleError("backup metadata manifest has invalid PostgreSQL provenance")
    release_dir = postgres_source.get("release_dir")
    working_dir = postgres_source.get("working_dir")
    config_files = postgres_source.get("config_files")
    release_path = PurePosixPath(release_dir) if isinstance(release_dir, str) else None
    if (
        release_path is None
        or release_path.parent != PurePosixPath("/srv/exaearn/releases")
        or release_path.name in ("", ".", "..")
        or not isinstance(working_dir, str)
        or working_dir != f"{release_dir}/infrastructure/production/backend"
        or not isinstance(config_files, str)
        or config_files != f"{working_dir}/compose.yaml"
        or postgres_source.get("release_id") != release_path.name
        or manifest.get("backup_script_compose_dir") != working_dir
    ):
        raise UnsafeBackupBundleError("backup metadata manifest has invalid release provenance")

    for service in ("postgres", "redis"):
        source = manifest.get(service)
        if (
            not isinstance(source, dict)
            or source.get("project") != "exaearn-production"
            or source.get("release_dir") != release_dir
            or not isinstance(source.get("container_id"), str)
            or not re.fullmatch(r"[0-9a-f]{12,64}", source["container_id"])
            or source.get("working_dir") != working_dir
            or source.get("config_files") != config_files
            or source.get("release_id") != release_path.name
        ):
            raise UnsafeBackupBundleError("backup metadata manifest has invalid Compose provenance")
    if manifest["postgres"].get("service") != "postgres" \
      or manifest["redis"].get("service") != "redis":
        raise UnsafeBackupBundleError("backup metadata manifest has invalid Compose services")

    redis_counts = manifest["redis"].get("keyspace_counts")
    if not isinstance(redis_counts, dict) or not redis_counts or any(
        not isinstance(database, str)
        or not database.isdecimal()
        or not isinstance(count, int)
        or isinstance(count, bool)
        or count < 0
        for database, count in redis_counts.items()
    ):
        raise UnsafeBackupBundleError("backup metadata manifest has invalid Redis keyspace counts")
    database_count = manifest["redis"].get("configured_database_count")
    if (
        not isinstance(database_count, int)
        or isinstance(database_count, bool)
        or database_count < 1
        or set(redis_counts) != {str(index) for index in range(database_count)}
    ):
        raise UnsafeBackupBundleError("backup metadata manifest has incomplete Redis database counts")
    if (
        manifest["redis"].get("keyspace_counts_are_pre_snapshot_observations") is not True
        or not isinstance(manifest["redis"].get("keyspace_counts_observed_at_utc"), str)
    ):
        raise UnsafeBackupBundleError("backup metadata manifest has invalid Redis observation metadata")
    encrypted_checksum = manifest.get("encrypted_bundle_checksum")
    if (
        not isinstance(encrypted_checksum, dict)
        or encrypted_checksum.get("file") != "adjacent .sha256 sidecar"
        or encrypted_checksum.get("computed_after_encryption") is not True
    ):
        raise UnsafeBackupBundleError("backup metadata manifest has invalid encrypted checksum metadata")

    artifact_checksums = manifest.get("artifact_sha256")
    expected_artifact_checksums = {
        name: digest
        for name, digest in checksums.items()
        if name != "backup-manifest.json"
    }
    if artifact_checksums != expected_artifact_checksums:
        raise UnsafeBackupBundleError("backup metadata artifact checksums do not match SHA256SUMS")


def extract_backup_bundle(archive_path, destination):
    destination = Path(destination)
    if destination.is_symlink() or not destination.is_dir():
        raise UnsafeBackupBundleError("extraction destination must be an existing real directory")
    if next(destination.iterdir(), None) is not None:
        raise UnsafeBackupBundleError("extraction destination must be empty")

    with tarfile.open(archive_path, mode="r:gz") as archive:
        members = _validated_members(archive)
        for member in members:
            source = archive.extractfile(member)
            if source is None:
                raise UnsafeBackupBundleError(f"unable to read backup member: {member.name}")
            target = destination / member.name
            with source, target.open("xb") as output:
                shutil.copyfileobj(source, output)
            target.chmod(0o600)
        checksums = _verify_checksums(destination)
        _verify_backup_manifest(destination, checksums)


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 2:
        print("Usage: safe_extract_backup_bundle.py ARCHIVE DESTINATION", file=sys.stderr)
        return 2
    try:
        extract_backup_bundle(argv[0], argv[1])
    except (OSError, UnicodeError, tarfile.TarError, UnsafeBackupBundleError) as error:
        print(f"Refusing backup bundle: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
