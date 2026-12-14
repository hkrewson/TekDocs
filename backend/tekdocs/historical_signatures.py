"""Historical signature dispatch, separate from payload, custody and access policy.

All supported legacy profiles sign a SHA-256 digest with Ed25519. Payload
serialization stays with the original producers/readers. This module never loads
private keys, consults settings, fetches trust material, or dispatches to CMS.
Compliance v1 retains its embedded-key integrity policy; it is not issuer trust.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
from dataclasses import dataclass
from enum import StrEnum
from types import MappingProxyType

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey


class SignatureFamily(StrEnum):
    DOCUMENT = "document"
    REPOSITORY_EVIDENCE = "repository_evidence"
    REPOSITORY_STATIC = "repository_static"
    INVOICE = "invoice"
    COMPLIANCE = "compliance"


HISTORICAL_FORMATS = MappingProxyType({
    SignatureFamily.DOCUMENT: frozenset(f"tekdocs-static-publication/v{i}" for i in range(1, 14)),
    SignatureFamily.REPOSITORY_EVIDENCE: frozenset(
        f"tekdocs-repository-publication-evidence/v{i}" for i in range(1, 5)
    ),
    SignatureFamily.REPOSITORY_STATIC: frozenset(
        f"tekdocs-repository-static-publication/v{i}" for i in range(1, 3)
    ),
    SignatureFamily.INVOICE: frozenset({"tekdocs-issued-invoice/v1"}),
    SignatureFamily.COMPLIANCE: frozenset({"tekdocs-compliance-evidence/v1"}),
})


@dataclass(frozen=True, slots=True)
class HistoricalVerification:
    profile_valid: bool
    digest_valid: bool
    signature_valid: bool
    key_fingerprint_valid: bool
    trusted_key: bool
    trust_valid: bool

    @property
    def valid(self) -> bool:
        return all((self.profile_valid, self.digest_valid, self.signature_valid,
                    self.key_fingerprint_valid, self.trust_valid))


def verify_historical_digest(
    *, family: SignatureFamily, format_name: object, algorithm: object,
    digest: bytes, content_digest: object, public_key: object, signature: object,
    key_fingerprint: object, trusted_fingerprints: frozenset[str] | None,
) -> HistoricalVerification:
    """Verify an independently calculated legacy digest and explicit trust policy.

    None is permitted only for compliance v1's historical embedded-key policy.
    An empty trust set rejects every issuer for all other families. Unknown
    versions/algorithms fail closed; stored labels never select a fallback.
    The caller must still verify record identity, retained bytes and permission.
    """
    profile_valid = (
        isinstance(format_name, str)
        and format_name in HISTORICAL_FORMATS.get(family, frozenset())
        and algorithm == "Ed25519"
        and len(digest) == 32
    )
    digest_valid = digest.hex() == content_digest
    trusted = (
        isinstance(key_fingerprint, str)
        and trusted_fingerprints is not None
        and key_fingerprint in trusted_fingerprints
    )
    trust_valid = trusted or (family == SignatureFamily.COMPLIANCE and trusted_fingerprints is None)
    signature_valid = False
    fingerprint_valid = False
    if profile_valid and isinstance(public_key, str) and isinstance(signature, str):
        try:
            # Preserve the historical per-family encoding interpretation.
            if family == SignatureFamily.COMPLIANCE:
                raw_key = base64.urlsafe_b64decode(public_key)
                raw_signature = base64.urlsafe_b64decode(signature)
            else:
                raw_key = base64.b64decode(public_key.encode("ascii"), altchars=b"-_", validate=True)
                raw_signature = base64.b64decode(signature.encode("ascii"), altchars=b"-_", validate=True)
            fingerprint_valid = hashlib.sha256(raw_key).hexdigest() == key_fingerprint
            Ed25519PublicKey.from_public_bytes(raw_key).verify(raw_signature, digest)
            signature_valid = True
        except (UnicodeEncodeError, binascii.Error, ValueError, InvalidSignature):
            pass
    return HistoricalVerification(profile_valid, digest_valid, signature_valid,
                                  fingerprint_valid, trusted, trust_valid)
