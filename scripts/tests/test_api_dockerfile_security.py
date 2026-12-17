import unittest
from pathlib import Path


REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
DOCKERFILES = (
    REPOSITORY_ROOT / "backend" / "api-gateway" / "Dockerfile",
    REPOSITORY_ROOT / "backend" / "api-gateway" / "Dockerfile.production",
)


class ApiDockerfileSecurityTest(unittest.TestCase):
    def test_runtime_packages_are_fully_upgraded(self):
        for dockerfile in DOCKERFILES:
            content = dockerfile.read_text(encoding="utf-8")
            self.assertIn("apk upgrade --no-cache", content, dockerfile)
            self.assertNotIn("apk upgrade --no-cache busybox", content, dockerfile)
            self.assertIn(
                "apk del --purge --no-cache --force-broken-world sqlite-libs",
                content,
                dockerfile,
            )


if __name__ == "__main__":
    unittest.main()
