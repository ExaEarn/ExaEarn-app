#!/usr/bin/env python3

import sys
import tarfile
from pathlib import Path


class UnsafeArchiveError(ValueError):
    pass


class UnsupportedPythonError(RuntimeError):
    pass


def _validated_members(archive):
    members = archive.getmembers()
    if not members:
        raise UnsafeArchiveError("archive is empty")

    by_name = {}
    root_is_directory = False

    for member in members:
        if not member.isfile() and not member.isdir():
            raise UnsafeArchiveError(f"unsupported archive member type: {member.name!r}")
        if member.issparse():
            raise UnsafeArchiveError(f"sparse files are not allowed: {member.name!r}")

        name = member.name
        if name.endswith("/"):
            if not member.isdir():
                raise UnsafeArchiveError(f"non-directory member has a trailing slash: {name!r}")
            name = name[:-1]
        if not name or name.startswith("/"):
            raise UnsafeArchiveError(f"archive member path is not relative: {member.name!r}")

        parts = name.split("/")
        if any(part in ("", ".", "..") for part in parts):
            raise UnsafeArchiveError(f"unsafe archive member path: {member.name!r}")
        if parts[0] != "app":
            raise UnsafeArchiveError(f"archive member is outside app/: {member.name!r}")

        normalized_name = "/".join(parts)
        if normalized_name in by_name:
            raise UnsafeArchiveError(f"duplicate archive member: {normalized_name!r}")
        by_name[normalized_name] = member

        if normalized_name == "app":
            if not member.isdir():
                raise UnsafeArchiveError("app archive root must be a directory")
            root_is_directory = True

    if not root_is_directory:
        raise UnsafeArchiveError("archive must contain an app/ directory")

    for name in by_name:
        parts = name.split("/")
        for index in range(1, len(parts)):
            parent = "/".join(parts[:index])
            parent_member = by_name.get(parent)
            if parent_member is not None and not parent_member.isdir():
                raise UnsafeArchiveError(f"archive path descends through a file: {name!r}")

    return members


def extract_storage_archive(archive_path, destination):
    if sys.version_info < (3, 12):
        raise UnsupportedPythonError("Python 3.12 or newer is required for filtered tar extraction")

    destination = Path(destination)
    if destination.is_symlink() or not destination.is_dir():
        raise UnsafeArchiveError("extraction destination must be an existing real directory")
    if next(destination.iterdir(), None) is not None:
        raise UnsafeArchiveError("extraction destination must be empty")

    with tarfile.open(archive_path, mode="r:gz") as archive:
        members = _validated_members(archive)
        archive.extractall(path=destination, members=members, filter="data")


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) != 2:
        print("Usage: safe_extract_storage_archive.py ARCHIVE DESTINATION", file=sys.stderr)
        return 2

    try:
        extract_storage_archive(argv[0], argv[1])
    except (OSError, tarfile.TarError, UnsafeArchiveError, UnsupportedPythonError) as error:
        print(f"Refusing storage archive: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
