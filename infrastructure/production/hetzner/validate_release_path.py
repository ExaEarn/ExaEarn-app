#!/usr/bin/env python3

import sys
from pathlib import Path


class InvalidReleasePath(ValueError):
    pass


def validate_release_path(candidate, releases_root="/srv/exaearn/releases"):
    requested = Path(candidate)
    if not requested.is_absolute():
        raise InvalidReleasePath("release path must be absolute")
    if ".." in requested.parts:
        raise InvalidReleasePath("release path must not contain traversal components")

    _reject_symlink_components(Path(releases_root))
    _reject_symlink_components(requested)
    try:
        root = Path(releases_root).resolve(strict=True)
        resolved = requested.resolve(strict=True)
    except OSError as error:
        raise InvalidReleasePath("release root and release directory must exist") from error
    if not resolved.is_dir():
        raise InvalidReleasePath("release path must be a directory")
    if resolved == root or root not in resolved.parents:
        raise InvalidReleasePath("release path must be inside the releases directory")
    return resolved


def _reject_symlink_components(path):
    if not path.is_absolute():
        raise InvalidReleasePath("release root must be absolute")
    current = Path(path.anchor)
    for component in path.parts[1:]:
        current = current / component
        if current.is_symlink():
            raise InvalidReleasePath("release path must not contain symlinks")


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if len(argv) not in (1, 2):
        print(
            "Usage: validate_release_path.py RELEASE_DIR [RELEASES_ROOT]",
            file=sys.stderr,
        )
        return 2
    root = argv[1] if len(argv) == 2 else "/srv/exaearn/releases"
    try:
        print(validate_release_path(argv[0], root))
    except (OSError, InvalidReleasePath) as error:
        print(f"Refusing release path: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
