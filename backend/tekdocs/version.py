import os
import re
from importlib.metadata import version

VERSION = version("tekdocs-backend")

_REVISION = re.compile(r"^[0-9a-f]{40}$")
_RELEASE_STATES = {"development", "candidate", "unreleased", "released"}


def _source_revision() -> str:
    value = os.environ.get("TEKDOCS_SOURCE_REVISION", "development")
    return value if value == "development" or _REVISION.fullmatch(value) else "unknown"


def _release_state() -> str:
    value = os.environ.get("TEKDOCS_RELEASE_STATE", "development")
    return value if value in _RELEASE_STATES else "unknown"


SOURCE_REVISION = _source_revision()
RELEASE_STATE = _release_state()


def build_identity() -> dict[str, str]:
    """Return bounded, operator-visible provenance for the running backend."""

    return {
        "version": VERSION,
        "source_revision": SOURCE_REVISION,
        "release_state": RELEASE_STATE,
    }
