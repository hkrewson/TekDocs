"""Offline, explicitly pinned CMS profile. Not connected to application issuance.

pyHanko owns CMS signing and signature/attribute validation; asn1crypto owns ASN.1
encoding. This module enforces TekDocs' narrower two-signer and input policy.
The caller supplies trusted certificates and the exact expected payload bytes.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, field
from typing import Any

from asn1crypto import cms, keys, x509
from cryptography.exceptions import UnsupportedAlgorithm
from pyhanko.sign.signers import SimpleSigner
from pyhanko.sign.validation.errors import SignatureValidationError
from pyhanko.sign.validation.generic_cms import validate_sig_integrity
from pyhanko_certvalidator.registry import SimpleCertificateStore

MAX_CMS_BYTES = 64 * 1024
MAX_CERT_BYTES = 16 * 1024
MAX_PAYLOAD_BYTES = 16 * 1024 * 1024
ALGORITHMS = frozenset({"ed25519", "mldsa65"})
REQUIRED_ATTRIBUTES = frozenset(
    {
        "content_type",
        "message_digest",
        "cms_algorithm_protection",
        "signing_certificate_v2",
    }
)


class CMSProfileError(ValueError):
    """Fixed public failure: never return parser, payload or key diagnostics."""


@dataclass(frozen=True)
class SigningIdentity:
    certificate_der: bytes
    private_key_der: bytes = field(repr=False)


def _require(condition: bool) -> None:
    if not condition:
        raise CMSProfileError("CMS evidence does not satisfy the required profile.")


def _certificates(values: tuple[bytes, bytes]) -> dict[str, Any]:
    _require(len(values) == 2)
    result = {}
    for value in values:
        _require(isinstance(value, bytes) and 0 < len(value) <= MAX_CERT_BYTES)
        cert = x509.Certificate.load(value, strict=True)
        _require(cert.dump(force=True) == value)
        algorithm = cert.public_key.algorithm
        _require(algorithm in ALGORITHMS and algorithm not in result)
        _require(cert.public_key["algorithm"]["parameters"].dump() == b"")
        result[algorithm] = cert
    _require(set(result) == ALGORITHMS)
    return result


def _verify(envelope: bytes, payload: bytes, trusted: tuple[bytes, bytes]) -> None:
    _require(isinstance(envelope, bytes) and 0 < len(envelope) <= MAX_CMS_BYTES)
    _require(isinstance(payload, bytes) and len(payload) <= MAX_PAYLOAD_BYTES)
    expected = _certificates(trusted)
    container = cms.ContentInfo.load(envelope, strict=True)
    _require(container["content_type"].native == "signed_data")
    signed = container["content"]
    _require(signed["version"].native == "v1")
    _require(signed["encap_content_info"]["content_type"].native == "data")
    _require(signed["encap_content_info"]["content"].native is None)
    _require(signed["crls"].native is None)
    _require(len(signed["digest_algorithms"]) == 1)
    _require(signed["digest_algorithms"][0]["algorithm"].native == "sha512")
    _require(signed["digest_algorithms"][0]["parameters"].dump() in (b"", b"\x05\x00"))
    _require(len(signed["certificates"]) == 2 and len(signed["signer_infos"]) == 2)
    embedded = []
    for choice in signed["certificates"]:
        _require(choice.name == "certificate")
        embedded.append(choice.chosen.dump())
    _require(set(embedded) == set(trusted))
    seen = set()
    digest = hashlib.sha512(payload).digest()
    for info in signed["signer_infos"]:
        algorithm = info["signature_algorithm"]["algorithm"].native
        _require(algorithm in expected and algorithm not in seen)
        seen.add(algorithm)
        cert = expected[algorithm]
        _require(info["version"].native == "v1")
        _require(info["sid"].name == "issuer_and_serial_number")
        identity = info["sid"].chosen
        _require(identity["issuer"].dump() == cert.issuer.dump())
        _require(identity["serial_number"].native == cert.serial_number)
        _require(info["signature_algorithm"]["parameters"].dump() == b"")
        _require(info["digest_algorithm"]["algorithm"].native == "sha512")
        _require(info["digest_algorithm"]["parameters"].dump() in (b"", b"\x05\x00"))
        _require(info["unsigned_attrs"].native is None)
        attributes = info["signed_attrs"]
        _require(len(attributes) == len(REQUIRED_ATTRIBUTES))
        _require({attribute["type"].native for attribute in attributes} == REQUIRED_ATTRIBUTES)
        _require(all(len(attribute["values"]) == 1 for attribute in attributes))
        _require(len(info["signature"].native) == (64 if algorithm == "ed25519" else 3309))
        intact, valid = validate_sig_integrity(info, cert, "data", digest)
        _require(intact and valid)
    _require(seen == ALGORITHMS)
    # Force canonical encoding after all profile fields have been parsed. This
    # rejects BER/indefinite lengths, noncanonical SET order and trailing input.
    _require(container.dump(force=True) == envelope)


def verify_detached(envelope: bytes, payload: bytes, trusted_certificates: tuple[bytes, bytes]) -> None:
    """Require both exact pinned signers; no CA discovery, network or private key.

    The pins MUST originate in trusted caller state, never in the envelope.
    Payload version, record/scope binding and key activation policy are caller
    responsibilities. This API does not assert issuance time or certificate PKI.
    """
    try:
        _verify(envelope, payload, trusted_certificates)
    except (
        ValueError,
        TypeError,
        KeyError,
        IndexError,
        OverflowError,
        RecursionError,
        SignatureValidationError,
        UnsupportedAlgorithm,
    ) as exc:
        raise CMSProfileError("CMS evidence does not satisfy the required profile.") from exc


async def sign_detached(payload: bytes, identities: tuple[SigningIdentity, SigningIdentity]) -> bytes:
    """Create a standard dual-signer object; only research/tests call this today."""
    try:
        _require(isinstance(payload, bytes) and len(payload) <= MAX_PAYLOAD_BYTES)
        _require(len(identities) == 2)
        trusted = (identities[0].certificate_der, identities[1].certificate_der)
        _certificates(trusted)
        containers = []
        for identity in identities:
            _require(0 < len(identity.private_key_der) <= 4096)
            signer = SimpleSigner(
                signing_cert=x509.Certificate.load(identity.certificate_der, strict=True),
                signing_key=keys.PrivateKeyInfo.load(identity.private_key_der, strict=True),
                cert_registry=SimpleCertificateStore(),  # type: ignore[no-untyped-call]  # upstream constructor
            )
            containers.append(await signer.async_sign_general_data(payload, "sha512", detached=True))
        result = containers[0]
        signed = result["content"]
        # CMS supports a SET OF signers. Each library-produced signer authenticates
        # the same detached content; no signatures or signed attributes are edited.
        signed["signer_infos"] = cms.SignerInfos([container["content"]["signer_infos"][0] for container in containers])
        signed["certificates"] = cms.CertificateSet(
            [container["content"]["certificates"][0] for container in containers]
        )
        encoded = result.dump()
        verify_detached(encoded, payload, trusted)
        return bytes(encoded)
    except (
        ValueError,
        TypeError,
        KeyError,
        IndexError,
        OverflowError,
        RecursionError,
        SignatureValidationError,
        UnsupportedAlgorithm,
    ) as exc:
        raise CMSProfileError("CMS signing is unavailable for the required profile.") from exc
