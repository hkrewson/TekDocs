# TD-PQ-001 crypto inventory

Reviewed December 13, 2026 against `e2631153418d2f8fa2d0045ef57bb2f607d95242`.
This is a source inventory, not a production inspection. Paths below are relative
to `backend/apps/core/` unless qualified. No deployment secret values were read.
The dependency observations below describe the initial baseline. The subsequent
[adapter closeout](post-quantum-cms-adapter.md) selects pyHanko 0.38.2, updates
cryptography to 51.0.1 and records current validation; historical application
signing and recovery paths inventoried here remain unchanged.

## Persisted signatures and consumers

All five persisted signature families below use the installation-level
`TEKDOCS_PUBLICATION_SIGNING_KEY`: URL-safe base64 of a 32-byte Ed25519 private
seed. Public keys are raw Ed25519 bytes, encoded as base64; fingerprints are
SHA-256 hex. Signatures are Ed25519 over a SHA-256 digest, not over raw document
bytes. Tenant/workspace policy and RLS protect records independently of that key.

| Family / producer | Signed bytes and versions | Readers / custody | Migration obligation |
| --- | --- | --- | --- |
| `DocumentPublication`: `publications.py`, `document_git_publications.py` | `snapshot_payload`: fixed `TEKDOCS-STATIC-SNAPSHOT` v1 domain, length-delimited manifest/Markdown/HTML; sorted compact UTF-8 JSON. Current legacy manifest v4; Git v5 through v13 cover files, shared blocks, templates, addressed/content keys, diagrams, occurrences and cross-workspace library custody | `verify_publication`, `verify_retained_publication_custody`, `document_git_publications` manifest verifiers; document/inventory views, exports, portal/release controls and recovery command | Keep every historical payload/format branch; new CMS must not reinterpret any old signature or PDF |
| `RepositoryPublicationEvidence`: `repository_publication_evidence.py` | `evidence_payload`, fixed v1 domain and length-delimited manifest/Markdown; evidence v1/v2 includes retained source, render/PDF and primary-file custody; v3/v4 add native-key and template evidence | `verify_repository_publication_evidence`, repository review/export views; package and STATIC verification transitively check it | Preserve full primary-history, manifest and delivered-byte checks, not just signature validity |
| `RepositoryStaticPublication`: `repository_static_publications.py` | SHA-256 of format-specific domain plus canonical manifest, v1/v2 | `verify_repository_static_publication`; release/delivery/portal views; `verify_recovery_publications` | Preserve package/evidence references and historical trust checks |
| `Invoice`: `invoicing.py::issue_invoice` (including credit notes) | SHA-256 of sorted compact JSON containing issuance, issuer/customer/lines and PDF checksum | `invoice_views.py` exposes digest/algorithm/fingerprint; `invoice_pdf_bytes` checks size/checksum; tests independently check signatures | No shared production invoice signature-verification entry point was found in this pass. Add explicit verification/recovery coverage before claiming all signed families recover; do not treat PDF checksum as signature verification |
| `ComplianceEvidenceBundle`: `compliance_bundles.py::create_bundle` | `tekdocs-compliance-evidence/v1`, sorted compact UTF-8 JSON hashed with SHA-256 | `verify_bundle`, `compliance_bundle_views.py` | Current verifier checks embedded public key/signature/digest/fingerprint but does not consult publication trusted-key configuration. Preserve historical interpretation and specify trusted-issuer policy for new evidence |

Slice 2 freezes all document v1–v13, repository evidence v1–v4, STATIC v1–v2,
invoice v1 and compliance v1 signature profiles; see the
[compatibility matrix and custody limits](post-quantum-slice-2.md).

`repository_publication_packages.py` v1/v2, rendered/PDF snapshots, editable
exports and `document_exports.py` portable bundles also use SHA-256 bindings.
These are dependency/content integrity records, not additional independent
signature schemes. New evidence needs SHA-512 bindings for the actual retained
bytes and source descriptors; signing an old SHA-256 checksum with ML-DSA alone
does not raise its collision strength. Preserve existing checksums and Git IDs.
Git SHA-1 blob identity in `content_publication_sources.py` is explicitly a Git
identity, not the PQ evidence authentication root.

## Schema and trust blockers

- `models.py`: signature/public-key text fields, algorithm names limited to 20
  characters, 64-character SHA-256 fingerprints/digests, immutable issuance and
  publication validation. New envelope/digest fields must be additive and bounded.
- Relevant migrations: 0028, 0029, 0031, 0088, 0089, 0124, 0129, 0168, 0174,
  0188. These define signed rows, append-only guards, fixed Ed25519 expectations
  and primary evidence invariants. Add new migrations; do not modify these files.
- `publications.py::publication_trusted_key_fingerprints` derives the current
  fingerprint by loading the active private signing key and adds configured
  retired fingerprints. Consequently current application verification is not
  operationally independent of an active private key, although cryptographic
  verification only needs public material. Slice 2/3 must separate those concerns.
- Retired trust lives in `TEKDOCS_PUBLICATION_RETIRED_KEY_FINGERPRINTS` in settings,
  rather than an authenticated append-only DB key history. The inspected backup
  secret allowlist does not capture that setting. Treat its recovery as an open
  requirement; do not claim rotation recovery is already proven.
- APIs include `document_views.py`, `inventory_views.py`,
  `repository_publication_views.py`, `repository_portal_views.py`,
  `invoice_views.py`, `compliance_bundle_views.py` and their serializers/exports.
  Preserve legacy fields and publish new versioned verification metadata through
  the generated OpenAPI contract in the implementation slices.

## Encryption, authentication and surrounding dependencies

| Boundary | Observed mechanism / source | Disposition |
| --- | --- | --- |
| Secret-provider encryption | `crypto.py`: AES-256-GCM data keys and wrapping key, random nonces, associated-data binding, `AES-256-GCM+ENVELOPE-v1` | Preserve envelopes and master-key custody; no ML-KEM substitution in this slice |
| Recovery artifacts | `backend/tekdocs/recovery_archive.py`: 32-byte independent recovery key, AES-GCM, `TEKDOCS1` framing and artifact-label AAD; HMAC-SHA256 authenticated manifest | Preserve readers and authentication; new signing-key inventory belongs in a versioned manifest, not a replacement cipher |
| Recovery secret capture | `scripts/tekdocs-backup.sh`, `scripts/lib/recovery-secret-capture.sh`, `backend/tekdocs/recovery_preflight.py`, `settings/secret_files.py` | Required five secrets: Django, DB owner/runtime, master key, publication signing key; optional bootstrap/email/OIDC secrets. Regular files only, bounded size, no duplicates/links. PQ/trust files are not captured yet |
| Restore | `scripts/tekdocs-restore.sh`, repository recovery and managed-file/publication verification commands | Reads recovery-v2; authenticates components before destructive work; existing command explicitly verifies legacy and repository STATIC records. Extend to all signed families and trust history |
| Provisioning | `scripts/setup-production.sh`, `scripts/bootstrap-env.sh`, settings validation/base/production and Compose mounts | Existing Ed25519 seed encoding and mutually exclusive direct/file secret sources. Keep old key names/decoders; add PQ key independently |
| Tokens/session/preview integrity | account token SHA-256 storage; Django signing for timed review/preview payloads and session/auth framework | Separate authentication boundary; inventory for later assessment, no format migration here |
| Webhooks | `webhooks.py`: HMAC-SHA256 and constant-time comparison | Symmetric external contract; unchanged |
| Password/MFA/OIDC/WebAuthn | Django/allauth/fido2/PyJWT framework-managed paths | External/authentication scope; no claim of PQ migration. Never infer production password settings from the test MD5 hasher |
| TLS, SSH, external integrations | Reverse proxy/OpenSSL/remote providers and host configuration | Deferred; production hosts not inspected |
| Release signing | GitHub attestation/Sigstore workflows, image receipts | External supply-chain boundary; unchanged |

## Dependency review and format feasibility

The installed cryptography 50.0.0 reports `Apache-2.0 OR BSD-3-Clause`; its wheel
uses OpenSSL 4.0.1. Host interoperability uses OpenSSL 3.6.0. No dependency was
installed or lockfile changed. The upstream [security policy](https://cryptography.io/en/stable/security/)
supports the latest release; the [current changelog](https://cryptography.io/en/stable/changelog/)
lists 51.0.1. Thus successful 50.0.0 capability tests do not settle the release's
supported-version decision. Re-review/update the pin and image SBOM before PQ
activation; host OpenSSL is a research tool, not a deployable dependency choice.

The installed PyJWT 2.15.1 algorithm registry has no ML-DSA. The cryptography
PKCS7 builder accepts RSA/EC signers only. The backend has no `openssl` CLI.
The documented [joserfc algorithm list](https://jose.authlib.org/en/guide/algorithms/)
does not establish ML-DSA support, although [RFC 9964](https://www.rfc-editor.org/rfc/rfc9964.html)
standardizes JOSE/COSE ML-DSA. No custom JOSE algorithm plugin or hand-written
ASN.1 implementation is justified by primitive availability.

The [format ADR](../docs/adr/0129-post-quantum-signature-format.md) selects standard
CMS with two signers, backed by a host prototype. A maintained CMS runtime adapter,
bounded parsing, signer-set enforcement and production-image evidence remain
required before format activation.
