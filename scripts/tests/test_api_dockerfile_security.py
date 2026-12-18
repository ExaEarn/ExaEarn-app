import unittest
from pathlib import Path


REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
DOCKERFILES = (
    REPOSITORY_ROOT / "backend" / "api-gateway" / "Dockerfile",
    REPOSITORY_ROOT / "backend" / "api-gateway" / "Dockerfile.production",
)


class ApiDockerfileSecurityTest(unittest.TestCase):
    def test_runtime_uses_patched_alpine_packages_without_cross_repository_mixing(self):
        for dockerfile in DOCKERFILES:
            content = dockerfile.read_text(encoding="utf-8")
            self.assertIn(
                "FROM docker.io/library/php@sha256:8cc9700b362a7bf73b510dfa71cae2dd51aafc5899b2a05f12eda316c48c9a06",
                content,
                dockerfile,
            )
            self.assertIn(
                'apk add --no-cache --upgrade "busybox>=1.38.0-r12" "busybox-binsh>=1.38.0-r12" "ssl_client>=1.38.0-r12" "sqlite-libs>=3.54.1-r1"',
                content,
                dockerfile,
            )
            self.assertNotIn("alpine/edge", content, dockerfile)

    def test_redis_extension_uses_verified_immutable_upstream_release(self):
        for dockerfile in DOCKERFILES:
            content = dockerfile.read_text(encoding="utf-8")
            self.assertIn("--branch 6.3.0 https://github.com/phpredis/phpredis.git", content, dockerfile)
            self.assertIn("df4fab2de7fc327c54c94a13af2b9542e4fbd720", content, dockerfile)
            self.assertNotIn("pecl install redis", content, dockerfile)


if __name__ == "__main__":
    unittest.main()
