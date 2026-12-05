# CodeQL quality triage — November 30, 2026

## Bounded slice: checker alert #166

The maintainer authorized the next quality-maintenance task after inspection of
30 open dependency PRs and 266 open CodeQL quality findings on `main`.
This slice addresses [alert #166](https://github.com/hkrewson/TekDocs/security/code-scanning/166)
in the renderer dependency checker. It does not include dependency upgrades,
backend changes, alert dismissals, publication or production deployment.

Acceptance: invalid renderer dependency input exits with status 2 and its normal
argument-parser diagnostic, produces no success output or evidence directory,
and does not raise `UnboundLocalError`. Valid input still produces the expected
manifest and success message. Hosted Python CodeQL must confirm whether the
explicit exit removes the alert before claiming GitHub closure.

## Reproduction and change

Before changing the checker, two new subprocess tests exercised the real CLI
against a synthetic valid dependency tree and an invalid Puppeteer version range.
All 12 checker tests passed. The reported uninitialized-variable failure was
**not reproduced**: `ArgumentParser.error()` already exits before `contract` is
read. This is evidence of a static-analysis false positive on that error path,
not a reproduced runtime defect.

The exception handler now explicitly returns the non-returning parser error call.
Normal exit codes, diagnostics, validation rules and evidence contents remain
unchanged. Positive and negative CLI tests retain that behavior. No schema,
migration, API, permission, architecture or dependency change is introduced.
The public Wiki was read; no public workflow or operator guidance changes, so no
Wiki edit is required. Development note: this is checker control-flow maintenance,
not an application runtime fix or a new release.

## Evidence and limits

- **Verified:** `python3 -m unittest scripts.tests.test_check_renderer_dependency_contract -v`
  passed all 12 cases before and after the checker edit.
- **Verified:** `make check-renderer-dependency-contract` passed against the actual
  checkout, including its Mermaid, KaTeX, minimatch, Zod, Puppeteer and Chromium
  contract. `git diff --check` passed.
- **Verified:** `make test-automated-security-review-gate` completed 199 tests
  successfully with 3 skips in the maintainer's checkout. The earlier loopback
  failures did not recur.
- **Verified:** The retained Compose project is running. This checker runs
  directly against the checked-out manifests and does not change app runtime.
- **Inferred:** Python CodeQL should recognize the explicit return as a terminal
  error path. This requires hosted CodeQL confirmation; alert #166 remains open.

## Deferred backend alert #325

[Alert #325](https://github.com/hkrewson/TekDocs/security/code-scanning/325)
flags `created` in `commit_repository_files`. Source inspection shows the
reconciliation-mismatch path raises before reaching that read; on a successful
write, `git.write_commit` assigns it, and write exceptions are re-raised.
This suggests another control-flow false positive, but runtime reproduction has not been attempted for this separate finding. No backend
change or dismissal is justified here.

The existing `backend/apps/core/tests/test_repository_service.py` suite covers
created/unchanged commits, conflicts, unaccepted-head reconciliation and rollback.
Resume with that suite through `docker compose exec` in the single retained
`tekdocs` development project, using a separate test database in its existing
database service. Do not create a second stack. Other quality findings and all
30 dependency PRs remain outside this slice. Hosted alert closure remains pending.
