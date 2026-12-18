import unittest
from pathlib import Path


REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
DOCKERFILES = (
    REPOSITORY_ROOT / "backend" / "api-gateway" / "Dockerfile",
    REPOSITORY_ROOT / "backend" / "api-gateway" / "Dockerfile.production",
)


class ApiDockerfileSecurityTest(unittest.TestCase):
    def test_runtime_uses_supported_pinned_alpine_base_and_security_updates(self):
        for dockerfile in DOCKERFILES:
            content = dockerfile.read_text(encoding="utf-8")
            self.assertIn(
                "FROM docker.io/library/php@sha256:1180fcd9c96923142c08b3bb6b7fac865dbf3c802fc9f42982e5323aedee97a8",
                content,
                dockerfile,
            )
            self.assertIn("apk upgrade --no-cache", content, dockerfile)
            self.assertIn("assert_package_minimum busybox 1.37.0-r35", content, dockerfile)
            self.assertIn("assert_package_minimum busybox-binsh 1.37.0-r35", content, dockerfile)
            self.assertIn("assert_package_minimum sqlite-libs 3.54.1-r1", content, dockerfile)
            self.assertIn("apk info -v | sed -n", content, dockerfile)
            self.assertIn("/usr/local/lib/php/extensions/*/pdo_sqlite.so", content, dockerfile)
            self.assertNotIn("apt-get ", content, dockerfile)

    def test_redis_extension_uses_verified_immutable_upstream_release(self):
        for dockerfile in DOCKERFILES:
            content = dockerfile.read_text(encoding="utf-8")
            self.assertIn("--branch 6.3.0 https://github.com/phpredis/phpredis.git", content, dockerfile)
            self.assertIn("df4fab2de7fc327c54c94a13af2b9542e4fbd720", content, dockerfile)
            self.assertNotIn("pecl install redis", content, dockerfile)


if __name__ == "__main__":
    unittest.main()
