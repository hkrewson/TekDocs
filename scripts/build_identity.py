#!/usr/bin/env python3
"""Resolve the truthful runtime identity for one CI source commit."""

from __future__ import annotations

import argparse
import re
from dataclasses import dataclass
from pathlib import Path

VERSION = re.compile(r"^[0-9]+\.[0-9]+\.[0-9]+$")
REVISION = re.compile(r"^[0-9a-f]{40}$")


@dataclass(frozen=True)
class BuildIdentity:
    version: str
    source_revision: str
    release_state: str
    release: bool

    @property
    def display(self) -> str:
        return f"{self.version} / {self.source_revision[:12]} ({self.release_state})"


def resolve_build_identity(
    *, version: str, source_revision: str, event_name: str, ref: str, tag_commit: str | None
) -> BuildIdentity:
    if not VERSION.fullmatch(version):
        raise ValueError("VERSION must be a stable MAJOR.MINOR.PATCH value")
    if not REVISION.fullmatch(source_revision):
        raise ValueError("source revision must be a lowercase 40-character Git object ID")
    if tag_commit is not None and not REVISION.fullmatch(tag_commit):
        raise ValueError("tag commit must be a lowercase 40-character Git object ID")

    trusted_release_push = event_name == "push" and ref == "refs/heads/main"
    if tag_commit == source_revision:
        return BuildIdentity(version, source_revision, "released", False)
    if tag_commit is None and trusted_release_push:
        return BuildIdentity(version, source_revision, "released", True)
    if tag_commit is None:
        return BuildIdentity(version, source_revision, "candidate", False)
    return BuildIdentity(version, source_revision, "unreleased", False)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", required=True)
    parser.add_argument("--source-revision", required=True)
    parser.add_argument("--event-name", required=True)
    parser.add_argument("--ref", required=True)
    parser.add_argument("--tag-commit")
    parser.add_argument("--github-output", type=Path)
    args = parser.parse_args()

    identity = resolve_build_identity(
        version=args.version,
        source_revision=args.source_revision,
        event_name=args.event_name,
        ref=args.ref,
        tag_commit=args.tag_commit or None,
    )
    values = {
        "release": str(identity.release).lower(),
        "release_state": identity.release_state,
        "source_revision": identity.source_revision,
        "build_identity": identity.display,
    }
    rendered = "".join(f"{key}={value}\n" for key, value in values.items())
    if args.github_output:
        with args.github_output.open("a", encoding="utf-8") as output:
            output.write(rendered)
    else:
        print(rendered, end="")


if __name__ == "__main__":
    main()
