"""Frozen pre-refactor signatures; full custody remains in family integration tests."""

import base64
import hashlib
import io
import json
import os
from pathlib import Path
from types import SimpleNamespace

import pytest

from apps.core import compliance_bundles, invoicing, publications
from apps.core import repository_publication_evidence as evidence
from apps.core import repository_static_publications as static
from tekdocs.historical_signatures import HISTORICAL_FORMATS, SignatureFamily, verify_historical_digest
from tekdocs.recovery_archive import decrypt_file, encrypt_stream

FIXTURE_PATH = Path(__file__).parent / "fixtures" / "historical_signatures.json"
FIXTURE = json.loads(FIXTURE_PATH.read_text())
CASES = FIXTURE["cases"]
PUBLIC = FIXTURE["verification_material"]


def payload(case):
    manifest = case["manifest"]
    match case["family"]:
        case "document":
            return publications.snapshot_payload(
                manifest=manifest, markdown=case["markdown"], sanitized_html=case["html"],
            )
        case "repository_evidence":
            return evidence.evidence_payload(manifest=manifest, markdown=case["markdown"])
        case "repository_static":
            return static._domain(case["format"]) + publications.canonical_json(manifest)
        case "invoice":
            return invoicing._canonical_json(manifest)
        case "compliance":
            return compliance_bundles.canonical_manifest_bytes(manifest)
        case _:
            raise AssertionError("Uncovered fixture family")


def arguments(case):
    return {
        "family": SignatureFamily(case["family"]), "format_name": case["format"],
        "algorithm": "Ed25519", "digest": hashlib.sha256(payload(case)).digest(),
        "content_digest": case["digest_sha256"], "public_key": PUBLIC["raw_b64"],
        "signature": case["signature_b64"], "key_fingerprint": PUBLIC["fingerprint_sha256"],
        "trusted_fingerprints": frozenset({PUBLIC["fingerprint_sha256"]}),
    }


def record(case):
    return SimpleNamespace(
        manifest=case["manifest"].copy(), canonical_markdown=case["markdown"], sanitized_html=case["html"],
        signature_algorithm="Ed25519", content_digest=case["digest_sha256"],
        public_key=PUBLIC["raw_b64"], signature=case["signature_b64"],
        key_fingerprint=PUBLIC["fingerprint_sha256"],
    )


def test_fixture_matrix_covers_every_historical_profile():
    assert len(CASES) == 21
    assert {(case["family"], case["format"]) for case in CASES} == {
        (family.value, version) for family, versions in HISTORICAL_FORMATS.items() for version in versions
    }


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["format"])
def test_frozen_payload_and_signature(case):
    # Expected bytes/signatures were captured before the refactor, never re-signed here.
    assert payload(case) == base64.b64decode(case["payload_b64"])
    result = verify_historical_digest(**arguments(case))
    assert result.valid
    assert result.trusted_key


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["format"])
@pytest.mark.parametrize("field,value", [
    ("digest", b"\x00" * 32), ("digest", b"short"), ("content_digest", "0" * 64),
    ("signature", base64.urlsafe_b64encode(b"\x00" * 64).decode()),
    ("signature", "%%%"), ("signature", "é"), ("signature", None),
    ("public_key", base64.urlsafe_b64encode(b"\x00" * 32).decode()),
    ("public_key", ""), ("public_key", "é"), ("public_key", None),
    ("key_fingerprint", "0" * 64), ("algorithm", "ML-DSA-65"),
    ("algorithm", "Ed25519+ML-DSA-65"), ("algorithm", ""),
    ("format_name", "tekdocs-static-publication/v999"), ("format_name", None),
    ("format_name", []), ("family", "unknown"), ("trusted_fingerprints", frozenset()),
])
def test_invalid_signature_metadata_and_untrusted_issuers_fail_closed(case, field, value):
    args = arguments(case)
    args[field] = value
    assert not verify_historical_digest(**args).valid


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["format"])
def test_missing_trust_only_preserves_compliance_embedded_key_policy(case):
    args = arguments(case)
    args["trusted_fingerprints"] = None
    result = verify_historical_digest(**args)
    assert result.valid is (case["family"] == "compliance")
    assert not result.trusted_key


@pytest.mark.parametrize("case", CASES, ids=lambda case: case["format"])
def test_each_family_preserves_legacy_base64_interpretation(case):
    args = arguments(case)
    args["signature"] += "\n"
    assert verify_historical_digest(**args).valid is (case["family"] == "compliance")


@pytest.mark.parametrize("case", [case for case in CASES if case["family"] == "document"],
                         ids=lambda case: case["format"])
def test_document_reader_retains_public_contract_and_retired_key_support(case, settings):
    settings.TEKDOCS_PUBLICATION_RETIRED_KEY_FINGERPRINTS = (PUBLIC["fingerprint_sha256"],)
    publication = record(case)
    assert publications.verify_publication(publication) == dict.fromkeys(
        ("valid", "digest_valid", "signature_valid", "key_fingerprint_valid", "trusted_key"), True,
    )
    publication.canonical_markdown += "tampered"
    assert not publications.verify_publication(publication)["valid"]
    publication = record(case)
    settings.TEKDOCS_PUBLICATION_RETIRED_KEY_FINGERPRINTS = ()
    result = publications.verify_publication(publication)
    assert result["signature_valid"] and not result["trusted_key"] and not result["valid"]


def test_compliance_reader_preserves_integrity_policy_and_rejects_wrong_labels():
    case = next(case for case in CASES if case["family"] == "compliance")
    bundle = record(case)
    assert compliance_bundles.verify_bundle(bundle)
    bundle.signature_algorithm = "CMS"
    assert not compliance_bundles.verify_bundle(bundle)
    bundle = record(case)
    bundle.manifest["title"] = "tampered"
    assert not compliance_bundles.verify_bundle(bundle)


def test_pure_verifier_never_loads_private_signing_material(monkeypatch):
    def forbidden():
        raise AssertionError("Historical cryptography must use only public material")
    monkeypatch.setattr(publications, "publication_signing_key", forbidden)
    for case in CASES:
        assert verify_historical_digest(**arguments(case)).valid


def test_existing_recovery_archive_preserves_all_frozen_signatures(tmp_path):
    key = os.urandom(32)
    encrypted = io.BytesIO()
    original = FIXTURE_PATH.read_bytes()
    encrypt_stream(io.BytesIO(original), encrypted, key=key, label="media")
    archive = tmp_path / "signatures.tdr"
    archive.write_bytes(encrypted.getvalue())
    restored = tmp_path / "historical_signatures.json"
    decrypt_file(archive, restored, key=key, label="media")
    assert restored.read_bytes() == original
    for case in json.loads(restored.read_bytes())["cases"]:
        assert verify_historical_digest(**arguments(case)).valid
