import subprocess
import tempfile
import unittest
from pathlib import Path

from scripts.build_identity import resolve_build_identity


SOURCE = "a" * 40
OTHER = "b" * 40


class BuildIdentityTests(unittest.TestCase):
    def test_new_version_main_push_is_the_only_publication_case(self):
        identity = resolve_build_identity(
            version="1.1.0", source_revision=SOURCE, event_name="push", ref="refs/heads/main", tag_commit=None
        )
        self.assertTrue(identity.release)
        self.assertEqual(identity.release_state, "released")
        self.assertEqual(identity.display, "1.1.0 / aaaaaaaaaaaa (released)")

    def test_exact_existing_tag_is_released_without_republication(self):
        identity = resolve_build_identity(
            version="1.1.0", source_revision=SOURCE, event_name="schedule", ref="refs/heads/main", tag_commit=SOURCE
        )
        self.assertFalse(identity.release)
        self.assertEqual(identity.release_state, "released")

    def test_post_release_source_drift_is_explicitly_unreleased(self):
        identity = resolve_build_identity(
            version="1.1.0", source_revision=SOURCE, event_name="push", ref="refs/heads/main", tag_commit=OTHER
        )
        self.assertFalse(identity.release)
        self.assertEqual(identity.release_state, "unreleased")

    def test_untagged_non_push_assurance_is_a_candidate(self):
        identity = resolve_build_identity(
            version="1.1.0", source_revision=SOURCE, event_name="workflow_dispatch", ref="refs/heads/main", tag_commit=None
        )
        self.assertFalse(identity.release)
        self.assertEqual(identity.release_state, "candidate")

    def test_invalid_version_or_revision_fails_closed(self):
        with self.assertRaisesRegex(ValueError, "stable"):
            resolve_build_identity(
                version="1.1.0-dev", source_revision=SOURCE, event_name="push", ref="refs/heads/main", tag_commit=None
            )
        with self.assertRaisesRegex(ValueError, "revision"):
            resolve_build_identity(
                version="1.1.0", source_revision="main", event_name="push", ref="refs/heads/main", tag_commit=None
            )

    def test_cli_writes_all_workflow_outputs(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "github-output"
            subprocess.run(
                [
                    "python3",
                    "scripts/build_identity.py",
                    "--version",
                    "1.1.0",
                    "--source-revision",
                    SOURCE,
                    "--event-name",
                    "push",
                    "--ref",
                    "refs/heads/main",
                    "--github-output",
                    str(output),
                ],
                check=True,
            )
            self.assertEqual(
                output.read_text(encoding="utf-8"),
                "release=true\n"
                "release_state=released\n"
                f"source_revision={SOURCE}\n"
                "build_identity=1.1.0 / aaaaaaaaaaaa (released)\n",
            )


if __name__ == "__main__":
    unittest.main()
