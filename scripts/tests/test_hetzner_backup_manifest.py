import hashlib
import io
import json
import tempfile
import unittest
from contextlib import redirect_stderr
from pathlib import Path

from infrastructure.production.hetzner.write_backup_manifest import (
    PAYLOAD_ARTIFACTS,
    build_manifest,
    parse_keyspace_info,
    validate_container_labels,
    validate_migration_history,
    validate_restored_migration_history,
    main,
)

ROOT = Path(__file__).resolve().parents[2]


def _labels(service, release="a" * 40):
    working_dir = (
        f"/srv/exaearn/releases/{release}/infrastructure/production/backend"
    )
    return {
        "com.docker.compose.project": "exaearn-production",
        "com.docker.compose.service": service,
        "com.docker.compose.project.working_dir": working_dir,
        "com.docker.compose.project.config_files": f"{working_dir}/compose.yaml",
    }


def _migration_directories(root):
    api_dir = root / "api-migrations"
    reward_dir = root / "reward-migrations"
    api_dir.mkdir()
    reward_dir.mkdir()
    api_names = [
        "2026_04_30_080000_create_double_entry_ledger_tables",
        "2026_05_01_000001_create_notifications_table",
    ]
    reward_names = [
        "2026_05_08_204403_create_activity_logs_table",
        "2026_05_11_000001_create_daily_reward_tables",
    ]
    for directory, names in ((api_dir, api_names), (reward_dir, reward_names)):
        for name in names:
            (directory / f"{name}.php").write_text("<?php\n", encoding="utf-8")
    return api_dir, reward_dir, api_names, reward_names


def _schema_catalog():
    return {
        "schemas": ["public", "reward_service"],
        "tables": [{"schema": "public", "name": "users", "kind": "table"}],
        "columns": [{"schema": "public", "table": "users", "name": "id"}],
        "indexes": [],
        "constraints": [],
        "foreign_keys": [],
    }


class HetznerBackupManifestTests(unittest.TestCase):
    def test_committed_postgresql16_catalog_contract_is_well_formed(self):
        contract_path = ROOT / "infrastructure" / "production" / "backend" / "schema-catalog-postgresql16.json"
        contract = json.loads(contract_path.read_text(encoding="utf-8"))
        self.assertEqual(contract["format_version"], 1)
        self.assertEqual(contract["postgresql_major"], 16)
        self.assertEqual(contract["schemas"], ["public", "reward_service"])
        self.assertRegex(contract["schema_catalog_sha256"], r"[0-9a-f]{64}")
        self.assertEqual(
            contract["counts"],
            {
                "tables": 725,
                "columns": 9887,
                "indexes": 2732,
                "constraints": 2691,
                "foreign_keys": 1150,
            },
        )

    def test_keyspace_parser_records_zero_and_nonzero_logical_databases(self):
        counts = parse_keyspace_info(
            "# Keyspace\n"
            "db0:keys=3,expires=1,avg_ttl=500\n"
            "db2:keys=8,expires=0,avg_ttl=0\n",
            4,
        )

        self.assertEqual(counts, {"0": 3, "1": 0, "2": 8, "3": 0})

    def test_keyspace_parser_rejects_out_of_range_or_malformed_indexes(self):
        for info, database_count in (
            ("db2:keys=1,expires=0,avg_ttl=0\n", 2),
            ("db00:keys=1,expires=0,avg_ttl=0\n", 1),
            ("db0:keys=one,expires=0,avg_ttl=0\n", 1),
            ("db0:keys=1,expires=0,avg_ttl=0\ndb0:keys=2,expires=0,avg_ttl=0\n", 1),
        ):
            with self.subTest(info=info):
                with self.assertRaises(ValueError):
                    parse_keyspace_info(info, database_count)

    def test_runtime_labels_require_the_expected_service_and_project(self):
        with self.assertRaises(ValueError):
            validate_container_labels(
                _labels("postgres"),
                "redis",
            )
        wrong_project = _labels("redis")
        wrong_project["com.docker.compose.project"] = "unexpected"
        with self.assertRaises(ValueError):
            validate_container_labels(wrong_project, "redis")

    def test_manifest_binds_payload_hashes_and_matching_runtime_release(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            payload_dir = root / "payload"
            payload_dir.mkdir()
            for name in PAYLOAD_ARTIFACTS:
                (payload_dir / name).write_bytes(name.encode("ascii"))
            api_dir, reward_dir, api_names, reward_names = _migration_directories(root)

            metadata = {
                "database": "exaearn_production",
                "schemas": ["public", "reward_service"],
                "schema_catalog": _schema_catalog(),
                "expected_tables": [
                    "public.migrations",
                    "public.users",
                    "public.accounts",
                    "public.ledger_transactions",
                    "public.ledger_entries",
                    "reward_service.reward_migrations",
                    "reward_service.daily_checkins",
                    "reward_service.user_points",
                ],
                "migration_history": {
                    "api": [
                        {
                            "migration": api_names[0],
                            "batch": 1,
                        },
                        {
                            "migration": api_names[1],
                            "batch": 1,
                        },
                    ],
                    "reward": [
                        {
                            "migration": reward_names[0],
                            "batch": 1,
                        },
                        {
                            "migration": reward_names[1],
                            "batch": 1,
                        },
                    ],
                },
            }
            manifest = build_manifest(
                payload_dir,
                metadata,
                {"0": 0, "1": 2},
                _labels("postgres"),
                _labels("redis"),
                "1" * 64,
                "2" * 64,
                "/srv/exaearn/releases/target/infrastructure/production/backend",
                "2026-12-27T00:00:00Z",
                api_dir,
                reward_dir,
            )

            self.assertEqual(manifest["database"], "exaearn_production")
            self.assertEqual(
                manifest["expected_migrations"],
                {"api": api_names, "reward": reward_names},
            )
            self.assertEqual(manifest["redis"]["keyspace_counts"], {"0": 0, "1": 2})
            self.assertEqual(manifest["redis"]["configured_database_count"], 2)
            self.assertTrue(
                manifest["redis"]["keyspace_counts_are_pre_snapshot_observations"]
            )
            self.assertEqual(manifest["postgres"]["release_id"], "a" * 40)
            self.assertEqual(
                manifest["artifact_sha256"],
                {
                    name: hashlib.sha256(name.encode("ascii")).hexdigest()
                    for name in PAYLOAD_ARTIFACTS
                },
            )

    def test_manifest_refuses_postgres_and_redis_from_different_releases(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            payload_dir = root / "payload"
            payload_dir.mkdir()
            for name in PAYLOAD_ARTIFACTS:
                (payload_dir / name).write_bytes(name.encode("ascii"))
            api_dir, reward_dir, api_names, reward_names = _migration_directories(root)
            redis_labels = _labels("redis", release="b" * 40)

            with self.assertRaisesRegex(ValueError, "different Compose releases"):
                build_manifest(
                    payload_dir,
                    {
                        "database": "exaearn_production",
                        "schemas": ["public", "reward_service"],
                        "schema_catalog": _schema_catalog(),
                        "expected_tables": [
                            "public.migrations",
                            "public.users",
                            "public.accounts",
                            "public.ledger_transactions",
                            "public.ledger_entries",
                            "reward_service.reward_migrations",
                            "reward_service.daily_checkins",
                            "reward_service.user_points",
                        ],
                        "migration_history": {
                            "api": [
                                {
                                    "migration": api_names[0],
                                    "batch": 1,
                                },
                                {
                                    "migration": api_names[1],
                                    "batch": 1,
                                },
                            ],
                            "reward": [
                                {
                                    "migration": reward_names[0],
                                    "batch": 1,
                                },
                                {
                                    "migration": reward_names[1],
                                    "batch": 1,
                                },
                            ],
                        },
                    },
                    {"0": 0},
                    _labels("postgres"),
                    redis_labels,
                    "1" * 64,
                    "2" * 64,
                    "/srv/exaearn/releases/target/infrastructure/production/backend",
                    "2026-12-27T00:00:00Z",
                    api_dir,
                    reward_dir,
                )

    def test_migration_history_must_match_all_source_files(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            api_dir, reward_dir, api_names, reward_names = _migration_directories(root)
            metadata = {
                "migration_history": {
                    "api": [
                        {"migration": name, "batch": 1}
                        for name in api_names
                    ],
                    "reward": [
                        {"migration": name, "batch": 1}
                        for name in reward_names
                    ],
                }
            }

            expected = validate_migration_history(metadata, api_dir, reward_dir)
            self.assertEqual(expected, {"api": api_names, "reward": reward_names})

            metadata["migration_history"]["api"].pop()
            with self.assertRaisesRegex(ValueError, "does not match this release"):
                validate_migration_history(metadata, api_dir, reward_dir)

    def test_migration_history_rejects_duplicate_database_rows(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            api_dir, reward_dir, api_names, reward_names = _migration_directories(root)
            metadata = {
                "migration_history": {
                    "api": [
                        {"migration": name, "batch": 1}
                        for name in api_names
                    ],
                    "reward": [
                        {"migration": name, "batch": 1}
                        for name in reward_names
                    ],
                }
            }
            metadata["migration_history"]["reward"].append(
                {"migration": reward_names[0], "batch": 2}
            )

            with self.assertRaisesRegex(ValueError, "has duplicates"):
                validate_migration_history(metadata, api_dir, reward_dir)

    def test_restored_history_must_match_manifest_and_expected_source(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            _, _, api_names, reward_names = _migration_directories(root)
            history = {
                "api": [{"migration": name, "batch": 1} for name in api_names],
                "reward": [{"migration": name, "batch": 1} for name in reward_names],
            }
            manifest = {
                "expected_migrations": {"api": api_names, "reward": reward_names},
                "migration_history": history,
            }
            metadata = {"migration_history": history}

            validate_restored_migration_history(manifest, metadata)

            metadata["migration_history"]["reward"].pop()
            with self.assertRaisesRegex(ValueError, "does not match this release"):
                validate_restored_migration_history(manifest, metadata)

    def test_migration_validation_cli_accepts_complete_history_and_rejects_gaps(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            api_dir, reward_dir, api_names, reward_names = _migration_directories(root)
            metadata = {
                "migration_history": {
                    "api": [{"migration": name, "batch": 1} for name in api_names],
                    "reward": [{"migration": name, "batch": 1} for name in reward_names],
                }
            }
            metadata_path = root / "metadata.json"
            metadata_path.write_text(json.dumps(metadata), encoding="utf-8")

            self.assertEqual(
                main(
                    [
                        "--verify-migrations",
                        str(metadata_path),
                        str(api_dir),
                        str(reward_dir),
                    ]
                ),
                0,
            )

            metadata["migration_history"]["api"].pop()
            metadata_path.write_text(json.dumps(metadata), encoding="utf-8")
            with redirect_stderr(io.StringIO()):
                self.assertEqual(
                    main(
                        [
                            "--verify-migrations",
                            str(metadata_path),
                            str(api_dir),
                            str(reward_dir),
                        ]
                    ),
                    1,
                )


if __name__ == "__main__":
    unittest.main()
