#!/usr/bin/env python3

import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath


PAYLOAD_ARTIFACTS = {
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
}
COMPOSE_LABEL_PREFIX = "com.docker.compose."
MIGRATION_NAME_PATTERN = re.compile(r"[A-Za-z0-9_]+")


def canonical_catalog_sha256(catalog):
    validate_schema_catalog(catalog)
    encoded = json.dumps(
        catalog,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    ).encode("ascii")
    return hashlib.sha256(encoded).hexdigest()


def validate_canonical_catalog_contract(metadata, contract_path):
    contract = json.loads(Path(contract_path).read_text(encoding="utf-8"))
    if (
        not isinstance(contract, dict)
        or contract.get("format_version") != 1
        or contract.get("postgresql_major") != 16
        or contract.get("schemas") != ["public", "reward_service"]
        or not re.fullmatch(r"[0-9a-f]{64}", str(contract.get("schema_catalog_sha256", "")))
    ):
        raise ValueError("PostgreSQL schema catalog contract is malformed")
    actual = canonical_catalog_sha256(metadata.get("schema_catalog"))
    if actual != contract["schema_catalog_sha256"]:
        raise ValueError("PostgreSQL schema catalog does not match the canonical Postgre16 contract")
    counts = contract.get("counts")
    if not isinstance(counts, dict):
        raise ValueError("PostgreSQL schema catalog contract counts are malformed")
    catalog = metadata["schema_catalog"]
    if any(counts.get(section) != len(catalog[section]) for section in SCHEMA_CATALOG_SECTIONS):
        raise ValueError("PostgreSQL schema catalog counts do not match the canonical contract")
    return actual


def expected_migrations(directory):
    directory = Path(directory)
    if directory.is_symlink() or not directory.is_dir():
        raise ValueError("migration source directory is missing or unsafe")

    files = sorted(directory.glob("*.php"))
    if not files:
        raise ValueError("migration source directory contains no PHP migrations")

    migrations = []
    for path in files:
        if path.is_symlink() or not path.is_file():
            raise ValueError("migration source contains a non-regular file")
        name = path.stem
        if not MIGRATION_NAME_PATTERN.fullmatch(name):
            raise ValueError("migration source contains an invalid migration name")
        migrations.append(name)

    if len(migrations) != len(set(migrations)):
        raise ValueError("migration source contains duplicate migration names")
    return migrations


def validate_history_against_expected(history, expected):
    if not isinstance(history, dict) or set(history) != {"api", "reward"}:
        raise ValueError("PostgreSQL migration history is malformed")

    for service, migration_names in expected.items():
        entries = history.get(service)
        if not isinstance(entries, list):
            raise ValueError(f"PostgreSQL {service} migration history is malformed")

        actual = []
        for entry in entries:
            if (
                not isinstance(entry, dict)
                or not isinstance(entry.get("migration"), str)
                or not MIGRATION_NAME_PATTERN.fullmatch(entry["migration"])
                or not isinstance(entry.get("batch"), int)
                or isinstance(entry.get("batch"), bool)
                or entry["batch"] < 1
            ):
                raise ValueError(f"PostgreSQL {service} migration history is malformed")
            actual.append(entry["migration"])

        if len(actual) != len(set(actual)):
            raise ValueError(f"PostgreSQL {service} migration history has duplicates")
        if set(actual) != set(migration_names):
            missing = len(set(migration_names) - set(actual))
            unexpected = len(set(actual) - set(migration_names))
            raise ValueError(
                f"PostgreSQL {service} migration history does not match this release "
                f"(missing={missing}, unexpected={unexpected})"
            )


def validate_migration_history(metadata, api_migrations_dir, reward_migrations_dir):
    if not isinstance(metadata, dict):
        raise ValueError("PostgreSQL backup metadata is malformed")
    history = metadata.get("migration_history")
    expected = {
        "api": expected_migrations(api_migrations_dir),
        "reward": expected_migrations(reward_migrations_dir),
    }
    validate_history_against_expected(history, expected)
    return expected


def validate_restored_migration_history(manifest, metadata):
    if not isinstance(manifest, dict) or not isinstance(metadata, dict):
        raise ValueError("restored database migration metadata is malformed")
    expected = manifest.get("expected_migrations")
    if not isinstance(expected, dict) or set(expected) != {"api", "reward"}:
        raise ValueError("backup manifest has no complete migration source inventory")
    for service, migration_names in expected.items():
        if (
            not isinstance(migration_names, list)
            or not migration_names
            or any(
                not isinstance(name, str)
                or not MIGRATION_NAME_PATTERN.fullmatch(name)
                for name in migration_names
            )
            or migration_names != sorted(set(migration_names))
        ):
            raise ValueError("backup manifest has an invalid migration source inventory")

    restored_history = metadata.get("migration_history")
    validate_history_against_expected(restored_history, expected)
    if manifest.get("migration_history") != restored_history:
        raise ValueError("restored migration history differs from the backup manifest")


SCHEMA_CATALOG_SECTIONS = ("tables", "columns", "indexes", "constraints", "foreign_keys")


def validate_schema_catalog(catalog):
    if not isinstance(catalog, dict):
        raise ValueError("PostgreSQL schema catalog is malformed")
    if catalog.get("schemas") != ["public", "reward_service"]:
        raise ValueError("PostgreSQL schema catalog has unexpected schemas")
    for section in SCHEMA_CATALOG_SECTIONS:
        if not isinstance(catalog.get(section), list):
            raise ValueError(f"PostgreSQL schema catalog {section} is malformed")
    if not catalog["tables"] or not catalog["columns"]:
        raise ValueError("PostgreSQL schema catalog is incomplete")


def validate_restored_schema_catalog(manifest, metadata):
    manifest_catalog = manifest.get("schema_catalog")
    restored_catalog = metadata.get("schema_catalog")
    validate_schema_catalog(manifest_catalog)
    validate_schema_catalog(restored_catalog)
    if manifest_catalog != restored_catalog:
        raise ValueError("restored PostgreSQL schema catalog differs from the backup manifest")


def parse_keyspace_info(info, database_count):
    if not isinstance(database_count, int) or database_count < 1 or database_count > 1024:
        raise ValueError("Redis configured database count is invalid")

    counts = {str(index): 0 for index in range(database_count)}
    seen = set()
    for line in info.splitlines():
        if not line.startswith("db"):
            continue
        match = re.fullmatch(r"db([0-9]+):(.+)", line)
        if not match:
            raise ValueError("Redis keyspace information is malformed")
        index, raw_fields = match.groups()
        if index != str(int(index)) or index in seen or int(index) >= database_count:
            raise ValueError("Redis keyspace information has an invalid database index")
        fields = {}
        for field in raw_fields.split(","):
            key, separator, value = field.partition("=")
            if not separator or key in fields:
                raise ValueError("Redis keyspace information is malformed")
            fields[key] = value
        if not re.fullmatch(r"[0-9]+", fields.get("keys", "")):
            raise ValueError("Redis keyspace key count is invalid")
        counts[index] = int(fields["keys"])
        seen.add(index)
    return counts


def validate_container_labels(labels, service):
    if not isinstance(labels, dict):
        raise ValueError("Docker Compose container labels are missing")
    expected = {
        "com.docker.compose.project": "exaearn-production",
        "com.docker.compose.service": service,
    }
    if any(labels.get(key) != value for key, value in expected.items()):
        raise ValueError(f"container is not the expected Compose {service} service")

    working_dir = labels.get(f"{COMPOSE_LABEL_PREFIX}project.working_dir", "")
    config_files = labels.get(f"{COMPOSE_LABEL_PREFIX}project.config_files", "")
    if not working_dir.startswith("/") or not config_files:
        raise ValueError("Compose runtime release labels are incomplete")
    normalized_working_dir = str(PurePosixPath(working_dir))
    normalized_config_files = ",".join(
        str(PurePosixPath(path)) for path in config_files.split(",")
    )
    path = PurePosixPath(normalized_working_dir)
    if path.name != "backend" or tuple(path.parts[-3:]) != (
        "infrastructure",
        "production",
        "backend",
    ):
        raise ValueError("Compose runtime working directory is not a production release")
    if normalized_config_files != f"{normalized_working_dir}/compose.yaml":
        raise ValueError("Compose runtime config does not match the production release")
    release_dir = str(PurePosixPath(*path.parts[:-3]))
    if not release_dir.startswith("/"):
        raise ValueError("Compose runtime release directory is invalid")
    return {
        "project": "exaearn-production",
        "service": service,
        "working_dir": normalized_working_dir,
        "config_files": normalized_config_files,
        "release_dir": release_dir,
        "release_id": PurePosixPath(release_dir).name,
    }


def _sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def build_manifest(
    payload_dir,
    postgres_metadata,
    redis_keyspace_counts,
    postgres_labels,
    redis_labels,
    postgres_container_id,
    redis_container_id,
    backup_compose_dir,
    redis_keyspace_observed_at,
    api_migrations_dir,
    reward_migrations_dir,
):
    if not isinstance(postgres_metadata, dict):
        raise ValueError("PostgreSQL backup metadata is malformed")
    for key in ("database", "schemas", "expected_tables", "migration_history", "schema_catalog"):
        if key not in postgres_metadata:
            raise ValueError(f"PostgreSQL backup metadata is missing {key}")
    validate_schema_catalog(postgres_metadata["schema_catalog"])
    if not isinstance(postgres_metadata["database"], str) or not postgres_metadata["database"]:
        raise ValueError("PostgreSQL database name is invalid")
    if not isinstance(postgres_metadata["schemas"], list):
        raise ValueError("PostgreSQL schema metadata is invalid")
    if not isinstance(postgres_metadata["expected_tables"], list):
        raise ValueError("PostgreSQL expected-table metadata is invalid")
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
    if not required_tables.issubset(set(postgres_metadata["expected_tables"])):
        raise ValueError("PostgreSQL expected-table metadata is incomplete")
    history = postgres_metadata["migration_history"]
    if not isinstance(history, dict) or any(
        not isinstance(history.get(service), list) or not history[service]
        for service in ("api", "reward")
    ):
        raise ValueError("PostgreSQL migration history is incomplete")
    expected_migration_history = validate_migration_history(
        postgres_metadata,
        api_migrations_dir,
        reward_migrations_dir,
    )
    required_migrations = {
        "api": "2026_04_30_080000_create_double_entry_ledger_tables",
        "reward": "2026_05_11_000001_create_daily_reward_tables",
    }
    for service, migration_name in required_migrations.items():
        if not any(
            isinstance(entry, dict) and entry.get("migration") == migration_name
            for entry in history[service]
        ):
            raise ValueError(f"PostgreSQL {service} migration baseline is missing")

    postgres_source = validate_container_labels(postgres_labels, "postgres")
    redis_source = validate_container_labels(redis_labels, "redis")
    if (
        postgres_source["working_dir"] != redis_source["working_dir"]
        or postgres_source["config_files"] != redis_source["config_files"]
        or postgres_source["release_dir"] != redis_source["release_dir"]
    ):
        raise ValueError("PostgreSQL and Redis are running from different Compose releases")

    payload_dir = Path(payload_dir)
    artifacts = {}
    for path in sorted(payload_dir.iterdir()):
        if path.is_symlink() or not path.is_file():
            raise ValueError("backup payload contains a non-regular artifact")
        artifacts[path.name] = _sha256(path)
    if set(artifacts) != PAYLOAD_ARTIFACTS:
        raise ValueError("backup payload does not contain exactly the expected artifacts")

    return {
        "format_version": 3,
        "created_at_utc": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "database": postgres_metadata["database"],
        "schemas": postgres_metadata["schemas"],
        "expected_tables": postgres_metadata["expected_tables"],
        "schema_catalog": postgres_metadata["schema_catalog"],
        "schema_catalog_sha256": canonical_catalog_sha256(postgres_metadata["schema_catalog"]),
        "migration_history": history,
        "expected_migrations": expected_migration_history,
        "postgres": {
            **postgres_source,
            "container_id": postgres_container_id,
        },
        "redis": {
            **redis_source,
            "container_id": redis_container_id,
            "keyspace_counts": redis_keyspace_counts,
            "configured_database_count": len(redis_keyspace_counts),
            "keyspace_counts_observed_at_utc": redis_keyspace_observed_at,
            "keyspace_counts_are_pre_snapshot_observations": True,
        },
        "backup_script_compose_dir": backup_compose_dir,
        "artifact_sha256": artifacts,
        "encrypted_bundle_checksum": {
            "file": "adjacent .sha256 sidecar",
            "computed_after_encryption": True,
        },
    }


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv and argv[0] == "--verify-migrations":
        if len(argv) != 4:
            print(
                "Usage: write_backup_manifest.py --verify-migrations "
                "DB_METADATA_JSON API_MIGRATIONS_DIR REWARD_MIGRATIONS_DIR",
                file=sys.stderr,
            )
            return 2
        try:
            metadata = json.loads(Path(argv[1]).read_text(encoding="utf-8"))
            validate_migration_history(metadata, argv[2], argv[3])
        except (OSError, UnicodeError, json.JSONDecodeError, ValueError, KeyError) as error:
            print(f"Backup migration preflight failed: {error}", file=sys.stderr)
            return 1
        return 0

    if argv and argv[0] == "--verify-schema-catalog":
        if len(argv) != 3:
            print(
                "Usage: write_backup_manifest.py --verify-schema-catalog "
                "DB_METADATA_JSON SCHEMA_CATALOG_CONTRACT_JSON",
                file=sys.stderr,
            )
            return 2
        try:
            metadata = json.loads(Path(argv[1]).read_text(encoding="utf-8"))
            validate_canonical_catalog_contract(metadata, argv[2])
        except (OSError, UnicodeError, json.JSONDecodeError, ValueError, KeyError) as error:
            print(f"Canonical PostgreSQL schema catalog validation failed: {error}", file=sys.stderr)
            return 1
        return 0

    if argv and argv[0] == "--verify-restored-history":
        if len(argv) not in (3, 4):
            print(
                "Usage: write_backup_manifest.py --verify-restored-history "
                "BACKUP_MANIFEST_JSON RESTORED_DATABASE_METADATA_JSON "
                "[SCHEMA_CATALOG_CONTRACT_JSON]",
                file=sys.stderr,
            )
            return 2
        try:
            manifest = json.loads(Path(argv[1]).read_text(encoding="utf-8"))
            metadata = json.loads(Path(argv[2]).read_text(encoding="utf-8"))
            validate_restored_migration_history(manifest, metadata)
            validate_restored_schema_catalog(manifest, metadata)
            if len(argv) == 4:
                validate_canonical_catalog_contract(metadata, argv[3])
                if manifest.get("schema_catalog_sha256") != canonical_catalog_sha256(metadata["schema_catalog"]):
                    raise ValueError("backup manifest schema catalog digest differs from restored catalog")
        except (OSError, UnicodeError, json.JSONDecodeError, ValueError, KeyError) as error:
            print(f"Restored migration validation failed: {error}", file=sys.stderr)
            return 1
        return 0

    if len(argv) != 12:
        print(
            "Usage: write_backup_manifest.py PAYLOAD_DIR DB_METADATA_JSON "
            "REDIS_INFO REDIS_DATABASE_COUNT POSTGRES_LABELS_JSON "
            "REDIS_LABELS_JSON POSTGRES_ID REDIS_ID BACKUP_COMPOSE_DIR "
            "REDIS_OBSERVED_AT_UTC API_MIGRATIONS_DIR REWARD_MIGRATIONS_DIR",
            file=sys.stderr,
        )
        return 2

    (
        payload_dir,
        database_metadata_path,
        redis_info_path,
        redis_database_count_path,
        postgres_labels_path,
        redis_labels_path,
        postgres_container_id,
        redis_container_id,
        backup_compose_dir,
        redis_keyspace_observed_at,
        api_migrations_dir,
        reward_migrations_dir,
    ) = argv
    try:
        database_metadata = json.loads(
            Path(database_metadata_path).read_text(encoding="utf-8")
        )
        redis_database_count_lines = Path(redis_database_count_path).read_text(
            encoding="ascii"
        ).splitlines()
        if len(redis_database_count_lines) != 2 or not re.fullmatch(
            r"[1-9][0-9]*", redis_database_count_lines[1]
        ):
            raise ValueError("Redis configured database count is malformed")
        redis_keyspace_counts = parse_keyspace_info(
            Path(redis_info_path).read_text(encoding="ascii"),
            int(redis_database_count_lines[1]),
        )
        manifest = build_manifest(
            payload_dir,
            database_metadata,
            redis_keyspace_counts,
            json.loads(Path(postgres_labels_path).read_text(encoding="utf-8")),
            json.loads(Path(redis_labels_path).read_text(encoding="utf-8")),
            postgres_container_id,
            redis_container_id,
            backup_compose_dir,
            redis_keyspace_observed_at,
            api_migrations_dir,
            reward_migrations_dir,
        )
        manifest_path = Path(payload_dir) / "backup-manifest.json"
        descriptor = os.open(
            manifest_path,
            os.O_CREAT | os.O_EXCL | os.O_WRONLY,
            0o600,
        )
        with os.fdopen(descriptor, "w", encoding="utf-8") as destination:
            json.dump(manifest, destination, indent=2, sort_keys=True)
            destination.write("\n")
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError, KeyError) as error:
        print(f"Backup manifest generation failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
