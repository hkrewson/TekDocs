# TD-PQ-001 slice 1: completed CMS adapter and hosted acceptance

Date: December 13, 2026. **Slice 1 complete: implementation, local validation and
exact-source hosted production/AMD64 acceptance passed.** This closes the adapter-selection blocker
from the [initial slice 1 investigation](post-quantum-slice-1.md), not the later
application signing/key migration work. No PQ issuance is enabled.

## Selected dependency and bounded implementation

Select pyHanko 0.38.2's public CMS signer/integrity APIs, pyhanko-certvalidator
0.33.1 and their asn1crypto parser. Update cryptography from 50.0.0 to the currently
supported 51.0.1; the rebuilt wheel uses OpenSSL 4.1.1. The subsequent authorized Django maintenance update selects 5.2.20; other existing
dependency versions remain unchanged. Both runtime/development locks carry package hashes.
The lock generator was adapted to `docker compose exec` in the existing backend
using temporary tool/work directories; its new-container script was not run.

Upstream [release history](https://docs.pyhanko.eu/en/latest/changelog.html)
documents ML-DSA signing and validation support, and
[package metadata](https://pypi.org/project/pyHanko/) identifies the maintained
MIT-licensed project. pyHanko owns standard CMS creation and verification;
asn1crypto owns encoding/parsing. Do not substitute the older cryptography PKCS7
builder, which does not support this signer set. The transitive ASN.1/oscrypto
packages are older dependencies of the maintained stack; no local ASN.1 fork or
custom cryptographic primitive was added.

`backend/tekdocs/pq_cms.py` is an offline adapter with explicit certificate pins,
not a replacement for application authorization or the future trusted-key registry.
It requires exactly Ed25519 and ML-DSA-65, detached content, SHA-512, the four
allowlisted signed attributes, no unsigned attributes/CRLs, bounded inputs and
canonical DER. pyHanko validates signature/digest/certificate/algorithm protection;
the wrapper adds exact signer identity/set and pin checks. Pins and expected
payload bytes must come from trusted caller state. No endpoint or background
task calls the adapter, and it reads no deployment settings or signing keys.
The future caller must still enforce record/version/scope/key-activation policy.

## Verified local evidence

The existing `tekdocs-backend-1` was rebuilt/recreated in place; no additional
Compose project, test service or data volume was created. The retained backend
is healthy. Its actual image ID, package versions, source hashes and independent
verification results are in [the evidence JSON](post-quantum-cms-adapter-evidence.json).
It is an ARM64 development image, not relabeled as production evidence.

- `make test-pq-cms`: **85 passed** in the existing backend, without a database.
  This includes 22 CMS/compatibility tests, 49 existing recovery/preflight tests,
  and existing AES envelope and secret-file policy tests.
- Tests cover valid dual signatures, offline operation, verification without
  private-key loading, stripping/duplicate/extra signers, missing/extra certs,
  unknown or substituted algorithms, malformed/trailing/oversized DER,
  noncanonical BER, unexpected parameters/content/attributes, wrong signer ID,
  altered/missing algorithm protection and foreign trust pins.
- A deliberately re-signed Ed25519 SignerInfo lacking algorithm protection still
  fails policy, showing rejection is not merely incidental signature damage.
- Wrong private-key pairing and unavailable ML-DSA provider fail closed.
  Synthetic Ed25519 and ML-DSA private DER bytes round-trip through the unchanged
  encrypted archive reader/writer before signing and verification succeed again.
- A public-only synthetic legacy document signature generated with cryptography
  50.0.0 verifies through the existing `verify_publication` under 51.0.1; exact
  historical payload bytes match and modified Markdown is rejected. This is one
  explicit compatibility fixture, not completion of slice 2's full history matrix.
- `scripts/probe_cms_interop.py` independently verifies adapter-produced CMS with
  host OpenSSL 3.6.0 and rejects changed content. Only public material leaves
  Docker. Both tools use OpenSSL, so this is independent tool/version evidence,
  not independent algorithm implementation diversity.
- Probe measures 9,923-byte CMS, approximately 138 ms signing (including adapter
  self-verification) and 118 ms verification in this run. This is a single-call
  local profile measurement; it does not replace full issuance/recovery budgets.
- Full backend Ruff passes; mypy passes all 311 source files. Migration drift
  check reports no changes; generated OpenAPI matches the checked-in bytes.
  Schema generation reports four existing operation-ID collision warnings and
  zero errors. No migrations or API changes are part of this slice.
- Pinned actionlint 1.7.7 passes the changed workflow; 10 existing CI lane/gate
  tests pass. Supply-chain pin checks and the Wiki page/link check pass.
- Probe identity checks reject mismatched architecture, production/development
  variant and source revision before doing cryptographic work.

Reproduction:

```sh
make test-pq-cms
python3 scripts/probe_cms_interop.py --output /tmp/tekdocs-cms-evidence.json
```

One initial negative test failed because modifying an ASN.1 Choice's `.chosen`
object did not invalidate its cached parent encoding. A separate Docker probe
showed the in-memory serial changed while emitted DER retained the original.
The corrected fixture replaces the SignerIdentifier and asserts the changed
serial exists in decoded output before checking rejection. No verifier check or
assertion was relaxed. This was fixture construction, not a bypass in the adapter.

## CI preparation

`.github/workflows/build.yml` now runs the bounded test gate in backend static
validation. Its existing `production-containers` job builds the backend explicitly
for `linux/amd64`, checks the actual image architecture, then runs
`python -m tekdocs.pq_cms_probe` in that exact production image with:

- `--network none --read-only --cap-drop ALL --security-opt no-new-privileges`;
- no deployment secrets, database or added mounts;
- expected `x86_64`, production variant and exact `GITHUB_SHA` checks;
- positive signing/verification and ten negative profile cases.

The probe emits no private keys. JSON evidence and the exact image ID are uploaded
as `post-quantum-production-<source SHA>`. Failure is not ignored and blocks the
existing production-container dependency of publication and final validation.
Existing SBOM/license/image vulnerability gates remain required. These checks
run in integration/release lanes, not every light push; the database-free unit
gate runs in the ordinary code lane too.

**Hosted status: verified.** Full run
[49213292690](https://github.com/hkrewson/TekDocs/actions/runs/49213292690), attempt 1,
passed all **49 executed jobs** and final validation at source
`feed229bc08ed416398362ee3bb8edaa071acc52`. The two skipped jobs are failure
follow-up and release-only image publication. No version/tag/image publication
or production deployment was performed. This closeout is a later documentation
commit; its tested runtime source remains explicitly pinned to `feed229b`.

The [retained public evidence](post-quantum-hosted-evidence.json) includes the
GitHub artifact ID and independently verified archive SHA-256, backend image ID,
source hashes, production probe and job results. The image reports `x86_64`,
production variant, the exact source revision, cryptography 51.0.1 / OpenSSL 4.1.1
and pyHanko 0.38.2. Valid dual signing/verification and all ten negative probe
cases pass. CMS is 9,923 bytes; this run measured about 390 ms signing (including
self-verification) and 364 ms verification. These single-call measurements are
not a throughput guarantee.

The full gate also passes all PostgreSQL shards/coverage, authorization, the
browser matrix and live publication journey, CodeQL, dynamic security testing,
production licenses/SBOMs, all four unsuppressed HIGH/CRITICAL image scans,
supported upgrades, encrypted backup/restore and recurring invoice recovery.
`make test-pq-cms` remains the strongest bounded local gate; separate-stack
rehearsals ran in hosted CI under the repository's local-environment constraint.

## Dependency risk and source review

The [dependency audit record](post-quantum-cms-dependency-review.json) reports no
known advisories for all 14 new/updated packages. The repository production
license policy passes when applied to the locked runtime distributions installed
in the rebuilt image. Exact production SBOM/image scans remain hosted gates.

The original full audit reproduced nine advisories in Django 5.2.17 (exit 1).
The authorized maintenance update raises the minimum and both hash-locked pins
to Django 5.2.20; only Django changes in those lockfiles. The full locked runtime
package audit now reports zero known advisories (exit 0). No suppression was
added. Django remains on the supported 5.2 LTS series with its unchanged BSD
license. See the [upstream security fixes](https://docs.djangoproject.com/en/5.2/releases/5.2.20/).
The rebuilt retained backend reports Django 5.2.20; all 85 `make test-pq-cms`
cases and the standalone CMS probe (positive plus ten negative cases) pass again.
No application use of RasterField, GeoDjango, cache_page or UpdateCacheMiddleware
was found. Existing signatures, key storage, database schema and recovery formats
are unchanged. Package audit results do not replace the hosted image scan.

Source review checked: no application call sites or settings activation; exact
external trust pins; both required signatures; bounded/profile-aware parsing;
library-owned encoding/signature validation; no remote certificate fetching;
fixed public error text and private-key repr suppression; failure propagated to
CI; unchanged historical writers/verifiers, migrations, OpenAPI and recovery
formats. Unrelated local Wiki edits are preserved.

**Verified:** crypto inventory/ADR, maintained adapter, local compatibility,
all 85 bounded tests, independent OpenSSL interoperability and exact-source full
hosted acceptance. Backend, worker and scheduler in the retained local Compose
project now all report Django 5.2.20. No extra local project or data volume was
created. Historical application verifiers/writers and backup formats are intact.

**Inferred, not claimed as verified:** later application-wide throughput and
mixed-format issuance behavior; the adapter is dormant and those paths do not
exist yet.

**Blocked for activation:** slices 2–5: historical verifier boundary/fixtures,
additive schema, trusted key custody, authorized new issuance and mixed-history
recovery. Slice 1 completion does not make TekDocs generally post-quantum ready.

**Separate maintenance:** GitHub reports five open frontend development-dependency
alerts (cross-spawn and minimatch: #35, #36, #37, #39, #40). Runtime dependency
and production-image gates pass. These alerts are not suppressed or closed by
this Django/CMS slice and remain follow-up work, not a claim of a clean full
development dependency inventory.

## Hosted preflight correction

Initial push run `49202014707` and manual full run `49202013888` failed before
runtime jobs: the new CMS test filename shifted the round-robin PostgreSQL
module allocation. `python3 -m unittest scripts/tests/test_postgres_shard_plan.py`
reproduced five failures locally with a no-op Docker planner (no extra stack).
The runner now excludes the new file from the legacy round-robin inventory and
assigns it explicitly to `core-b`. Existing allocation assertions and coverage
requirements are unchanged. The failure ledger retains both failed attempts;
new exact-source hosted validation subsequently passed in run 49213292690.

The authorized Wiki commits through `15cf4cb` are published. Public raw contents
for Roadmap, Security-model and Documentation match the committed pages; unrelated
working edits in Integrations-and-API and Networks were not staged or published.

Full assurance `49202390763` then reproduced three Gitleaks false positives in
history: the public synthetic-key SHA-256 fingerprint and two ordinary prose
phrases. The fingerprint was independently recalculated from the public key.
Pinned Gitleaks 8.24.3 reproduced the findings locally. Exact commit/path/rule/line
exceptions (and matching source-scan fingerprints) document the review; no scan
rule or directory is excluded. Full-history scanning passes with these exceptions.
The corrected shard policy suite passes 199 tests (three existing skips).

## Production probe and Mailpit scan blocker

Run [49203741563](https://github.com/hkrewson/TekDocs/actions/runs/49203741563)
on `aec7d4b2` passed the exact AMD64 production CMS probe, production licenses,
diagram rehearsal and backend/frontend/renderer image scans. The
[downloaded probe evidence](post-quantum-hosted-evidence.json) matches GitHub's
artifact SHA-256 and the exact source revision, production variant and x86_64
architecture. The prior template-a timeout passed unchanged on this run; its
cause remains unknown, with no assertion or time-budget relaxation.

The overall production job failed on Mailpit's compress v1.20.1 advisory
CVE-2026-116591. Native pinned Trivy 0.73.0 reproduced that finding in the existing
local Docker image before editing. The bounded correction follows Mailpit's
existing module-overlay design: v1.20.2, Go module checksum verification,
regenerated third-party licenses and a compiled-version assertion. A no-cache
rebuild also refreshes the existing `apk upgrade` packages. The rebuilt ARM64
image has zero HIGH/CRITICAL findings without suppressions, and the existing
Compose Mailpit service retains its message count and exact synthetic capture
across the in-place upgrade. The patched service also captured a new synthetic
message and retained both fixtures across restart. Final hosted run 49213292690 confirms the corrected
Mailpit image, unchanged capture/persistence behavior and all production scans.
The full gate is green; the earlier failed attempt remains in the ledger.

Final Wiki closeout `aff0f8a` is published. All 56 committed Markdown pages
(including navigation) match public raw bytes; their hashes are retained in the
hosted evidence record. The unrelated Integrations-and-API and Networks working
edits remain local and uncommitted.
