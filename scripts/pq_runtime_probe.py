"""Synthetic, database-free probe; run through the existing Compose backend.

Never imports Django settings or reads deployment keys. Only public test vectors
and aggregate measurements leave the process. This is not a product verifier.
"""

from __future__ import annotations

import base64
import io
import json
import os
import platform
import statistics
import sys
import tempfile
import time
from pathlib import Path

import cryptography
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.backends.openssl.backend import backend
from cryptography.hazmat.primitives import serialization as ser
from cryptography.hazmat.primitives.asymmetric.mldsa import (
    MLDSA65PrivateKey,
    MLDSA65PublicKey,
)


def measure(operation, count=30):
    samples = []
    for _ in range(count):
        started = time.perf_counter()
        operation()
        samples.append((time.perf_counter() - started) * 1000)
    return {
        "samples": count,
        "median_ms": round(statistics.median(samples), 4),
        "max_ms": round(max(samples), 4),
    }


def rejected(operation, errors):
    try:
        operation()
    except errors:
        return
    raise AssertionError("Malformed synthetic input was accepted")


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "verify":
        vector = json.load(sys.stdin)
        public = ser.load_pem_public_key(vector["public_pem"].encode())
        if not isinstance(public, MLDSA65PublicKey):
            raise AssertionError("Wrong public key algorithm")
        message = base64.b64decode(vector["message_b64"], validate=True)
        signature = base64.b64decode(vector["signature_b64"], validate=True)
        public.verify(signature, message)
        rejected(
            lambda: public.verify(signature, message + b"changed"), InvalidSignature
        )
        print(
            json.dumps(
                {
                    "external_vector_verified": True,
                    "tamper_rejected": True,
                    "cryptography": cryptography.__version__,
                    "openssl": backend.openssl_version_text(),
                    "architecture": platform.machine(),
                }
            )
        )
        return

    key = MLDSA65PrivateKey.generate()
    public = key.public_key()
    message = b"TekDocs TD-PQ-001 synthetic interoperability vector; no customer data."
    signature = key.sign(message)
    public.verify(signature, message)
    pem = key.private_bytes(
        ser.Encoding.PEM, ser.PrivateFormat.PKCS8, ser.NoEncryption()
    )
    der = key.private_bytes(
        ser.Encoding.DER, ser.PrivateFormat.PKCS8, ser.NoEncryption()
    )
    for restored in (
        ser.load_pem_private_key(pem, None),
        ser.load_der_private_key(der, None),
        MLDSA65PrivateKey.from_seed_bytes(key.private_bytes_raw()),
    ):
        public.verify(restored.sign(message), message)
    rejected(lambda: public.verify(signature, message + b"changed"), InvalidSignature)
    rejected(lambda: public.verify(signature[:-1], message), InvalidSignature)
    rejected(
        lambda: MLDSA65PrivateKey.generate().public_key().verify(signature, message),
        InvalidSignature,
    )
    contextual = key.sign(message, b"tekdocs-synthetic-context")
    rejected(
        lambda: public.verify(contextual, message, b"wrong-context"), InvalidSignature
    )
    rejected(lambda: MLDSA65PublicKey.from_public_bytes(b"short"), ValueError)
    rejected(lambda: MLDSA65PrivateKey.from_seed_bytes(b"short"), ValueError)
    rejected(lambda: ser.load_der_private_key(der[:-1], None), ValueError)
    payload = b"synthetic-content\n" * 65536
    payload_signature = key.sign(payload)
    from tekdocs.recovery_archive import decrypt_file, encrypt_stream

    with tempfile.TemporaryDirectory(prefix="tekdocs-pq-probe-") as directory:
        root = Path(directory)
        recovery_key = os.urandom(32)
        archive = io.BytesIO()
        started = time.perf_counter()
        encrypt_stream(
            io.BytesIO(payload), archive, key=recovery_key, label="synthetic-probe"
        )
        encrypt_ms = (time.perf_counter() - started) * 1000
        (root / "archive").write_bytes(archive.getvalue())
        started = time.perf_counter()
        decrypt_file(
            root / "archive",
            root / "restored",
            key=recovery_key,
            label="synthetic-probe",
        )
        decrypt_ms = (time.perf_counter() - started) * 1000
        if (root / "restored").read_bytes() != payload:
            raise AssertionError("Recovery bytes differ")
    report = {
        "cryptography": cryptography.__version__,
        "openssl": backend.openssl_version_text(),
        "architecture": platform.machine(),
        "python": platform.python_version(),
        "capability": "ML-DSA-65 generate/serialize/sign/verify passed",
        "negative_cases_passed": 7,
        "sizes": {
            "signature": len(signature),
            "signature_base64": len(base64.b64encode(signature)),
            "public_raw": len(public.public_bytes_raw()),
            "private_seed": len(key.private_bytes_raw()),
            "private_pkcs8_pem": len(pem),
            "private_pkcs8_der": len(der),
            "public_spki_der": len(
                public.public_bytes(
                    ser.Encoding.DER, ser.PublicFormat.SubjectPublicKeyInfo
                )
            ),
        },
        "keygen": measure(MLDSA65PrivateKey.generate),
        "sign_small": measure(lambda: key.sign(message)),
        "verify_small": measure(lambda: public.verify(signature, message)),
        "payload_bytes": len(payload),
        "sign_payload": measure(lambda: key.sign(payload)),
        "verify_payload": measure(lambda: public.verify(payload_signature, payload)),
        "recovery_microbenchmark": {
            "bytes": len(payload),
            "encrypt_ms": round(encrypt_ms, 4),
            "decrypt_ms": round(decrypt_ms, 4),
            "exact_roundtrip": True,
        },
        "public_vector": {
            "message_b64": base64.b64encode(message).decode(),
            "signature_b64": base64.b64encode(signature).decode(),
            "public_pem": public.public_bytes(
                ser.Encoding.PEM, ser.PublicFormat.SubjectPublicKeyInfo
            ).decode(),
        },
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
