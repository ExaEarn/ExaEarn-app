import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
DEPLOY_SCRIPT = ROOT / "infrastructure" / "production" / "backend" / "deploy.sh"


class ProductionDeployProviderBoundaryTests(unittest.TestCase):
    def test_legacy_entry_point_only_delegates_to_the_canonical_hetzner_deployer(self):
        source = DEPLOY_SCRIPT.read_text(encoding="utf-8")

        self.assertIn('HETZNER_RELEASE_DIR', source)
        self.assertIn("validate_release_path.py", source)
        self.assertIn('exec bash "$RELEASE_DIR/infrastructure/production/hetzner/deploy.sh"', source)
        self.assertNotIn("docker compose", source)
        self.assertNotIn("php artisan migrate", source)
        self.assertNotIn("aws ", source)


if __name__ == "__main__":
    unittest.main()
