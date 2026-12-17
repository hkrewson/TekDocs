# Post-quantum signing and recovery

Planning ID: **TD-PQ-001**. Priority: **next engineering priority**, selected by
the maintainer on December 13, 2026. Status: slices 1 and 2 complete with local and hosted
production/AMD64 acceptance; new issuance remains disabled. No release version is assigned. This priority supersedes
the prior interface-first scheduling statement; remaining interface acceptance
and maintenance evidence stay open. An active security defect may still preempt it.

## Outcome and boundary

Introduce post-quantum signing for new TekDocs retained evidence while preserving
the exact bytes, identities, signatures and verification behavior of existing
records, and recovery of both old and new backups. Start with compatibility and
key custody, then enable issuance only after mixed-history recovery is proven.

In scope: legacy and Git-backed document publications, repository publication
evidence and STATIC records, primary-file history, signed invoices/credit notes,
compliance bundles, their export/download/portal verifiers, signing-key lifecycle,
database invariants, and backup/restore. Each family must be inventoried even if
it delegates signing to another module. No family may silently remain Ed25519-only
while the milestone is reported complete.

Out of this first milestone: TLS/SSH/OIDC key exchange, external-provider
cryptography, GitHub/Sigstore release attestations, password/token schemes,
automatic rewriting of old evidence, and bulk re-encryption of stored secrets.
Track these in a crypto inventory with explicit dispositions. Completion means
post-quantum application signing with compatible recovery, not an assertion that
the entire deployment or its transports are quantum-safe.

## Verified source baseline

Source inspected: `e2631153`; published authority remains the pinned 1.1.0
candidate manifest. These are source observations, not new runtime evidence.

| Boundary | Current implementation | Required planning consequence |
| --- | --- | --- |
| Publication signatures | `backend/apps/core/publications.py` uses Ed25519 and versioned manifests | Preserve historical canonicalization and verification exactly |
| Other signed evidence | `repository_publication_evidence.py`, `repository_static_publications.py`, `document_git_publications.py`, `invoicing.py`, `compliance_bundles.py` | Inventory every producer and consumer, including external exports |
| Schema | `models.py` and migration SQL hardcode Ed25519; algorithm fields include a 20-character bound | Add version-aware constraints through new Django migrations; never edit historical migrations |
| Stored-secret primitive | `crypto.py` uses AES-256-GCM envelope encryption | No asymmetric key migration is required for this primitive; assess hash/KDF/MAC strengths separately |
| Recovery encryption | `backend/tekdocs/recovery_archive.py`: 32-byte recovery key, AES-GCM, authenticated labels, HMAC-SHA256 manifest | Retain the existing encrypted artifact reader and separate recovery-key custody |
| Recovery container | Backup/restore scripts use `tekdocs-recovery-v2` and a fixed secret inventory | Version the new inventory/requirements without making old backups require nonexistent PQ keys |
| Secret preflight | `recovery_preflight.py` restricts names, regular files, size and required keys | Validate actual serialized key sizes; preserve bounded archive validation |
| Recovery verification | `verify_recovery_publications` checks legacy and repository STATIC custody | Extend proof to every affected signed family, historical key and policy version |
| Library | `backend/requirements.lock` pins cryptography 50.0.0 | Prove ML-DSA support in the actual built images, not just host Python or online docs |

Relevant operational code also includes `scripts/lib/recovery-secret-capture.sh`,
`scripts/tekdocs-backup.sh`, `scripts/tekdocs-restore.sh`, production setup,
secret-file settings, Compose mounts and repository recovery. Inventory all
copies of allowlists, limits and required-key checks before implementation.

## Selected direction and remaining implementation gates

Slice 1's [inventory and evidence](post-quantum-slice-1.md) establish local
ML-DSA-65 capability and select [CMS dual signatures](../docs/adr/0129-post-quantum-signature-format.md).
The [maintained pyHanko adapter](post-quantum-cms-adapter.md) now passes in the
rebuilt ARM64 backend and its output verifies independently with host OpenSSL.
Exact production-image/AMD64 checks pass in hosted CI. The initial selection criteria
below remain the rationale; they are not a claim that new signing is implemented.

Use standardized **ML-DSA-65** through the maintained `cryptography` library as
the initial candidate. NIST specifies ML-DSA in [FIPS 204](https://csrc.nist.gov/pubs/fips/204/final).
The library documents [ML-DSA APIs and serialization](https://cryptography.io/en/stable/hazmat/primitives/asymmetric/mldsa/).
These references establish a candidate, not runtime support or FIPS validation.
Review the current standard errata and the exact pinned-library API in slice 1.

Prefer a transition policy requiring **both Ed25519 and ML-DSA verification** for
new evidence. Do not invent a composite primitive, concatenate signatures, or
silently accept either signature. Slice 1 must select a maintained, standardized
multi-signature envelope/profile and independent verification tooling, with a
reviewed binding of both signatures to the same payload and required signer set.
If no suitable supported profile fits, return that finding and choose a reviewed
standard ML-DSA-only new format; do not build a bespoke hybrid scheme. This
format decision blocks new-format implementation, not baseline inventory work.

The format ADR must specify algorithm identifiers, serialization, canonical
bytes, domain/context separation, signer/key identifiers, policy/version binding,
and bounded parsing. Review hash strength throughout the chain: signing a legacy
SHA-256 digest with ML-DSA does not increase the strength of the underlying digest.
Choose and justify the new format's digest strategy and security target; preserve
legacy digest semantics. Use a library-supported signing mode without inventing
prehash transformations. Historical public keys are verification material, not
proof of issuer identity by themselves: define the trusted issuer/key registry,
authenticated enrollment and rotation, and scope binding explicitly.

## Compatibility invariants

1. Never re-sign, normalize, reserialize, or overwrite historical signed rows,
   manifests, PDFs, attachments, key fingerprints or accepted Git commits.
2. Dispatch verification by an explicit allowlisted format/policy version.
   Historical Ed25519 stays valid under its historical contract; unknown formats,
   mismatched metadata, missing required signatures and unsupported algorithms
   fail closed. New evidence cannot masquerade as legacy to bypass PQ checks.
3. New issuance records the policy and trusted key identity atomically with the
   immutable evidence. Key/algorithm/tenant/workspace substitution must fail.
   No verification success flag substitutes for validating delivered file bytes.
4. Old history remains classically signed. Optional later PQ preservation
   attestations must be separate append-only records bound to exact old evidence;
   they attest to verification at the later time, not retroactive quantum-safe
   original authorship. They are not required or authorized by this milestone.
5. Verification of historical records requires retained public keys and trust
   history, never continued possession of their private signing keys. Rotation,
   retirement and compromise are separate states; compromise handling must not
   silently rewrite historical validity or discard incident evidence.
6. Old recovery sets remain restorable by the new reader. New recovery sets
   declare their minimum compatible reader before any destructive operation.
   No claim of restoring new-format state into the unmodified 1.1.0 runtime.

## Delivery slices and acceptance

Each completed slice is one descriptive commit with its own source review and
evidence. Do not activate new issuance as a side effect of a schema migration.

### 1. Crypto inventory, interoperability and format ADR — complete

- Inventory all persisted signature formats, hash bindings, producers, readers,
  database guards, API/export consumers and recovery secret paths. Include trust
  roots, key scope, backup authentication and transport dispositions.
- Use synthetic keys only to demonstrate ML-DSA generation, serialization,
  signing, independent verification, malformed-input rejection and startup
  capability detection in supported backend images/architectures.
- Measure signature/public/private-key sizes, JSON/base64 expansion, verification
  latency, issuance latency and recovery throughput against existing budgets.
- Select the envelope/profile, required signature policy, digest strategy and
  key storage contract in an ADR; review dependency maintenance/license/security.

Acceptance: reviewed inventory and ADR, interoperable test vectors and measured
Docker results. Provider/profile suitability is a go/no-go gate. No production
keys, database writes or new-format issuance in this slice.

### 2. Historical verification boundary and compatibility fixtures

Implementation and evidence: [slice 2](post-quantum-slice-2.md). Local and hosted
acceptance are complete; the compatibility boundary and Wiki updates are published.

- Centralize algorithm/version dispatch while keeping exact legacy verifiers.
  Avoid unrelated publication/storage refactoring.
- Capture synthetic fixtures for every supported historical format from the
  pre-change implementation. Assert exact bytes and independently known results,
  not a new signer and new verifier agreeing with each other.
- Inventory OpenAPI fields and downstream expectations before schema expansion.

Acceptance: all historical positive and tamper cases pass; permissions, RLS,
client delivery, release/withdrawal and delivered-byte custody remain enforced.
No changes to issuance format or historical evidence.

### 3. Additive schema and recoverable key custody

- Add format-aware schema through Django migrations, preserving append-only
  triggers and exact legacy constraints. New key/evidence models need reviewed
  tenant/workspace ownership, RLS inventory and policy coverage.
- Add file-backed PQ private-key provisioning, trusted public-key history,
  active/retired key selection and authenticated rotation. Define whether keys
  are installation- or tenant-scoped based on the existing boundary; do not
  accidentally widen key reuse. Never generate replacement keys at restore startup.
- Update setup, settings, Compose mounts and recovery capture/preflight together.
  Use supported key serialization and explicit per-format bounds; do not globally
  relax archive size/name checks. Missing keys required by the active issuance
  policy must block signing and a supposedly complete backup, without disabling
  historical read-only verification.
- New recovery metadata must bind format, key inventory and required reader
  capabilities through the existing authenticated manifest. Retain v2 reading
  and existing AES-GCM artifact compatibility; introduce a new recovery manifest
  version when key inventory semantics change. Reject unknown formats early.
- Restore preflight authenticates all components, validates archive members,
  key formats and public/private correspondence before destructive restore.
  After restore, reconcile DB policy/key references and all signed families
  before opening writes or external connectivity. Wrong or partial inventories
  must not be repaired by silently selecting a different signing key.

Acceptance: fresh install and supported upgrade succeed; old backups restore
without PQ keys; new key sets round-trip with permissions and custody intact;
missing, duplicate, oversized, wrong-key and malicious archive cases fail closed.
Issuance stays on the prior policy until the next slice passes.

### 4. New-format issuance, exports and mixed-history recovery

- Wire the approved format into every in-scope producer, verifier, API and
  export, including invoices/credit notes and compliance evidence. Preserve
  existing authorization and transaction/idempotency behavior; randomized
  signing must not replace retained bytes on retry.
- Install compatible readers everywhere before enabling writers. Activation is
  explicit, audited and version-bound; all web/worker/scheduler services must
  support the same policy. A missing PQ provider/key is an error, not fallback.
- Update OpenAPI, supported export verification instructions and UI verification
  descriptions without claiming old signatures are post-quantum.
- Rehearse legacy-only, mixed-era and rotated-key recovery. Include PostgreSQL,
  accepted Git commits, retained files/PDFs, secret envelopes, issued invoices,
  compliance bundles, signing policy, public-key history and required private keys.

Acceptance: exact historical bytes remain unchanged across upgrade and recovery;
new evidence verifies independently; all affected families recover and verify;
new signing works after recovery with the expected key identity; stripped or
substituted signatures and cross-tenant/key replay fail closed. Capture measured
costs for representative large publication and backup sets without widening
timeouts to conceal regressions.

### 5. Release readiness and operator documentation

- Review source/security, migration and recovery evidence against the exact
  candidate. Align architecture, API, roadmap, release notes and Wiki procedures.
- Document activation, key generation/rotation, recovery-key separation,
  minimum-reader checks, signing-disabled recovery and incident handling.
- Run complete hosted release assurance and supported upgrades/recovery. Publish
  only after separate release authorization; production deployment is separate.

Acceptance: all gates below pass, risks have explicit disposition, and the
release describes this bounded signing capability accurately.

## Rollback and recovery contract

Before first new-format issuance, roll back only after proving the additive
schema/key state is compatible and no new evidence depends on it. After issuance,
retain compatible readers and schema. Disable new signing if needed; do not
downgrade to legacy issuance automatically or remove required signatures.
Prefer a forward fix. Migration reversal must refuse when it would discard new
evidence, trust history or keys referenced by retained state.

A pre-activation backup is a disaster-recovery point, not a lossless downgrade:
restoring it loses later writes. Any such restore needs explicit destructive-action
authorization and an agreed data-loss boundary. Keep retired verification keys
and authenticated policy history for retained records. Private-key destruction
needs a separate retention/recovery decision; do not imply that live deletion
erases older encrypted backups.

## Verification matrix and gates

| Area | Positive proof | Required negative proof |
| --- | --- | --- |
| History | Every old format, PDF and file remains byte-identical and verifiable | Changed payload, fingerprint, public key, file or signature rejected |
| New signing | Independent vectors, every family, retry/rotation and export verification | Removed required signer, altered policy/version, unknown algorithm, wrong context/key rejected |
| Boundaries | Existing staff/portal decisions and scoped key access preserved | Cross-tenant/workspace/client access and signer substitution denied |
| Schema | Fresh install, supported upgrade and mixed data preserve immutable guards | Direct mutation/deletion and lossy reversal refused |
| Recovery | Old v2, new mixed-era and rotated-key backups restore offline | Wrong recovery key, bad MAC/tag, missing component/key, tampered Git/media, unsupported reader fail safely |
| Operations | Backup after activation and rotation; restored issuance and historical verification | Partial capture, interrupted restore and missing provider never report success or silently fall back |

Run focused publication, invoice, compliance, repository-recovery, recovery-archive,
secret-file, RLS/permission and API-contract suites in the retained `tekdocs`
Compose project, followed by the strongest relevant `make` gates and full release
assurance. Inspect targets first: current `test-recovery-archive` and
`test-repository-recovery` use `docker compose run`; adapt their pytest commands
to `docker compose exec` in existing containers with an isolated test database
inside the existing DB service and the appropriate test role. Do not run them
unchanged locally.

The full `make release-gate` includes supported-upgrade, independent recovery and
other separate-stack rehearsals. Those portions belong in hosted CI under the
repository's retained-environment policy. Require the exact candidate's Build,
CodeQL, extended browser/security, production-image and supported recovery/upgrade
jobs; identify the precise unrun gate in any partial closeout. Do not provision
extra local stacks or destroy retained development records to obtain evidence.

## Current disposition

**Verified:** source inventory above, unchanged working application, and this
planning priority. Existing Wiki edits in unrelated pages are outside this slice.

**Verified locally in slice 1:** ML-DSA-65 works in the retained ARM64 Docker
services, separate-tool public vectors interoperate, and 49 existing archive/
preflight tests pass. See the [evidence record](post-quantum-slice-1.md).

**Selected and locally validated:** pyHanko CMS with Ed25519 and ML-DSA-65 signers,
both required. The [adapter closeout](post-quantum-cms-adapter.md) records 85 tests,
provider-upgrade compatibility and [hosted acceptance](post-quantum-hosted-evidence.json).
Run 49213292690 passes all 49 executed jobs, including exact production AMD64,
all four image scans, supported upgrades and backup/recovery. Full application
issuance and recovery throughput budgets remain later-slice work.

**Blocked for activation:** historical verification refactoring, schema migration,
key-custody implementation and mixed-history recovery remain open. The adapter has no application issuance call sites.

The original planning change performed no runtime tests or key generation.
Slice 1 subsequently ran synthetic-key probes and existing recovery tests; no
deployment keys, production inspection, deployment or release publication were used.
