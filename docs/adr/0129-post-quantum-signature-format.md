# ADR 0129: CMS dual signatures for new retained evidence

Date: 2026-12-13. Status: accepted; dormant adapter and hosted production
validation complete. Application activation gates remain open.
Scope: TD-PQ-001 slice 1. Maintainer authorized inventory, Docker validation and
format selection; this record does not authorize deployment or new issuance.

## Context

TekDocs has several immutable Ed25519/SHA-256 evidence families and encrypted
recovery sets that must remain readable. ML-DSA-65 works in the retained Docker
services. The initial Python envelope APIs did not support it; subsequent
evaluation selected pyHanko 0.38.2 and validated its CMS signing/verification
with an independent host OpenSSL verifier. See the [inventory](../../planning/post-quantum-crypto-inventory.md)
and [evidence](../../planning/post-quantum-slice-1.md).

## Decision

Select **detached, DER-encoded CMS SignedData with exactly two SignerInfo entries:
Ed25519 and ML-DSA-65**, both required for new-format evidence. Use
[RFC 5652](https://www.rfc-editor.org/rfc/rfc5652),
[RFC 8419](https://www.rfc-editor.org/rfc/rfc8419) and
[RFC 9882](https://www.rfc-editor.org/rfc/rfc9882.html).
This is a multi-signature application policy over a standard container, not a
new composite cryptographic algorithm. Production implementation must use a
maintained CMS implementation. Do not implement ASN.1/CMS cryptography locally.

The maintained adapter is **pyHanko 0.38.2**, with pyhanko-certvalidator 0.33.1,
asn1crypto 1.5.1 and cryptography 51.0.1 locked with hashes. The local
`tekdocs.pq_cms` wrapper restricts the standard CMS object; it does not implement
ASN.1 or signature algorithms. pyHanko creates each SignerInfo and validates
signature integrity, content digest, signing-certificate binding and algorithm
protection. The wrapper assembles the standard signer/certificate SETs and
requires the exact two trusted certificate pins supplied independently by its
caller. It performs no discovery, fetching or PKI path building.

`SimpleSigner.async_sign_general_data` and `validate_sig_integrity` are the
upstream APIs used. The latter intentionally does not decide trust: the wrapper
enforces exact pins, issuer/serial identity, algorithm set, bounds and canonical
DER before accepting a result. No application route, task or publication writer
calls this module. Its profile is validated through tests and the image probe.

### Exact profile to implement

- ML-DSA-65 pure mode, OID `2.16.840.1.101.3.4.3.18`, with absent algorithm
  parameters and empty ML-DSA context as required for CMS. Ed25519 uses
  `1.3.101.112`, also with absent parameters. No HashML-DSA mode.
- SHA-512 content digest and CMS signed attributes for each signer. Require
  content-type and message-digest plus CMSAlgorithmProtection per RFC 6211;
  the adapter requires and tests this attribute, including absence after a valid
  replacement signature. Require the library's signing-certificate-v2 binding
  as the fourth signed attribute. No other signed or unsigned attributes are
  accepted in this initial profile. The ESS certificate digest uses the library's
  SHA-256 default in addition to an exact externally pinned certificate; it is
  not the sole trust or content binding.
- Both signers authenticate exactly the same persisted UTF-8 payload bytes.
  The new payload carries a distinct format version, artifact family/identity,
  installation/tenant/workspace scope, issuer, immutable key-set ID and required
  signer algorithms/key IDs. Verification compares these with trusted record
  state and the allowlisted version policy, not only envelope-supplied values.
- Use the existing sorted compact UTF-8 JSON encoder for new schema-defined
  payloads; store the exact signed bytes. Reject duplicate keys, non-finite
  numbers and schema-invalid values. Verifiers authenticate bytes before parsing
  and check their semantic binding to record state. Do not call this RFC 8785
  canonicalization or reserialize historical JSON.
- New content manifests bind retained file/source bytes with SHA-512. Preserve
  old SHA-256 fields and Git object IDs as compatibility identifiers, never as
  the only authentication binding for new PQ evidence. Overall assurance is
  bounded by hashes, trust and policy as well as ML-DSA; no blanket category-3
  claim for the entire system.
- Require exactly the enrolled Ed25519/ML-DSA pair and validate both signatures.
  A generic CMS success result alone is insufficient: verify expected signer
  count, algorithm set, key identities and scope. Missing/duplicate/extra signers,
  substituted keys, unknown versions and ambiguous encodings fail closed.
- Initial parsing limits: CMS DER at most 64 KiB, exactly two embedded signer
  certificates, each at most 16 KiB, no fetched intermediates/URLs, no unbounded
  certificate path search or unsigned attributes. Existing stricter per-family
  payload/file limits remain authoritative. Measure these bounds before release.
- Parse certificate/public-key structures with a maintained library. Trust comes
  from an authenticated installation-scoped key registry binding the key pair to
  issuer and allowed evidence families, not from a self-signed certificate or
  its subject name. Store exact public SPKI bytes and certificates, key IDs,
  activation/retirement/compromise events and policy history. Fingerprints are
  indexes, not replacements for the trusted key bytes.
- Use SHA-512 SPKI fingerprints for new key records. Preserve historical raw-key
  SHA-256 fingerprints verbatim. Installation-level custody matches the current
  single-MSP deployment; tenant/workspace binding in signed payloads and RLS
  remain mandatory. Cross-installation verification requires explicit trust import.
- Retained signature verification must not require a private key. Retirement
  stops issuance but preserves verification. Record certificate validity and
  compromise status separately; CMS signingTime is not a trusted timestamp.
  No claim of proof that signing preceded a compromise without independent
  timestamp evidence. New issuance requires an active valid enrolled key pair.

### Private-key and recovery contract

Use the library's seed-form PKCS#8 encoding for the new ML-DSA key, in a separate
file-backed secret; measured PEM size is 128 bytes. Preserve the current
Ed25519 file/decoder. Do not place private keys in CMS, APIs or evidence exports.
Store the trust history and policy alongside retained DB state, with required
private keys captured by a versioned, authenticated recovery inventory. Restore
must reconcile each key's derived public identity before enabling issuance.

Keep recovery-v2 reading, AES-GCM framing, labels, MAC and old secret inventory
semantics intact. New recovery manifests declare required key sets and minimum
reader capability. Old sets do not need PQ keys; new sets missing required keys
must fail preflight. Never regenerate keys on restore or treat a new private key
as equivalent to the missing original. Expanded key encodings need explicit
bounded support, not a blanket increase of all secret-file limits.

## Alternatives considered

- **JWS General JSON / COSE Sign:** standardized ML-DSA identifiers exist in
  RFC 9964, and multiple signatures fit the transition. Installed PyJWT and the
  reviewed joserfc documentation do not provide the needed support. Avoid a
  custom plugin; reconsider only with maintained, tested implementation evidence.
- **Raw ML-DSA or concatenated dual signatures:** primitive support alone is
  insufficient; would introduce a bespoke signature envelope. Rejected.
- **ML-DSA-only CMS:** viable fallback if a reviewed deployment cannot support
  both signers, but not selected because the standard dual-signer host prototype
  works. Any fallback requires an explicit ADR revision, never runtime fallback.
- **Composite ML-DSA:** newer standard profiles merit later review; no tested
  runtime implementation here. Separate CMS signers retain explicit key custody
  and avoid conflating historical Ed25519 material with new composite keys.
- **Re-sign all history:** violates immutable evidence and does not retroactively
  prove original PQ authorship. Rejected.

## Consequences and implementation gate

Compatible readers and authenticated trust recovery must land before new writers.
Historical rows remain on their existing verifiers; new rows cannot be downgraded
by altering an algorithm label. Schema reversal must refuse loss of new evidence.
CMS increases storage and parser complexity: the initial OpenSSL prototype was
9,794 bytes; the pyHanko profile with signing-certificate attributes is 9,923
bytes in the retained probe, versus a 64-byte raw legacy signature (not a
like-for-like envelope comparison). Persist once across retries; do not demand deterministic
ML-DSA signature bytes.

**Verified locally:** the rebuilt ARM64 backend passes the profile, malformed
input, signer/algorithm/trust substitution, serialized-key encrypted recovery and
historical Ed25519 compatibility tests. OpenSSL 3.6.0 independently verifies its
CMS output. The selected production dependency licenses pass repository policy;
new/updated packages have no reported advisories in the recorded audit.

**Verified in CI:** the backend job runs the CMS and existing recovery/secret
suites; the production-containers job explicitly builds AMD64 and probes the exact
production image with no network, read-only root, no capabilities and checked
source/variant/architecture. Its failure blocks existing release dependencies.

Hosted run [49213292690](https://github.com/hkrewson/TekDocs/actions/runs/49213292690)
passes all 49 executed jobs and final validation, including AMD64 production,
image scans, supported upgrades and recovery. See the retained
[artifact evidence](../../planning/post-quantum-hosted-evidence.json).

**No-go for activation yet:** the later historical trust refactor, additive
schema, key inventory, mixed-record recovery
and application authorization/payload bindings. The authorized Django 5.2.20
maintenance update resolves all nine original package-audit findings.
No legacy verifier, schema, API, backup format or issuance path is changed by
this decision. See [adapter closeout](../../planning/post-quantum-cms-adapter.md).

## Historical reader boundary (slice 2)

The [slice 2 implementation](../../planning/post-quantum-slice-2.md) centralizes
legacy Ed25519 algorithm/format dispatch in `tekdocs.historical_signatures`.
Existing readers retain canonical payload construction, custody and access
checks. Twenty-one frozen public-only vectors cover the historical profiles;
unsupported metadata is rejected without a CMS fallback. Issuance, schema and
backup formats remain unchanged. Compliance v1 keeps embedded-key integrity
semantics; invoice v1 still lacks a persisted issuance manifest for full custody
verification. Public-key-only cryptography is separate from application trust
configuration, whose recoverable registry remains a later gate. Hosted acceptance
passed on `b19bdcc9` in [run 49996551415](https://github.com/hkrewson/TekDocs/actions/runs/49996551415), including exact AMD64
production, all four image scans, supported upgrades and backup recovery.
See the [retained evidence](../../planning/post-quantum-slice-2-hosted-evidence.json).
