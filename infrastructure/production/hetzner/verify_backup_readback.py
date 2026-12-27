#!/usr/bin/env python3

import hashlib
import re
import sys
from pathlib import Path


def _sha256(path):
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _files_equal(left, right):
    with left.open("rb") as left_file, right.open("rb") as right_file:
        while True:
            left_chunk = left_file.read(1024 * 1024)
            right_chunk = right_file.read(1024 * 1024)
            if left_chunk != right_chunk:
                return False
            if not left_chunk:
                return True


def verify_backup_readback(local_bundle, local_sidecar, remote_bundle, remote_sidecar):
    paths = tuple(Path(path) for path in (
        local_bundle,
        local_sidecar,
        remote_bundle,
        remote_sidecar,
    ))
    if any(path.is_symlink() or not path.is_file() for path in paths):
        raise ValueError("one or more local or remote-readback files are missing or unsafe")
    local_bundle_path, local_sidecar_path, remote_bundle_path, remote_sidecar_path = paths

    try:
        local_sidecar_bytes = local_sidecar_path.read_bytes()
        remote_sidecar_bytes = remote_sidecar_path.read_bytes()
        sidecar_text = local_sidecar_bytes.decode("ascii")
    except UnicodeError as error:
        raise ValueError("checksum sidecar is not valid ASCII") from error
    pattern = rf"([0-9a-f]{{64}})  {re.escape(local_bundle_path.name)}\n"
    match = re.fullmatch(pattern, sidecar_text)
    if match is None or remote_sidecar_bytes != local_sidecar_bytes:
        raise ValueError("remote checksum sidecar differs from the canonical local sidecar")

    expected_digest = match.group(1)
    if _sha256(local_bundle_path) != expected_digest:
        raise ValueError("local encrypted bundle does not match its checksum sidecar")
    if not _files_equal(local_bundle_path, remote_bundle_path):
        raise ValueError("remote encrypted bundle differs from the local bundle")
    if _sha256(remote_bundle_path) != expected_digest:
        raise ValueError("remote encrypted bundle SHA-256 does not match its sidecar")
    return expected_digest


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 4:
        print(
            "Usage: verify_backup_readback.py LOCAL_BUNDLE LOCAL_SIDECAR "
            "REMOTE_BUNDLE_READBACK REMOTE_SIDECAR_READBACK",
            file=sys.stderr,
        )
        return 2
    try:
        verify_backup_readback(*argv)
    except (OSError, ValueError) as error:
        print(f"Remote backup verification failed: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
