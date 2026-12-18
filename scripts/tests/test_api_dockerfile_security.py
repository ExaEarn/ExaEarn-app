import unittest
from pathlib import Path


REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
DOCKERFILES = (
    REPOSITORY_ROOT / "backend" / "api-gateway" / "Dockerfile",
    REPOSITORY_ROOT / "backend" / "api-gateway" / "Dockerfile.production",
)


class ApiDockerfileSecurityTest(unittest.TestCase):
    def test_runtime_uses_supported_pinned_debian_base_and_security_updates(self):
        for dockerfile in DOCKERFILES:
            content = dockerfile.read_text(encoding="utf-8")
            self.assertIn(
                "FROM docker.io/library/php@sha256:91e22c46bcaec4bec0228ead6cfb66f9e9286adeea37eb7982336bdb104bd104",
                content,
                dockerfile,
            )
            self.assertIn("apt-get upgrade -y --no-install-recommends", content, dockerfile)
            self.assertIn("libfcgi-bin", content, dockerfile)
            self.assertIn("/usr/local/lib/php/extensions/*/pdo_sqlite.so", content, dockerfile)
            self.assertIn("grep -Ev '^libsqlite3-0(:.*)?$'", content, dockerfile)
            self.assertIn('so ~ /\\/libsqlite3\\.so/', content, dockerfile)
            self.assertNotIn("apk ", content, dockerfile)

    def test_redis_extension_uses_verified_immutable_upstream_release(self):
        for dockerfile in DOCKERFILES:
            content = dockerfile.read_text(encoding="utf-8")
            self.assertIn("--branch 6.3.0 https://github.com/phpredis/phpredis.git", content, dockerfile)
            self.assertIn("df4fab2de7fc327c54c94a13af2b9542e4fbd720", content, dockerfile)
            self.assertNotIn("pecl install redis", content, dockerfile)


if __name__ == "__main__":
    unittest.main()
