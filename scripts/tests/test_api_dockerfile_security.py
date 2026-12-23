import unittest
from pathlib import Path


REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
DOCKERFILES = (
    REPOSITORY_ROOT / "backend" / "api-gateway" / "Dockerfile",
    REPOSITORY_ROOT / "backend" / "api-gateway" / "Dockerfile.production",
)


class ApiDockerfileSecurityTest(unittest.TestCase):
    def test_runtime_uses_pinned_alpine_base_without_vulnerable_busybox(self):
        for dockerfile in DOCKERFILES:
            content = dockerfile.read_text(encoding="utf-8")
            self.assertIn(
                "FROM docker.io/library/php@sha256:8cc9700b362a7bf73b510dfa71cae2dd51aafc5899b2a05f12eda316c48c9a06",
                content,
                dockerfile,
            )
            self.assertIn("apk upgrade --no-cache", content, dockerfile)
            self.assertIn(
                "apk add --no-cache icu-libs libpq libzip libpng libjpeg-turbo freetype fcgi dash grep",
                content,
                dockerfile,
            )
            self.assertIn("apk del --no-network busybox-binsh ssl_client", content, dockerfile)
            self.assertIn("/bin/busybox ln -sf /usr/bin/dash /bin/sh", content, dockerfile)
            self.assertIn("apk del --no-network busybox", content, dockerfile)
            self.assertIn("/usr/local/lib/php/extensions/*/pdo_sqlite.so", content, dockerfile)
            self.assertNotIn("alpine/edge", content, dockerfile)

    def test_redis_extension_uses_verified_immutable_release(self):
        for dockerfile in DOCKERFILES:
            content = dockerfile.read_text(encoding="utf-8")
            self.assertIn("--branch 6.3.0 https://github.com/phpredis/phpredis.git", content, dockerfile)
            self.assertIn("df4fab2de7fc327c54c94a13af2b9542e4fbd720", content, dockerfile)
            self.assertNotIn("pecl install redis", content, dockerfile)


if __name__ == "__main__":
    unittest.main()
