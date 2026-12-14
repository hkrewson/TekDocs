"""Verify the Docker CMS adapter's public output with a separate host OpenSSL.

Uses the existing backend; no new containers or private-key transfer. Requires
host OpenSSL with Ed25519 and ML-DSA CMS support (tested with OpenSSL 3.6.0).
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def run(arguments, *, success=True):
    # All commands are fixed argv lists below; no shell or user-controlled executable.
    result = subprocess.run(arguments, cwd=ROOT, capture_output=True, timeout=60)  # noqa: S603
    if success and result.returncode:
        raise RuntimeError(f"Interoperability command failed: {arguments[0]}")
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    report = json.loads(
        run(
            [
                "docker",
                "compose",
                "exec",
                "-T",
                "backend",
                "python",
                "-m",
                "tekdocs.pq_cms_probe",
                "--public-vector",
            ]
        ).stdout
    )
    vector = report.pop("public_vector")
    with tempfile.TemporaryDirectory(prefix="tekdocs-cms-public-") as directory:
        root = Path(directory)
        (root / "payload").write_bytes(base64.b64decode(vector["payload"], validate=True))
        (root / "cms").write_bytes(base64.b64decode(vector["cms"], validate=True))
        trust = bytearray()
        for index, encoded in enumerate(vector["certificates"]):
            cert = root / f"cert-{index}.der"
            cert.write_bytes(base64.b64decode(encoded, validate=True))
            trust.extend(run(["openssl", "x509", "-inform", "DER", "-in", str(cert), "-outform", "PEM"]).stdout)
        (root / "trust").write_bytes(trust)
        command = [
            "openssl",
            "cms",
            "-verify",
            "-binary",
            "-inform",
            "DER",
            "-in",
            str(root / "cms"),
            "-content",
            str(root / "payload"),
            "-CAfile",
            str(root / "trust"),
            "-purpose",
            "any",
        ]
        verified = run(command).stdout
        if verified != (root / "payload").read_bytes():
            raise RuntimeError("Independent verifier changed the payload")
        (root / "payload").write_bytes(b"synthetic tamper")
        if run(command, success=False).returncode == 0:
            raise RuntimeError("Independent verifier accepted changed content")
    report["host_openssl"] = run(["openssl", "version"]).stdout.decode().strip()
    report["independent_tool_cms_verified"] = True
    report["independent_tool_tamper_rejected"] = True
    report["checkout_revision"] = run(["git", "rev-parse", "HEAD"]).stdout.decode().strip()
    report["source_sha256"] = {
        name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest()
        for name in (
            "backend/tekdocs/pq_cms.py",
            "backend/tekdocs/pq_cms_probe.py",
            "backend/requirements.lock",
            "scripts/probe_cms_interop.py",
        )
    }
    container = run(["docker", "compose", "ps", "-q", "backend"]).stdout.decode().strip()
    report["image_id"] = run(["docker", "inspect", "--format", "{{.Image}}", container]).stdout.decode().strip()
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
