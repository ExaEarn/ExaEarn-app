import hashlib
import tempfile
import unittest
from pathlib import Path

from infrastructure.production.hetzner.verify_backup_readback import (
    verify_backup_readback,
)


class BackupReadbackTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name)
        self.local_bundle = self.root / "backup.bundle.tar.gz.age"
        self.local_sidecar = self.root / "backup.bundle.tar.gz.age.sha256"
        self.remote_bundle = self.root / "remote.bundle"
        self.remote_sidecar = self.root / "remote.sidecar"
        self._write_valid_pair()

    def tearDown(self):
        self.temporary.cleanup()

    def _write_valid_pair(self):
        contents = b"encrypted-backup-fixture"
        digest = hashlib.sha256(contents).hexdigest()
        self.local_bundle.write_bytes(contents)
        self.local_sidecar.write_bytes(
            f"{digest}  {self.local_bundle.name}\n".encode("ascii")
        )
        self.remote_bundle.write_bytes(contents)
        self.remote_sidecar.write_bytes(self.local_sidecar.read_bytes())

    def test_accepts_exact_remote_bundle_and_sidecar_readback(self):
        digest = verify_backup_readback(
            self.local_bundle,
            self.local_sidecar,
            self.remote_bundle,
            self.remote_sidecar,
        )
        self.assertEqual(digest, hashlib.sha256(self.local_bundle.read_bytes()).hexdigest())

    def test_rejects_remote_bundle_mismatch(self):
        self.remote_bundle.write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "remote encrypted bundle differs"):
            verify_backup_readback(
                self.local_bundle,
                self.local_sidecar,
                self.remote_bundle,
                self.remote_sidecar,
            )

    def test_rejects_local_bundle_checksum_mismatch(self):
        self.local_bundle.write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "local encrypted bundle"):
            verify_backup_readback(
                self.local_bundle,
                self.local_sidecar,
                self.remote_bundle,
                self.remote_sidecar,
            )

    def test_rejects_missing_or_changed_remote_sidecar(self):
        self.remote_sidecar.write_bytes(self.local_sidecar.read_bytes().replace(b"\n", b"\r\n"))
        with self.assertRaisesRegex(ValueError, "remote checksum sidecar"):
            verify_backup_readback(
                self.local_bundle,
                self.local_sidecar,
                self.remote_bundle,
                self.remote_sidecar,
            )

    def test_rejects_a_sidecar_for_another_bundle_name(self):
        digest = hashlib.sha256(self.local_bundle.read_bytes()).hexdigest()
        self.local_sidecar.write_text(f"{digest}  other.bundle\n", encoding="ascii")
        self.remote_sidecar.write_bytes(self.local_sidecar.read_bytes())
        with self.assertRaisesRegex(ValueError, "remote checksum sidecar"):
            verify_backup_readback(
                self.local_bundle,
                self.local_sidecar,
                self.remote_bundle,
                self.remote_sidecar,
            )


if __name__ == "__main__":
    unittest.main()
