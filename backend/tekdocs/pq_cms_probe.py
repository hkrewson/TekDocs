"""Database-free CMS capability/negative probe for exact production images.

Only synthetic keys are generated. They never leave the process. Standard output
contains aggregate results and, when requested, a public interoperability vector.
"""

from __future__ import annotations

import argparse
import asyncio
import base64
import importlib.metadata
import json
import os
import platform
import time
from datetime import UTC, datetime, timedelta
from typing import Any

from asn1crypto import cms
from cryptography import x509
from cryptography.hazmat.backends.openssl.backend import backend
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ed25519, mldsa
from cryptography.x509.oid import NameOID

from tekdocs.pq_cms import CMSProfileError, SigningIdentity, sign_detached, verify_detached


def synthetic_identities() -> tuple[SigningIdentity, SigningIdentity]:
    identities = []
    for factory in (ed25519.Ed25519PrivateKey, mldsa.MLDSA65PrivateKey):
        key = factory.generate()
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "TekDocs synthetic CMS probe")])
        now = datetime.now(UTC)
        cert = (
            x509.CertificateBuilder()
            .subject_name(name)
            .issuer_name(name)
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(days=1))
            .not_valid_after(now + timedelta(days=1))
            .sign(key, None)
        )
        identities.append(
            SigningIdentity(
                certificate_der=cert.public_bytes(serialization.Encoding.DER),
                private_key_der=key.private_bytes(
                    serialization.Encoding.DER,
                    serialization.PrivateFormat.PKCS8,
                    serialization.NoEncryption(),
                ),
            )
        )
    return identities[0], identities[1]


def run_probe(*, public_vector: bool = False) -> dict[str, Any]:
    identities = synthetic_identities()
    pins = (identities[0].certificate_der, identities[1].certificate_der)
    payload = b'{"format":"tekdocs-pq-synthetic/v1","scope":"synthetic-only"}'
    started = time.perf_counter()
    envelope = asyncio.run(sign_detached(payload, identities))
    sign_ms = (time.perf_counter() - started) * 1000
    started = time.perf_counter()
    verify_detached(envelope, payload, pins)
    verify_ms = (time.perf_counter() - started) * 1000

    stripped = cms.ContentInfo.load(envelope)
    stripped["content"]["signer_infos"] = cms.SignerInfos([stripped["content"]["signer_infos"][0]])
    duplicate = cms.ContentInfo.load(envelope)
    duplicate["content"]["signer_infos"] = cms.SignerInfos([duplicate["content"]["signer_infos"][0]] * 2)
    altered = cms.ContentInfo.load(envelope)
    altered["content"]["signer_infos"][0]["digest_algorithm"]["algorithm"] = "sha384"
    without_protection = cms.ContentInfo.load(envelope)
    info = without_protection["content"]["signer_infos"][0]
    info["signed_attrs"] = cms.CMSAttributes(
        [attribute for attribute in info["signed_attrs"] if attribute["type"].native != "cms_algorithm_protection"]
    )
    bad_signature = cms.ContentInfo.load(envelope)
    info = bad_signature["content"]["signer_infos"][0]
    raw = info["signature"].native
    info["signature"] = bytes([raw[0] ^ 1]) + raw[1:]
    foreign = synthetic_identities()
    cases = {
        "payload_tamper": (envelope, payload + b"changed", pins),
        "truncated_der": (envelope[:-1], payload, pins),
        "trailing_der": (envelope + b"\x00", payload, pins),
        "oversized_der": (b"\x00" * 65537, payload, pins),
        "signer_stripping": (stripped.dump(), payload, pins),
        "duplicate_signer": (duplicate.dump(), payload, pins),
        "algorithm_substitution": (altered.dump(), payload, pins),
        "missing_algorithm_protection": (without_protection.dump(), payload, pins),
        "signature_tamper": (bad_signature.dump(), payload, pins),
        "trust_substitution": (envelope, payload, (foreign[0].certificate_der, foreign[1].certificate_der)),
    }
    for name, arguments in cases.items():
        try:
            verify_detached(*arguments)
        except CMSProfileError:
            continue
        raise RuntimeError(f"CMS probe accepted invalid case: {name}")
    result: dict[str, Any] = {
        "profile": "tekdocs-cms-ed25519-mldsa65-v1",
        "verified": True,
        "negative_cases": list(cases),
        "cms_bytes": len(envelope),
        "sign_ms": round(sign_ms, 3),
        "verify_ms": round(verify_ms, 3),
        "architecture": platform.machine(),
        "python": platform.python_version(),
        "openssl": backend.openssl_version_text(),
        "packages": {
            name: importlib.metadata.version(name)
            for name in (
                "pyHanko",
                "pyhanko-certvalidator",
                "asn1crypto",
                "cryptography",
            )
        },
        "source_revision": os.environ.get("TEKDOCS_SOURCE_REVISION", "unknown"),
        "image_variant": os.environ.get("TEKDOCS_IMAGE_VARIANT", "unknown"),
    }
    if public_vector:
        result["public_vector"] = {
            "payload": base64.b64encode(payload).decode(),
            "cms": base64.b64encode(envelope).decode(),
            "certificates": [base64.b64encode(cert).decode() for cert in pins],
        }
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expected-architecture", choices=("x86_64", "aarch64"))
    parser.add_argument("--expected-variant", choices=("production", "development"))
    parser.add_argument("--expected-revision")
    parser.add_argument("--public-vector", action="store_true")
    args = parser.parse_args()
    for actual, expected in (
        (platform.machine(), args.expected_architecture),
        (os.environ.get("TEKDOCS_IMAGE_VARIANT"), args.expected_variant),
        (os.environ.get("TEKDOCS_SOURCE_REVISION"), args.expected_revision),
    ):
        if expected is not None and actual != expected:
            raise SystemExit("CMS probe runtime identity mismatch")
    print(json.dumps(run_probe(public_vector=args.public_vector), indent=2))


if __name__ == "__main__":
    main()
