import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2]
LOADER = ROOT / "infrastructure" / "archive" / "aws" / "production" / "scripts" / "load-secrets.sh"


class ProductionSecretsLoaderTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        source = LOADER.read_text(encoding="utf-8")
        marker = "<<'PY'\n"
        start = source.index(marker) + len(marker)
        end = source.index("\nPY\n", start)
        cls.loader_python = source[start:end]

    def run_loader(self, values):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "parameters.json"
            destination = Path(temp) / ".env.production"
            parameters = [
                {"Name": f"/exaearn/production/app/{key}", "Value": value}
                for key, value in values.items()
            ]
            source.write_text(json.dumps(parameters), encoding="utf-8")
            result = subprocess.run(
                [
                    sys.executable,
                    "-c",
                    self.loader_python,
                    str(source),
                    str(destination),
                    "/exaearn/production/app",
                ],
                capture_output=True,
                text=True,
            )
            emitted = destination.read_text(encoding="utf-8") if destination.exists() else ""
            return result, emitted

    def base_values(self):
        values = {
            "APP_ENV": "production",
            "APP_DEBUG": "false",
            "APP_KEY": "base64:fixture",
            "DB_DATABASE": "fixture_db",
            "DB_USERNAME": "fixture_user",
            "DB_PASSWORD": "fixture_password",
            "REDIS_PASSWORD": "fixture_redis_password",
            "NODE_SERVICE_SECRET": "n" * 64,
            "BASE_RPC_URL": "https://base.example.invalid",
            "TRUSTED_PROXIES": "173.245.48.0/20",
        }
        for key in (
            "FINANCIAL_SERVICES_ENABLED",
            "STAGING_WORKERS_ENABLED",
            "CUSTODY_PRODUCTION_ENABLED",
            "BLOCKCHAIN_DEPOSIT_ENABLED",
            "BLOCKCHAIN_WITHDRAWAL_ENABLED",
            "BLOCKCHAIN_SWEEP_ENABLED",
            "BLOCKCHAIN_AUTO_CREDIT_ENABLED",
            "BLOCKCHAIN_EVENT_LISTENER_ENABLED",
            "BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED",
        ):
            values[key] = "false"
        return values

    def test_disabled_missing_chains_do_not_block_environment_generation(self):
        result, emitted = self.run_loader(self.base_values())

        self.assertEqual(result.returncode, 0, result.stderr)
        emitted_keys = {
            line.split("=", 1)[0]
            for line in emitted.splitlines()
        }
        self.assertNotIn("ETH_RPC_URL", emitted_keys)
        self.assertNotIn("SOL_RPC_URL", emitted_keys)
        self.assertIn("BLOCKCHAIN_TRANSACTION_EXECUTION_ENABLED", emitted_keys)

    def test_missing_database_setting_still_fails_closed(self):
        values = self.base_values()
        del values["DB_PASSWORD"]

        result, _ = self.run_loader(values)

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("DB_PASSWORD", result.stderr)


if __name__ == "__main__":
    unittest.main()
