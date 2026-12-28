import tempfile
import unittest
from pathlib import Path

from infrastructure.production.hetzner.validate_release_path import (
    InvalidReleasePath,
    validate_release_path,
)


ROOT = Path(__file__).resolve().parents[2]
DEPLOY = ROOT / "infrastructure" / "production" / "hetzner" / "deploy.sh"
LEGACY_DEPLOY = ROOT / "infrastructure" / "production" / "backend" / "deploy.sh"
COMPOSE = ROOT / "infrastructure" / "production" / "backend" / "compose.yaml"
API_DOCKERFILE = ROOT / "backend" / "api-gateway" / "Dockerfile.production"
REWARD_DOCKERFILE = ROOT / "backend" / "services" / "reward-service" / "Dockerfile.production"
BLOCKCHAIN_DOCKERFILE = ROOT / "backend" / "services" / "blockchain-service" / "Dockerfile"
CUSTODY_COMPOSE = ROOT / "infrastructure" / "production" / "custody" / "compose.yaml"
CUSTODY_DOCKERFILE = ROOT / "backend" / "services" / "custody-signer" / "Dockerfile"
CUSTODY_DEPLOY = ROOT / "infrastructure" / "production" / "custody" / "deploy.sh"


class HetznerInfrastructureRemediationTests(unittest.TestCase):
    def test_database_replacement_mode_is_explicit_and_preserves_normal_backup_order(self):
        deploy = DEPLOY.read_text(encoding="utf-8")
        backup = (ROOT / "infrastructure" / "production" / "hetzner" / "backup.sh").read_text(
            encoding="utf-8"
        )
        self.assertIn("EXAEARN_DATABASE_REPLACEMENT_APPROVED", deploy)
        self.assertIn("replacement_empty_database_backup", deploy)
        self.assertIn("--replacement-empty", deploy)
        self.assertIn("REPLACEMENT_EMPTY_MODE=true", backup)
        self.assertIn("replacement-empty", backup)
        self.assertIn("application tables are present", backup)

    def test_pre_migration_backup_uses_active_release_migrations(self):
        backup = (ROOT / "infrastructure" / "production" / "hetzner" / "backup.sh").read_text(
            encoding="utf-8"
        )
        self.assertIn("MIGRATION_SOURCE_ROOT=", backup)
        self.assertIn("ACTIVE_COMPOSE_DIR=", backup)
        self.assertIn("MIGRATION_SOURCE_ROOT=\"$ACTIVE_RELEASE_ROOT\"", backup)
        self.assertIn("API_MIGRATIONS_DIR=\"$MIGRATION_SOURCE_ROOT/", backup)

    def test_release_path_is_canonical_and_confined_to_release_root(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary) / "releases"
            release = root / "release-1"
            release.mkdir(parents=True)
            compose_dir = release / "infrastructure" / "production" / "backend"
            compose_dir.mkdir(parents=True)

            self.assertEqual(validate_release_path(release, root), release.resolve())
            self.assertEqual(validate_release_path(compose_dir, release), compose_dir.resolve())
            with self.assertRaises(InvalidReleasePath):
                validate_release_path(root, root)
            with self.assertRaises(InvalidReleasePath):
                validate_release_path(Path(temporary) / "outside", root)
            with self.assertRaises(InvalidReleasePath):
                validate_release_path(root / "release-1" / ".." / "release-1", root)

            alias = root / "alias"
            try:
                alias.symlink_to(release, target_is_directory=True)
            except OSError as error:
                self.skipTest(f"symlink creation is unavailable: {error}")
            with self.assertRaises(InvalidReleasePath):
                validate_release_path(alias, root)
            compose_alias = release / "linked-compose"
            compose_alias.symlink_to(compose_dir, target_is_directory=True)
            with self.assertRaises(InvalidReleasePath):
                validate_release_path(compose_alias, release)

    def test_deploy_entry_points_cannot_bypass_canonical_gates(self):
        canonical = DEPLOY.read_text(encoding="utf-8")
        legacy = LEGACY_DEPLOY.read_text(encoding="utf-8")

        self.assertIn("validate_release_path.py", canonical)
        self.assertIn(
            '"$RELEASE_DIR/infrastructure/production/backend" "$RELEASE_DIR"',
            canonical,
        )
        self.assertIn("EXAEARN_MIGRATIONS_APPROVED", canonical)
        self.assertIn("backup.sh", canonical)
        self.assertIn("migrate --force", canonical)
        self.assertIn("deploy_event=failed", canonical)
        api_phase = canonical.index("api_migrations")
        api_migration = canonical.index("migrate --force", api_phase)
        reward_phase = canonical.index("reward_migrations", api_migration)
        reward_migration = canonical.index("migrate --force", reward_phase)
        self.assertLess(api_phase, api_migration)
        self.assertLess(api_migration, reward_phase)
        self.assertLess(reward_phase, reward_migration)
        self.assertIn('exec bash "$RELEASE_DIR/infrastructure/production/hetzner/deploy.sh"', legacy)
        self.assertNotIn("docker compose", legacy)
        self.assertNotIn("php artisan migrate", legacy)

    def test_production_compose_pins_images_and_explicitly_disables_deposits(self):
        compose = COMPOSE.read_text(encoding="utf-8")
        blockchain = compose.split("  blockchain:", 1)[1].split("  queue:", 1)[0]

        self.assertIn("DEPOSIT_MONITOR_ENABLED: \"false\"", blockchain)
        self.assertEqual(blockchain.count("DEPOSIT_MONITOR_ENABLED:"), 1)
        self.assertNotIn("image: postgres:16-alpine\n", compose)
        self.assertNotIn("image: redis:7-alpine\n", compose)
        for image in (
            "postgres:16-alpine@sha256:",
            "redis:7-alpine@sha256:",
            "nginx:stable-alpine@sha256:",
            "caddy:2-alpine@sha256:",
        ):
            self.assertIn(image, compose)

        custody = CUSTODY_COMPOSE.read_text(encoding="utf-8")
        self.assertIn("nginx:stable-alpine@sha256:", custody)
        custody_deploy = CUSTODY_DEPLOY.read_text(encoding="utf-8")
        self.assertIn("Custody deployment is disabled", custody_deploy)
        self.assertNotIn("docker compose", custody_deploy)

    def test_build_image_bases_are_digest_pinned(self):
        dockerfiles = (
            API_DOCKERFILE.read_text(encoding="utf-8"),
            REWARD_DOCKERFILE.read_text(encoding="utf-8"),
            BLOCKCHAIN_DOCKERFILE.read_text(encoding="utf-8"),
            CUSTODY_DOCKERFILE.read_text(encoding="utf-8"),
        )
        for dockerfile in dockerfiles:
            self.assertNotIn("FROM composer:2.8 ", dockerfile)
            self.assertNotIn("FROM node:22-alpine ", dockerfile)
            self.assertIn("@sha256:", dockerfile)

        reward_ignore = ROOT / "backend" / "services" / "reward-service" / ".dockerignore"
        blockchain_ignore = ROOT / "backend" / "services" / "blockchain-service" / "Dockerfile.dockerignore"
        for ignore_file in (reward_ignore, blockchain_ignore):
            rules = ignore_file.read_text(encoding="utf-8")
            for pattern in (".env", "*.pem", "*.key", "backups/", "storage/", "*.age", "*.sql.gz"):
                self.assertIn(pattern, rules)
            self.assertNotIn("*wallet*", rules)
            self.assertNotIn("*seed*", rules)


if __name__ == "__main__":
    unittest.main()
