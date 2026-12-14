"""Real synthetic cryptography; no DB or production signing configuration."""

import asyncio
import base64
import io
import json
import os
import socket
from dataclasses import replace
from pathlib import Path
from types import SimpleNamespace

import pytest
from asn1crypto import cms, core
from cryptography.exceptions import UnsupportedAlgorithm
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import mldsa

from tekdocs.pq_cms import CMSProfileError, SigningIdentity, sign_detached, verify_detached
from tekdocs.pq_cms_probe import run_probe, synthetic_identities
from tekdocs.recovery_archive import decrypt_file, encrypt_stream


@pytest.fixture(scope="module")
def sample():
    identities = synthetic_identities()
    payload = b'{"format":"synthetic/v1","workspace":"synthetic-A"}'
    envelope = asyncio.run(sign_detached(payload, identities))
    return payload, envelope, identities


def pins(identities):
    return tuple(identity.certificate_der for identity in identities)


def test_profile_probe_rejects_attacks():
    result = run_probe()
    assert result["verified"]
    assert len(result["negative_cases"]) == 10


def test_offline_signing(sample, monkeypatch):
    payload, _, identities = sample

    def deny(*args, **kwargs):
        raise AssertionError("Signing attempted network access")

    # The loop creates its local wakeup socketpair before transport is denied.
    loop = asyncio.new_event_loop()
    try:
        with monkeypatch.context() as patch:
            patch.setattr(socket, "socket", deny)
            envelope = loop.run_until_complete(sign_detached(payload, identities))
            verify_detached(envelope, payload, pins(identities))
    finally:
        loop.close()


def test_offline_verification_needs_only_pins(sample, monkeypatch):
    payload, envelope, identities = sample

    def deny(*args, **kwargs):
        raise AssertionError("Verification attempted network or private-key loading")

    monkeypatch.setattr(socket, "socket", deny)
    monkeypatch.setattr(serialization, "load_der_private_key", deny)
    verify_detached(envelope, payload, pins(identities))


@pytest.mark.parametrize(
    "change",
    [
        "extra_signer",
        "extra_cert",
        "missing_cert",
        "unknown_signature",
        "signature_parameters",
        "embedded_content",
        "wrong_content_type",
        "unsigned_attributes",
        "duplicate_attribute",
        "unknown_attribute",
        "wrong_sid",
        "algorithm_protection",
        "digest_set",
        "noncanonical_ber",
    ],
)
def test_rejects_nonprofile_envelopes(sample, change):
    payload, envelope, identities = sample
    obj = cms.ContentInfo.load(envelope)
    signed = obj["content"]
    info = signed["signer_infos"][0]
    if change == "extra_signer":
        signed["signer_infos"].append(info.copy())
    elif change == "extra_cert":
        signed["certificates"].append(signed["certificates"][0].copy())
    elif change == "missing_cert":
        signed["certificates"] = cms.CertificateSet([signed["certificates"][0]])
    elif change == "unknown_signature":
        info["signature_algorithm"]["algorithm"] = "1.2.3.4"
    elif change == "signature_parameters":
        info["signature_algorithm"]["parameters"] = core.Null()
    elif change == "embedded_content":
        signed["encap_content_info"]["content"] = core.OctetString(payload)
    elif change == "wrong_content_type":
        signed["encap_content_info"]["content_type"] = "signed_data"
    elif change == "unsigned_attributes":
        info["unsigned_attrs"] = cms.CMSAttributes(
            [
                cms.CMSAttribute(
                    {
                        "type": "1.2.3.4",
                        "values": [core.OctetString(b"synthetic")],
                    }
                )
            ]
        )
    elif change == "duplicate_attribute":
        info["signed_attrs"].append(info["signed_attrs"][0].copy())
    elif change == "unknown_attribute":
        info["signed_attrs"][0] = cms.CMSAttribute({"type": "1.2.3.4", "values": [core.Null()]})
    elif change == "wrong_sid":
        info["sid"] = cms.SignerIdentifier(
            {
                "issuer_and_serial_number": {
                    "issuer": info["sid"].chosen["issuer"],
                    "serial_number": 1,
                }
            }
        )
    elif change == "algorithm_protection":
        for attribute in info["signed_attrs"]:
            if attribute["type"].native == "cms_algorithm_protection":
                attribute["values"][0]["digest_algorithm"]["algorithm"] = "sha384"
    elif change == "digest_set":
        signed["digest_algorithms"][0]["algorithm"] = "sha384"
    encoded = obj.dump()
    if change == "wrong_sid":
        assert any(
            item["sid"].chosen["serial_number"].native == 1
            for item in cms.ContentInfo.load(encoded)["content"]["signer_infos"]
        )
    if change == "noncanonical_ber":
        # An otherwise identical, cryptographically valid outer indefinite SEQUENCE.
        count = encoded[1] & 127
        encoded = b"\x30\x80" + encoded[2 + count :] + b"\x00\x00"
    with pytest.raises(CMSProfileError, match="required profile"):
        verify_detached(encoded, payload, pins(identities))


def test_missing_protection_rejected_even_with_valid_replacement_signature(sample):
    payload, envelope, identities = sample
    obj = cms.ContentInfo.load(envelope)
    for info in obj["content"]["signer_infos"]:
        if info["signature_algorithm"]["algorithm"].native == "ed25519":
            info["signed_attrs"] = cms.CMSAttributes(
                [
                    attribute
                    for attribute in info["signed_attrs"]
                    if attribute["type"].native != "cms_algorithm_protection"
                ]
            )
            key = serialization.load_der_private_key(identities[0].private_key_der, None)
            info["signature"] = key.sign(info["signed_attrs"].untag().dump())
    with pytest.raises(CMSProfileError):
        verify_detached(obj.dump(), payload, pins(identities))


def test_wrong_private_key_cannot_produce_accepted_evidence(sample):
    payload, _, identities = sample
    other = synthetic_identities()
    wrong = replace(identities[0], private_key_der=other[0].private_key_der)
    with pytest.raises(CMSProfileError):
        asyncio.run(sign_detached(payload, (wrong, identities[1])))


def test_signing_roundtrip_after_serialized_key_recovery(sample, tmp_path):
    payload, old_envelope, identities = sample
    restored = []
    recovery_key = os.urandom(32)
    for index, identity in enumerate(identities):
        encrypted = io.BytesIO()
        encrypt_stream(io.BytesIO(identity.private_key_der), encrypted, key=recovery_key, label="synthetic-key")
        archive, recovered = tmp_path / f"key-{index}.tdr", tmp_path / f"key-{index}.der"
        archive.write_bytes(encrypted.getvalue())
        decrypt_file(archive, recovered, key=recovery_key, label="synthetic-key")
        assert recovered.read_bytes() == identity.private_key_der
        key = serialization.load_der_private_key(recovered.read_bytes(), None)
        restored.append(
            SigningIdentity(
                identity.certificate_der,
                key.private_bytes(
                    serialization.Encoding.DER,
                    serialization.PrivateFormat.PKCS8,
                    serialization.NoEncryption(),
                ),
            )
        )
    new_envelope = asyncio.run(sign_detached(payload, tuple(restored)))
    verify_detached(old_envelope, payload, pins(restored))
    verify_detached(new_envelope, payload, pins(restored))


def test_pre_pq_publication_bytes_and_signature_survive_provider_upgrade(settings):
    from apps.core.publications import snapshot_payload, verify_publication

    fixture = json.loads((Path(__file__).parent / "fixtures/pq_legacy_publication.json").read_text())
    assert fixture.pop("generated_with") == "50.0.0"
    expected_payload = base64.b64decode(fixture.pop("payload_b64"))
    settings.TEKDOCS_PUBLICATION_RETIRED_KEY_FINGERPRINTS = (fixture["key_fingerprint"],)
    publication = SimpleNamespace(**fixture)
    assert (
        snapshot_payload(
            manifest=publication.manifest,
            markdown=publication.canonical_markdown,
            sanitized_html=publication.sanitized_html,
        )
        == expected_payload
    )
    assert verify_publication(publication)["valid"]
    publication.canonical_markdown += "tampered"
    assert not verify_publication(publication)["valid"]


def test_missing_provider_is_fatal(monkeypatch):
    def unavailable():
        raise UnsupportedAlgorithm("synthetic unavailable provider")

    monkeypatch.setattr(mldsa.MLDSA65PrivateKey, "generate", unavailable)
    with pytest.raises(UnsupportedAlgorithm):
        run_probe()
