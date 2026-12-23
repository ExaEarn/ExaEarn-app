#!/usr/bin/env python3

import hashlib
import re
import shutil
import sys
import tarfile
from pathlib import Path


CHECKSUM_FILES = {
    "database.dump",
    "globals.sql",
    "api-storage.tar.gz",
    "reward-storage.tar.gz",
    "caddy-data.tar.gz",
    "caddy-config.tar.gz",
    "redis.rdb",
    "production-compose.yaml",
    "production-caddy.conf",
    "production-nginx.conf",
    "production-reward-nginx.conf",
    "production-postgres-init.sql",
    "production-postgres-reward-check.sql",
    "production-postgres-reward-grants.sql",
    "production-financial-invariants.sql",
}
ALLOWED_MEMBERS = CHECKSUM_FILES | {"SHA256SUMS"}


class UnsafeBackupBundleError(ValueError):
    pass


def _validated_members(archive):
    members = archive.getmembers()
    if {member.name for member in members} != ALLOWED_MEMBERS or len(members) != len(ALLOWED_MEMBERS):
        raise UnsafeBackupBundleError("backup bundle must contain exactly the expected files")
    for member in members:
        if not member.isfile() or member.issparse():
            raise UnsafeBackupBundleError(f"unsupported backup member type: {member.name!r}")
    return members


def _verify_checksums(destination):
    checksum_file = destination / "SHA256SUMS"
    expected = {}
    for line in checksum_file.read_text(encoding="ascii").splitlines():
        match = re.fullmatch(r"([0-9a-f]{64})  ([A-Za-z0-9._-]+)", line)
        if not match:
            raise UnsafeBackupBundleError("backup checksum manifest is malformed")
        digest, name = match.groups()
        if name not in CHECKSUM_FILES or name in expected:
            raise UnsafeBackupBundleError("backup checksum manifest has an unexpected or duplicate entry")
        expected[name] = digest
    if set(expected) != CHECKSUM_FILES:
        raise UnsafeBackupBundleError("backup checksum manifest is incomplete")

    for name, digest in expected.items():
        hasher = hashlib.sha256()
        with (destination / name).open("rb") as source:
            while True:
                chunk = source.read(1024 * 1024)
                if not chunk:
                    break
                hasher.update(chunk)
        actual = hasher.hexdigest()
        if actual != digest:
            raise UnsafeBackupBundleError(f"backup checksum mismatch: {name}")


def extract_backup_bundle(archive_path, destination):
    destination = Path(destination)
    if destination.is_symlink() or not destination.is_dir():
        raise UnsafeBackupBundleError("extraction destination must be an existing real directory")
    if next(destination.iterdir(), None) is not None:
        raise UnsafeBackupBundleError("extraction destination must be empty")

    with tarfile.open(archive_path, mode="r:gz") as archive:
        members = _validated_members(archive)
        for member in members:
            source = archive.extractfile(member)
            if source is None:
                raise UnsafeBackupBundleError(f"unable to read backup member: {member.name}")
            target = destination / member.name
            with source, target.open("xb") as output:
                shutil.copyfileobj(source, output)
            target.chmod(0o600)
        _verify_checksums(destination)


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 2:
        print("Usage: safe_extract_backup_bundle.py ARCHIVE DESTINATION", file=sys.stderr)
        return 2
    try:
        extract_backup_bundle(argv[0], argv[1])
    except (OSError, UnicodeError, tarfile.TarError, UnsafeBackupBundleError) as error:
        print(f"Refusing backup bundle: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
