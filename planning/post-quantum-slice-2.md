# TD-PQ-001 slice 2: historical verification

December 14, 2026. Locally implemented and validated; hosted
acceptance and Wiki publication pending. No release or production deployment.

## Implementation boundary

`tekdocs/historical_signatures.py` centralizes the allowlisted historical
algorithm/format profiles and Ed25519 digest verification. The four existing
production verifier entry points delegate their cryptographic checks to it.
Payload construction, issuance, stored rows, artifact readers, authorization,
release/withdrawal, RLS and recovery acceptance remain in their existing modules.
No schema migration, dependency, API field or backup-format change is required.

Every legacy profile signs a 32-byte SHA-256 digest. There is no CMS fallback:
unknown formats, algorithms and inconsistent metadata fail closed. In particular,
document and compliance readers now explicitly reject unsupported format labels;
compliance also rejects unsupported algorithm labels. These are deliberate
invalid-metadata rejections, not changes to supported historical signed bytes.

The pure verifier accepts public material and explicit trusted fingerprints.
Existing publication callers still obtain active/retired fingerprints through
their existing settings helper, which derives the active public key from the
configured private seed. Private-key-free application trust configuration is
**not** claimed here; recoverable trust enrollment belongs to slice 3.
Compliance v1 preserves its embedded-key integrity policy, including its legacy
base64 interpretation. It does not become an assertion of trusted issuer identity.

## Frozen compatibility matrix

`backend/apps/core/tests/fixtures/historical_signatures.json` contains 21
public-only vectors captured using the unchanged production payload functions
at `602c19ae762d352201d20e0e2605c3d4d294b0c6`. The fixture records source module
hashes, canonical payload bytes, digests, signatures and public verification
material. A generated signing key existed only in the capture process and was
discarded. Tests never regenerate or re-sign the vectors.

| Family | Frozen versions | Payload and trust contract |
| --- | --- | --- |
| Document publication | v1–v13 | Existing framed manifest/Markdown/HTML; installation active/retired trust |
| Repository evidence | v1–v4 | Existing framed manifest/Markdown, including native-key and template profiles; installation trust |
| Repository STATIC | v1–v2 | Existing version-specific domain plus canonical manifest; installation trust |
| Invoice/credit note | v1 | Canonical issuance manifest; signature over its SHA-256 digest |
| Compliance bundle | v1 | Canonical manifest; embedded-key integrity |

Each vector uses synthetic Unicode, nested JSON ordering and retained CRLF/LF
bytes. Host OpenSSL 3.6.0 independently verified all 21 signatures over their
stored digest bytes before the refactor. The tests compare newly calculated
payload bytes with those frozen bytes and exercise tampered digests, signatures,
keys, fingerprints, unknown/mismatched labels, malformed encodings and missing
trust. Current/retired application trust and original response keys are checked.

These are **signature-boundary fixtures**, not complete historical ORM/custody
manifests. Existing database-backed publication, repository, invoice, portal and
recovery tests remain necessary to prove full retained-record and delivered-byte
custody. Cryptographic success alone must never authorize delivery or recovery.

## API and downstream inventory

| Consumer | Retained contract |
| --- | --- |
| `PublicationVerificationSerializer` | `valid`, `digest_valid`, `signature_valid`, `key_fingerprint_valid`, `trusted_key`; no new response fields |
| Document publication detail/export | Existing signature, algorithm, public key, fingerprint, digest and manifest fields; existing custody readers |
| Repository evidence review/package/STATIC/delivery | Existing diagnostic result dictionaries and boolean validity; package scope, provenance and retained artifacts still checked |
| Invoice API | Existing digest/algorithm/fingerprint projection and PDF size/checksum reader; no new signature-verification endpoint |
| Compliance bundle API | Existing boolean verification, manifest, signature and public material; embedded-key integrity semantics |
| Frontend handwritten types | Documentation and compliance clients still narrow `signature_algorithm` to literal `Ed25519`; inventory/documentation verification types consume the existing booleans. Generated OpenAPI types use strings and include `trusted_key`. Widen these explicitly before new issuance; no client type change in slice 2 |
| Recovery acceptance command | Existing per-workspace legacy/STATIC verification, with repository evidence checked transitively; unchanged output and scope |

Invoices retain their signed digest but do not persist the exact issuance
manifest. Slice 2 freezes the v1 cryptographic contract; it does **not** invent a
full invoice-custody verifier or extend recovery acceptance using only that digest.
Recoverable invoice/compliance custody and authenticated issuer history remain
explicit obligations before claiming the entire post-quantum milestone complete.

## Recovery and validation

The existing `TEKDOCS1` encrypted archive reader round-trips the exact fixture
file, and all restored signatures verify. Existing archive/preflight negative
tests still cover tamper rejection and destination preservation. No recovery-key
requirements, secret inventory, legacy readers or stored evidence are rewritten.

**Verified locally** in the rebuilt ARM64 development image:

- `make test-historical-signatures`: 585 passing tests (500 frozen-profile and
  negative cases plus the existing 85 CMS/recovery/encryption/secret-file tests).
- Database custody/security regression: 466 passed in the existing backend and
  PostgreSQL service, covering documents, Git publications, publication migration,
  read failures, portal access, invoices/delivery, compliance, repository and
  managed-file recovery, repository composition/authoring, templates and RLS.
- Remaining publication-migration, API and permission gate: 2,076 passed, one
  skip: the malformed UUID-path contract test has an empty parameter set.
  Together with the first database run, this covers every module in
  `make test-document-migration-inventory`, adapted to the existing backend
  instead of its prohibited local `docker compose run` recipe, plus
  `test_api_contracts.py` and `test_permission_idor_matrix.py`.
- Backend Ruff and mypy: clean, 312 source files checked.
- Django migration drift: no changes. OpenAPI regeneration: byte-identical;
  the four existing operation-ID collision warnings remain unchanged.
- Repository policy suite: 199 tests, three existing skips. After the explicit
  shard-list formatting adjustment, all 13 shard-plan tests pass again.
- Bandit, Git-visible source-secret scan and Wiki link/page validation pass.
  The existing reviewed prose false-positive ignore moved with its source line;
  no new fixture secret exception was introduced.

The first combined database run was invalidated by Docker disk exhaustion
(`ENOSPC` in PostgreSQL and renderer logs). Unused build cache was reclaimed,
PostgreSQL recovered, and the existing renderer was restarted. A subsequent
focused run reproduced missing runtime-role credentials in the adapted local
command (57 passed before the template-rollout failure). The command now passes
both owner and runtime-role credentials privately; no application code or test
assertion was changed to mask either environment failure. A further run reached
118 passing tests before reproducing inode exhaustion
(Docker had only about 65,000 free inodes before test database creation). Local
regressions use a temporary pytest teardown hook issuing PostgreSQL `CHECKPOINT`
every ten tests, and completed temporary directories from this task's failed runs
were removed. This changes neither schema, assertions nor persistent server
configuration. The remaining gate uses pytest's failed-only temporary-directory
retention. The corrected fresh-database run passed all 466 tests in 24 minutes
27 seconds. The remaining gate passed in 19 minutes 39 seconds.

The new module is assigned explicitly to `core-b`; existing shard membership is
preserved. The bounded backend CI gate runs the frozen compatibility suite along
with CMS, archive, preflight, encryption and secret-file tests.

**Inferred, not a completed restore claim:** unchanged writers, schema and
recovery formats plus the frozen vectors support backward compatibility. Full
old-backup restore acceptance on this exact source still requires the hosted
rehearsals; invoice/compliance custody limitations above remain explicit.

**Blocked locally / pending hosted acceptance:** full supported-upgrade/recovery
rehearsals and production AMD64 checks require hosted CI: their scripts provision isolated stacks, which repository instructions
prohibit locally without a specific exception. Slice 1's hosted results are not
evidence for this new source. The prepared Wiki changes remain local; new-source
publication and hosted acceptance are pending.

## Hosted production scan blocker

The first hosted run on `4d4a1422` passed the AMD64 CMS probe and supported
backup/recovery job but failed the Mailpit production-image scan. The same eight
HIGH findings were reproduced with Trivy 0.73.0 against the binary copied from
the retained local Docker service before changing the Dockerfile. They affect
Go 1.27.3 and `golang.org/x/net` 0.62.0.

The bounded fix updates the pinned builder to Go 1.27.5 on Alpine 3.24 and
`x/net` to 0.64.0, with its required crypto/sys/text module updates. Exact-version
`go get` maintains the module graph and sums before `go mod verify`; binary
version assertions remain enforced. Mailpit source, final runtime and persistence
layout are unchanged. The rebuilt ARM64 production image passes the HIGH/CRITICAL
scan with zero findings, readiness passes, and all 26 retained messages survive
the in-place service update. See the [reproduction and local evidence](post-quantum-slice-2-mailpit-evidence.json).
Hosted production, upgrade and recovery checks on the corrected source are still
required before slice 2 closes. No scan exception or production deployment is included.
