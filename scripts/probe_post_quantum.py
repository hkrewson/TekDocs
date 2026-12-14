"""Run synthetic PQ research using existing Compose services and host OpenSSL.

No installs, new containers, database connections, deployment keys or settings.
Temporary private keys are generated locally, never reported, and removed on exit.
Usage: python3 scripts/probe_post_quantum.py --output /path/to/evidence.json
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def run(args, *, data=None, success=True):
    result = subprocess.run(args, input=data, capture_output=True, cwd=ROOT, timeout=60)
    if success and result.returncode:
        # No command output is included: a provider may include key material.
        raise RuntimeError(
            f"Probe command {args[0]} {args[1]} failed ({result.returncode})"
        )
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    source = (ROOT / "scripts/pq_runtime_probe.py").read_text()
    report = json.loads(
        run(
            ["docker", "compose", "exec", "-T", "backend", "python", "-c", source]
        ).stdout
    )
    report["source_revision"] = (
        run(["git", "rev-parse", "HEAD"]).stdout.decode().strip()
    )
    report["probe_sha256"] = {
        name: hashlib.sha256((ROOT / "scripts" / name).read_bytes()).hexdigest()
        for name in ("pq_runtime_probe.py", "probe_post_quantum.py")
    }
    report["host_openssl"] = run(["openssl", "version"]).stdout.decode().strip()
    report["service_images"] = {}
    for service in ("backend", "worker", "scheduler"):
        container = (
            run(["docker", "compose", "ps", "-q", service]).stdout.decode().strip()
        )
        if not container:
            raise RuntimeError(f"Existing {service} container is required")
        report["service_images"][service] = (
            run(["docker", "inspect", "--format", "{{.Image}}", container])
            .stdout.decode()
            .strip()
        )
    with tempfile.TemporaryDirectory(prefix="tekdocs-pq-interop-") as directory:
        root = Path(directory)

        def file(name):
            return str(root / name)

        vector = report["public_vector"]
        (root / "message").write_bytes(base64.b64decode(vector["message_b64"]))
        (root / "docker.sig").write_bytes(base64.b64decode(vector["signature_b64"]))
        (root / "docker.pub").write_text(vector["public_pem"])
        run(
            [
                "openssl",
                "pkeyutl",
                "-verify",
                "-pubin",
                "-inkey",
                file("docker.pub"),
                "-rawin",
                "-in",
                file("message"),
                "-sigfile",
                file("docker.sig"),
            ]
        )
        run(["openssl", "genpkey", "-algorithm", "ML-DSA-65", "-out", file("key")])
        os.chmod(root / "key", 0o600)
        run(["openssl", "pkey", "-in", file("key"), "-pubout", "-out", file("public")])
        run(
            [
                "openssl",
                "pkeyutl",
                "-sign",
                "-rawin",
                "-inkey",
                file("key"),
                "-in",
                file("message"),
                "-out",
                file("host.sig"),
            ]
        )
        external = {
            "public_pem": (root / "public").read_text(),
            "message_b64": vector["message_b64"],
            "signature_b64": base64.b64encode(
                (root / "host.sig").read_bytes()
            ).decode(),
        }
        report["host_public_vector"] = external
        report["service_verification"] = {}
        for service in ("backend", "worker", "scheduler"):
            report["service_verification"][service] = json.loads(
                run(
                    [
                        "docker",
                        "compose",
                        "exec",
                        "-T",
                        service,
                        "python",
                        "-c",
                        source,
                        "verify",
                    ],
                    data=json.dumps(external).encode(),
                ).stdout
            )
        report["docker_to_host_verification"] = True
        run(
            [
                "openssl",
                "req",
                "-new",
                "-x509",
                "-key",
                file("key"),
                "-subj",
                "/CN=TekDocs synthetic probe",
                "-days",
                "1",
                "-out",
                file("cert"),
            ]
        )
        run(["openssl", "genpkey", "-algorithm", "ED25519", "-out", file("edkey")])
        os.chmod(root / "edkey", 0o600)
        run(
            [
                "openssl",
                "req",
                "-new",
                "-x509",
                "-key",
                file("edkey"),
                "-subj",
                "/CN=TekDocs synthetic Ed25519",
                "-days",
                "1",
                "-out",
                file("edcert"),
            ]
        )
        run(
            [
                "openssl",
                "cms",
                "-sign",
                "-binary",
                "-in",
                file("message"),
                "-signer",
                file("cert"),
                "-inkey",
                file("key"),
                "-signer",
                file("edcert"),
                "-inkey",
                file("edkey"),
                "-md",
                "sha512",
                "-nosmimecap",
                "-outform",
                "DER",
                "-out",
                file("cms"),
            ]
        )
        (root / "trust").write_bytes(
            (root / "cert").read_bytes() + (root / "edcert").read_bytes()
        )
        verify = [
            "openssl",
            "cms",
            "-verify",
            "-binary",
            "-inform",
            "DER",
            "-in",
            file("cms"),
            "-content",
            file("message"),
            "-CAfile",
            file("trust"),
            "-purpose",
            "any",
            "-out",
            file("verified"),
        ]
        run(verify)
        if (root / "verified").read_bytes() != (root / "message").read_bytes():
            raise AssertionError("CMS changed content")
        (root / "message").write_bytes(b"changed")
        if run(verify, success=False).returncode == 0:
            raise AssertionError("CMS accepted changed content")
        report["host_cms"] = {
            "format": "RFC 5652/9882/8419 CMS SignedData, Ed25519 and ML-DSA-65, detached DER, SHA-512 signed attributes",
            "bytes": (root / "cms").stat().st_size,
            "verified": True,
            "tamper_rejected": True,
            "runtime_adapter_verified": False,
        }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2) + "\n")
    print(
        json.dumps(
            {
                key: value
                for key, value in report.items()
                if key not in ("public_vector", "host_public_vector")
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
