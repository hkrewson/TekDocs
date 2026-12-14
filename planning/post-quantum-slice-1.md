# TD-PQ-001 slice 1: inventory and format feasibility

Date: December 13, 2026. **Historical initial checkpoint.** Current status is in
the [maintained-adapter closeout](post-quantum-cms-adapter.md): the adapter is now
locally validated and production/AMD64 CI checks are prepared, with hosted results
pending. The observations below describe the initial primitive/format investigation,
which changed no application issuance, schema, deployment keys, dependencies or
backup formats. The later adapter slice updates dependency pins explicitly.

Deliverables: [crypto inventory](post-quantum-crypto-inventory.md),
[ADR 0129](../docs/adr/0129-post-quantum-signature-format.md), and
[machine-readable evidence](post-quantum-slice-1-evidence.json).

## Verified Docker support

The probe reused the existing `tekdocs` project and generated only ephemeral
synthetic keys. It did not import Django settings, connect to PostgreSQL, read
deployment keys or start another container. Public-only interoperability vectors,
probe source hashes and actual service image IDs are retained in the evidence.
The three images differ; no claim is made that they are the current release
images or exact checkout builds.

- Backend: ARM64/aarch64, Python 3.13.15, cryptography 50.0.0, wheel OpenSSL 4.0.1.
- ML-DSA-65 generation, signing, verification and seed/PKCS#8 PEM/DER round trips
  passed. Invalid payload, truncated signature, wrong public key, wrong context,
  short public key, short seed and truncated private DER were rejected.
- A Docker-generated signature verified with host OpenSSL 3.6.0. A separately
  generated host signature verified in backend, worker and scheduler, with
  tampered payload rejected in each. All reported cryptography 50.0.0/OpenSSL
  4.0.1 on aarch64. This is independent-tool/version interoperability, **not**
  independent cryptographic implementation diversity: both use OpenSSL.
- Capability failure exits nonzero in the probe. Product startup enforcement is
  not implemented; production must reject missing required provider/key support.

Measured sizes: signature 3,309 bytes (4,412 base64), public key 1,952 raw / 1,974
SPKI DER bytes, seed 32 bytes, private PKCS#8 54 DER / 128 PEM bytes. Seed-form
PKCS#8 fits the existing secret-file bound; this says nothing about arbitrary
expanded-key encodings or future keyring files. Public keys and CMS certificates
must not be treated as private-secret files just because they exceed that bound.

Thirty-sample medians in this local run: keygen 0.106 ms, short-message signing
0.429 ms, verification 0.105 ms. A 1,179,648-byte synthetic payload signed in
1.498 ms and verified in 1.229 ms. Existing AES-GCM recovery code round-tripped
those bytes exactly (1.213 ms encryption, 2.035 ms decryption). These are isolated
microbenchmarks, not full publication issuance, database backup throughput,
concurrency budgets or production performance acceptance. Existing performance
limits remain unchanged; representative end-to-end measurements remain required.

## Signature format selection

Select CMS detached DER SignedData with Ed25519 and ML-DSA-65 signers, SHA-512
signed attributes and a mandatory two-signer policy. ADR 0129 defines the exact
payload/trust/recovery contract and remaining parser/adapter gates.

Host OpenSSL created a 9,794-byte synthetic dual-signer CMS object; verification
with an explicitly supplied synthetic trust bundle passed and changed content
failed. No system CA or production trust was used. An initial Ed25519 CMS probe
without an explicit digest failed (`no default digest`); the RFC 8419 profile
with signed attributes and explicit SHA-512 passed. We did not work around this
by disabling attributes or accepting one signature.

The installed Python PKCS7 API does not accept either signer type, PyJWT has no
ML-DSA entry, and the backend has no OpenSSL CLI. Therefore **CMS is selected but
the runtime adapter gate is not passed**. Do not copy the host command into
production or implement custom CMS/ASN.1. A maintained, pinned implementation
must prove required signer-set checking, algorithm protection, bounds and trust
handling in Docker before activation. The synthetic host test does not prove
signer-stripping resistance of an application verifier that does not yet exist.

## Compatibility and dependency checks

The existing `make test-recovery-archive` recipe provisions a new one-shot
container, so its exact two pytest modules were run with `docker compose exec`
in the retained backend instead. All **49 tests passed**, including archive
authentication, malformed archives and preflight behavior. These tests do not
use a database and do not perform a full destructive restore. Existing signatures
were preserved by leaving all application/migration code untouched; complete
historical signature fixtures remain slice 2, not an inferred test result here.

Targeted `pip-audit` of cryptography 50.0.0 reported **no known vulnerabilities**
at check time. This is package-advisory evidence only, not a clean image/OpenSSL
scan or permission to stay indefinitely on an older release. Installed metadata
reports Apache-2.0 OR BSD-3-Clause. Upstream security support is latest-release
only; select/review the supported pin again before production activation. No new
runtime dependency was added.

Reviewed the official FIPS 204 potential-updates workbook dated July 31, 2026,
SHA-256 `5bc93ce63bc647e6d1d456cb2d3a171426c15aca4a7a0e0edd40d08b7a34c793`.
It includes notation/algorithm-explanation corrections and revised signing-loop
guidance. Use maintained implementations and versioned test vectors; do not
translate standard pseudocode locally. Provider compliance with every erratum
is not established by interoperability, and no FIPS certification is claimed.
[Official standard and errata](https://csrc.nist.gov/pubs/fips/204/final).

## Reproduction

From the repository root, with the existing services running and ML-DSA-capable
host OpenSSL available:

```sh
python3 scripts/probe_post_quantum.py --output /tmp/tekdocs-pq-evidence.json
docker compose exec -T -e TEKDOCS_VALIDATE_RUNTIME_DATABASE=false -e DJANGO_SETTINGS_MODULE=tekdocs.settings.test backend pytest apps/core/tests/test_recovery_archive.py apps/core/tests/test_recovery_preflight.py -q
make wiki-check WIKI_CHECKOUT=/Users/hamlin/Development/GitHub/hkrewson/TekDocs.wiki
```

Both probe scripts passed Ruff formatting and E4/E7/E9/F/I checks using the
existing backend toolchain. `make wiki-check` passed all 37 required / 55 total
Wiki pages and local links. No new tests mirror the implementation: the probes
exercise real cryptographic operations and separate-tool interchange.

## Open acceptance and next action

**Verified:** source inventory, local ARM64 primitive capability, public-vector
interchange, host dual-signature format feasibility, unchanged archive/preflight
tests and documentation checks.

**Inferred/design:** CMS is a suitable standardized envelope. The selected
two-signer/trust policy still needs a product adapter and adversarial validation.

**Blocked for full slice closeout:** no supported production-image/AMD64 probe,
maintained runtime CMS adapter proof, full issuance budget or full recovery
measurement has been collected. Existing services are development images.
The aggregate `make check`/`make release-gate` include new-container and
separate-stack work prohibited locally; they were not run unchanged. Hosted
Build production-image validation must execute the capability/profile probe on
the exact candidate, and supported-upgrade/recovery plus full release validation
must confirm subsequent implementation. Those probe assertions are not yet wired
into hosted CI, so a green existing Build alone will not close this PQ gate.

Next: preserve historical fixtures and decouple verification trust from private
key loading (slice 2), while completing the maintained CMS adapter evaluation
before new-format/schema activation. Do not commit this as a completed slice or
mark post-quantum support released. No push, publication or deployment occurred.
