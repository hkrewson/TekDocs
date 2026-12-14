# Version 1 Markdown content graph delivery plan

Status: accepted direction with reconciled GitHub milestones; `0.9.0` baseline frozen
Decision date: 2026-10-02  
Architecture input baseline: 0.8.46
Current baseline: 0.9.0
Target: 1.0.0

Immediate execution order is maintained in the [1.0 closeout plan](1.0-closeout-plan.md):
manual copying/recreation for a clean Git-backed start, supported Git-backed
workflow validation, then candidate acceptance. The November 2 scope revision
defers the six remaining automatic legacy-migration gaps; existing data remains
intact. Historical migration milestones below retain their original evidence
but do not override that current release boundary. The maintainer's first post-1.0 priority
was the [end-to-end interface rework](post-1.0-interface-rework.md). As of
December 13, 2026, the next engineering priority is
[post-quantum signing with compatible history and recovery](post-quantum-signing.md)
(TD-PQ-001). Remaining interface acceptance stays open.

## Version boundary

The Markdown content graph defines the version 1 architecture. The version
boundary is appropriate because it changes the canonical persistence contract
before TekDocs promises long-term 1.x compatibility.

The first implementation commit is not itself stable `1.0.0`. The `0.9.x`
series is the observable transition into version 1; `1.0.0` is the exit gate
after the repository, migration, recovery, authorization and release evidence
agree. Calling the first repository-backed build `1.0.0` would promise stability
while intentionally breaking and replacing persistence paths.

- `0.9.0` is the frozen database-first baseline.
- `0.9.0` closes or explicitly transfers the remaining current-line work.
- `0.9.1` through `0.9.8` implement the version 1 storage and content graph.
- `1.0.0` freezes the supported Markdown profile, repository layout, migration
  path and application compatibility contract.

Version metadata now identifies the frozen `0.9.0` baseline. Later metadata
changes only with each completed and validated implementation checkpoint.

## Accepted architecture decisions

1. Authored documentation content and portable metadata are canonical Markdown
   files in Git.
2. TekDocs manages local Git repositories in persistent application storage by
   default. GitHub, GitLab and other remotes are optional later integrations.
3. Repository storage follows the raw-access boundary: one MSP repository and
   one repository per organization workspace. No canonical repository contains
   authored content or operational records from multiple organizations.
4. PostgreSQL remains canonical for authentication, authorization, workspace
   binding, review workflow, templates/enrollment control, attachments,
   publications, audit, integrations and operational records.
5. PostgreSQL stores disposable, rebuildable projections of Markdown content,
   metadata, links, backlinks, unresolved links and composition.
6. Documents and reusable fragments are first-class content nodes with stable
   UUIDs. Git history replaces database content revision history only after the
   affected feature has migrated.
7. A document explicitly owns its ordered outgoing `includes` edges. Backlinks
   describe incoming use and never decide what renders inline.
8. Narrative `[[wikilinks]]` are untyped references. Frontmatter relationships
   are typed. `tekdocs://entity/<uuid>` remains the stable reference to assets
   and other operational records.
9. Operational entities participate in the content graph without becoming
   Markdown-owned records. Asset and other record pages show authorized incoming
   documents, fragments, procedures, events and mentions.
10. Managed UI writes use a base commit/blob compare-and-swap. Conflicts are
    reviewable; last-write-wins is prohibited.
11. STATIC publications, publication decisions, retained artifacts and audit
    events remain append-only database/application evidence.
12. The supported backup contains PostgreSQL, repositories, managed files,
   retained artifacts and a manifest binding every workspace to an accepted
   commit.
13. Git owns authored knowledge, not the whole TekDocs interface. Workspace
    identity manifests and authored policies may be portable; assets, serial
    numbers, authoritative entity relationships, contracts, costs, invoices,
    permissions, approvals, audit events and other operational state remain in
    PostgreSQL or managed storage.

## Target content graph

```mermaid
flowchart LR
    D[Document file] -->|includes, ordered| F1[Fragment file]
    D -->|includes, ordered| F2[Fragment file]
    F1 -->|includes, bounded| F3[Fragment file]
    D -->|references| D2[Document file]
    F2 -->|applies_to| A[Asset in PostgreSQL]
    F3 -->|procedure_for| A
    E[Repair event in PostgreSQL] -->|documented_by| F3
    Git[Workspace Git repository] --> D
    Git --> F1
    Git --> F2
    Git --> F3
    Index[Authorized PostgreSQL graph index] --> D
    Index --> F1
    Index --> A
    Index --> E
```

Content inclusion is a directed acyclic graph with bounded depth and resolved
size. Cycles fail validation. A live include resolves at the accepted repository
head. A pinned include identifies a repository plus immutable commit/blob. An
independent copy is a new fragment with optional `derived_from` provenance.

## Managed repository layout

```text
repositories/
├── msp.git/
└── organizations/
    ├── <organization-uuid>.git/
    └── <organization-uuid>.git/
```

Each logical repository contains a portable working-tree shape:

```text
documents/
fragments/
.tekdocs/
├── repository.yml
├── workspace.yml
└── schema/
```

The MSP repository additionally contains a portable organization directory with
only stable organization/workspace UUIDs, display names, classifications and
repository identities. It does not aggregate organization documents, assets,
users, contracts, permissions or integration secrets. Each organization
repository repeats its own minimum self-describing identity manifest. PostgreSQL
remains authoritative for organization identity and all operational state; these
manifests are portable projections bound to stable UUIDs.

The inclusion rule is semantic, not based on which interface section displays a
record. Authored Workspace, Infrastructure, Relationship, Business or Governance
knowledge may live in Markdown. The mutable objects those documents describe do
not become Git records merely because the interface displays them beside the
documentation.

The runtime repositories live on a persistent volume, not an ephemeral
container layer. The backend or a focused repository worker may execute Git
operations; a separate Git server is not required.

TekDocs commits use a neutral service identity. The protected audit event maps
the authenticated user, request and resulting commit. Git author metadata is
not authorization or proof of approval.

## Backup and recovery strategy

Git updates the backup strategy but does not replace it. The supported encrypted
recovery set contains all components required to reconstruct one accepted
TekDocs state:

- PostgreSQL, including repository bindings, accepted heads, permissions,
  workflow, operational records, audit and publication state;
- a complete bundle of every MSP and organization repository, including objects
  not reachable from the current branch when they are retained dependencies;
- managed attachments, quarantine/clean storage and retained publication
  artifacts;
- required deployment-key material under the existing separate recovery-key
  custody contract; and
- a signed or authenticated manifest mapping every workspace and repository UUID
  to its accepted head, object inventory and component checksums.

Restore remains network-independent: it authenticates every component before
replacement, restores the database, repositories and managed files together,
verifies every accepted object, rebuilds derived indexes, and leaves writes
disabled when repository heads are missing, advanced or inconsistent. A GitHub
remote is an additional off-host replica of one workspace's authored knowledge,
not a complete backup: it does not contain PostgreSQL state, managed files,
permissions, audit, publications or recovery keys, and remote deletion or force
push can be replicated.

Operators should retain encrypted recovery sets off-host under the existing
retention policy even when every repository has a healthy remote. Customer-owned
repositories improve documentation custody and can help reconstruct content, but
they cannot independently restore a TekDocs installation.

## Version 1 delivery sequence

The evidence-backed `0.9.0` disposition and issue-ready `0.9.1` work breakdown
are maintained in
[`v1-transition-work-package.md`](v1-transition-work-package.md). That record is
the execution checklist; this document remains the architecture and release
sequence authority. GitHub issues #92–#108 now provide the corresponding
implementation, acceptance, optional-remote and final-freeze owners.

### `0.9.0` — current-line closeout and transfer

Goal: enter the architecture change with one understood baseline rather than
carrying two conflicting pre-1.0 plans.

- Retain and close out the implemented invoice boundary: void-before-delivery,
  immutable credit notes and issue #33 accounting-handoff acceptance.
- Reconcile recurring-invoice issues #75/#76 against their existing runtime and
  recovery evidence; implement only reproduced gaps.
- Complete or explicitly transfer the non-document responsive work in
  #77–#81, #83–#84 and #86–#88.
- Transfer Documentation/Files acceptance from #82 into this plan rather than
  polishing a persistence-specific interface that is about to change.
- Reconcile #30–#32 with implemented structured topics, preflight and taxonomy
  evidence. Their remaining storage-specific work moves into `0.9.2`–`0.9.7`.
- Stop behavior-preserving extraction of the old document aggregate under #40
  where it no longer reduces migration risk. Preserve the focused modules
  already extracted and redirect the remaining document decomposition to
  storage adapters and repository services.
- The controlled Networks legacy cleanup rehearsal is complete. Lossless
  projections pass exact-workspace, upgrade and clean recovery evidence; the
  exact retained disposition requires a separate deprecation and
  operator-approved migration before any compatibility row can be deleted.
- Shrink the parameterized-label exception register where wording is already
  decided; unresolved copy joins final interface acceptance.

Exit condition: every open 1.0 issue is closed, transferred to a named version
1 slice below, or explicitly deferred outside 1.0. No item remains open merely
because its GitHub description predates implemented evidence.

### `0.9.1` — local repository foundation

- Add repository binding, accepted-head and repository-health models with
  reviewed tenant/workspace boundaries and RLS classification.
- Add persistent repository storage and automatic initialization when an MSP or
  client workspace is created.
- Implement a repository service with locks, bounded subprocess/library calls,
  safe paths and value-minimized logs.
- Add commit attribution through audit without placing sensitive user values in
  commit messages.
- Extend setup, readiness and system status without asking for GitHub
  credentials.

Exit condition: repositories can be created, committed, inspected and restored
under the restricted runtime role without crossing a workspace boundary.

### `0.9.2` — Markdown profile, parser and rebuildable index

- Freeze frontmatter schema v1 for documents and fragments.
- Keep `markdown-it-py`; add bounded wikilink parsing and strict frontmatter
  validation.
- Add content-node, parsed-property, outgoing-link, backlink, unresolved-link
  and indexed-commit projections.
- Index accepted commits incrementally and support a deterministic full rebuild.
- Serve the last known good commit when a whole repository commit fails
  validation.
- Project taxonomy stable keys, topic schemas and publication-preflight findings
  through the new index.

Exit condition: deleting the derived content index and rebuilding from Git
produces the same authorized API projection and diagnostics.

### `0.9.3` — reusable fragment composition

- Add file-backed fragment identity and an ordered `includes` schema.
- Support live, pinned and independent-copy behavior.
- Reject cycles, excessive depth, excessive expanded size, ambiguous links and
  unauthorized cross-repository inclusion.
- Record where-used backlinks for every document and fragment.
- Add template source manifests backed by content IDs and Git objects while
  retaining database-authoritative enrollment and rollout decisions.

Exit condition: the current reusable-block behavior has a tested file-backed
equivalent, including nested composition, audience limits, exact pins, conflict
previews and rollback through a new commit.

### `0.9.4` — operational entity context and read paths

- Index narrative and typed links from content nodes to authorized operational
  entity UUIDs.
- Add record-page documentation projections for assets first, then other
  supported entity families through the shared relationship service.
- Distinguish exact-asset documentation from catalog-model or class-wide
  documentation.
- Show setup, enrollment, maintenance, troubleshooting, repair/event and generic
  mention relationships without exposing inaccessible content.
- Move document reading, search, health, database-like views and unresolved-link
  backlogs to the derived content graph.

Exit condition: an asset can show authorized incoming documentation and a
document can render authorized operational context without copying mutable asset
names or serial numbers into link identity.

### `0.9.5` — managed authoring and Git conflicts

- Write TekDocs-owned frontmatter fields with minimal source changes while
  preserving unknown fields and comments.
- Save body, metadata, relationships, includes, creates, moves and renames as
  logical local Git commits.
- Require base commit/blob compare-and-swap and return a three-way conflict for
  stale writes.
- Update known links during a rename and retain safe aliases.
- Reconcile commit success with outbox/index failures.
- Protect drafts and navigation across success, failure and conflict states.

Exit condition: concurrent UI and filesystem edits cannot silently lose
content, widen scope or leave a partially accepted repository commit.

### `0.9.6` — migration and coexistence

The first migration gate is a read-only, exact-workspace inventory. Run
`docker compose run --rm migrate python manage.py inventory_document_migration --workspace <workspace-uuid>`
against a controlled copy of the database. Its sorted JSON lists each legacy
document ID, placement count, simple-shape candidates, and explicit deferral
reasons; it does not export bodies, modify Git, or switch read/write authority.
Repository-wide readiness is reported separately. Repeat the command and
compare output before applying any import. A simple-shape candidate is **not**
yet approved for cutover: metadata mapping, parity, and rollback remain below.

For one `simple_candidate`, run
`docker compose run --rm migrate python manage.py preview_document_migration --workspace <workspace-uuid> --document <document-uuid>`.
This first-wave shape now includes one or more ordered, document-owned, live,
shared sections, including bounded nested sections. Parent-child order is
preserved as nested includes; cycles, missing parents and excessive depth are
deferred. A live cross-document leaf may be referenced only when its source
document and fragment are already indexed in the same workspace repository,
the fragment is a leaf, and its Markdown matches the current legacy block
revision exactly. A new pinned cross-document leaf uses the current accepted
commit when its indexed fragment matches the selected legacy revision. Otherwise,
the exporter searches at most 32 first-parent commits of that accepted head,
newest first and with a 64 MiB aggregate history-read limit. It pins the first
retained, verified same-repository snapshot whose leaf Markdown matches the
selected revision and whose source document reaches that leaf through live
includes. An already copied target retains its exact pin across later source
edits, provided the snapshot remains available. Pinned owned sections, non-leaf
references, pins with no match inside that bound, and cross-workspace reuse
remain deferred. The target import writes no second copy of a referenced fragment.
The preview deterministically builds `docs/<document-uuid>.md` and one
`fragments/<block-uuid>.md` per section, retaining their IDs, order and portable
category, collection, legacy tags and valid taxonomy selections. Taxonomy
frontmatter uses stable vocabulary and term keys; selected global terms must be
active in the current version, and client-local terms must be active, enabled
and owned by the exact organization. Stale, retired, archived, ambiguous or
out-of-scope selections remain deferred with `taxonomy_mapping_required`.
An outgoing legacy `references` link from the document to an active entity in
the exact same workspace becomes a neutral `entity_links` `mention` entry with
the target's stable entity UUID when its entity type has a permission-filtered
repository read projection. This includes assets, people, sites and network
records, but never infers setup, enrollment or troubleshooting intent.
Incoming links, other link types, unsupported entity types, archived targets
and foreign-workspace targets remain deferred with
`relationship_mapping_required`.
It validates the combined repository candidate and requires the composed
Markdown to equal the legacy resolved Markdown exactly. Schema-v1 structured
topics are eligible when that composed Markdown contains each required topic
section once; the root file preserves the topic type/version while included
fragments carry the sections. Missing or duplicate sections block preview.
The JSON contains copied paths, byte counts, SHA-256 digests, referenced-source
digests, exact pinned commits when present, ordered source revisions and
accepted base commit, not document bodies. It does **not** commit or change
content authority. Unknown topic versions and complex/retained relationships
stay deferred; topic copy does not imply publication parity or cutover.
Ordinary document attachments remain in the managed file store, not Git. Their
stable links are checked against active, clean records owned by the exact
document; preview verifies stored bytes against size and checksum and binds
attachment metadata into the import plan. Repository detail reads resolve the
same authorized download links for copied documents. Missing, archived or
corrupt references block the copy. Primary-file version chains remain deferred
until file/publication parity is addressed in `0.9.7`.
Field-key bindings are copied as a bounded `key_bindings` name-to-Entity-ID
mapping in document frontmatter; resolved values and sensitive fields never go
to Git. Preview requires active, exact-workspace bindings and addressable field
paths, binds binding identities to its plan, and preserves the literal key
expressions in Markdown. During coexistence, repository reads resolve a key
only when the portable map still matches live legacy bindings, using the
existing per-reader field authorization. Archived bindings become unresolved.
Content-expanding keys remain deferred until their composition semantics can
be made portable; inconsistent or foreign bindings are rejected, in addition
to the existing database scope guard.

An operator may copy one eligible, unchanged preview with
`python manage.py import_document_migration --workspace <workspace-uuid> --document <document-uuid> --base-commit <preview-base> --plan-sha256 <preview-plan-sha256> --actor <tenant-operator-uuid> --apply`
in the migration container. The plan fingerprint binds every proposed file
digest, ordered source revisions, IDs and exact repository base. The Git commit uses
compare-and-swap, is audited, and is followed by indexing and parity checks.
An interrupted index can be retried with the same command without another Git
commit. `index_pending`, `verification_pending` and `source_changed` are not
cutover-ready states. Legacy data, editor, reads and publications remain
authoritative throughout.

To undo an unchanged copy, run
`python manage.py rollback_document_migration --workspace <workspace-uuid> --document <document-uuid> --expected-commit <current-accepted-commit> --actor <tenant-operator-uuid> --apply`.
Rollback refuses changed files, a stale repository base, or incoming links
and inclusions from other content; it removes only files copied for that
document in a **new**
audited Git commit and reindexes. Historical Git commits and all legacy
revisions remain intact. A rollback after external edits needs an explicit
operator reconciliation rather than an automatic overwrite.

During this bounded coexistence window, staff with document-view permission
can inspect `GET /api/v1/documents/<entity-id>/migration-status` or the exact
organization-workspace equivalent. The read-only response compares the current
legacy revision with the indexed document/fragment copy and reports
`legacy_only`, `index_pending`, `in_sync`, `diverged`, `partial_copy`, or an
unsupported shape. It never routes reads or writes to Git: `legacy_authoritative`
is true and `cutover_ready` is false in every state. This is deliberately a
derived status, not a persisted authority marker. `in_sync` also requires the
indexed title, Markdown, topic, taxonomies and portable properties to match
the parsed repository source. Ordered include edges must retain their targets,
audience, resolution mode and live source digest; stale metadata or edges are
`diverged` until reindexing. Indexed wikilinks also preserve ordered target IDs,
labels, fragments and resolved backlink pointers, leaving unknown targets
unresolved. Composed operational-entity links must agree with indexed rows,
while the document root is compared with the export's independently resolved
link list so a jointly stale composition and row set cannot pass parity.
`handoff_blockers` makes the
copy-parity gate and the still-unimplemented repository read/write and
publication gates explicit, including when the copy is `in_sync`; it is not a
promotion command. Promotion must wait for
write, review, key, template, attachment and publication parity.
For legacy primary-file documents, migration status separately reports whether
every retained primary-file version still passes its chain, private storage
read and checksum checks. The guarded shadow-copy preview and apply can now
carry those documents after binding the complete retained chain to the plan;
file bytes and ownership stay in PostgreSQL-managed storage. A damaged
historical version adds
`primary_file_storage_unavailable`; intact bytes do not clear
`primary_file_parity_not_verified` or authorize handoff.
For an `in_sync` copy, `read_projection_state` separately exercises the
permission-scoped repository detail route and compares its title and composed
Markdown, rendered HTML (including reader-scoped key, attachment and entity
resolution), and viewer-visible outgoing legacy `references` links with the
legacy read. A mismatch is a handoff blocker; a match does
not establish full document-detail, editor, key, or publication parity.

Next, expand the exporter and parity checks to cross-workspace reuse and
remaining legacy metadata and relationship types, then add an explicit per-document authority transition
only after every relevant read and write path can use the Git graph. These
deferred shapes do not prevent closing the bounded `0.9.6` copy release, but
must remain visible in inventory and cannot be treated as migrated. Retain
legacy revisions and all operational evidence for rollback; rollback must be
a new Git commit or a controlled reversal of authority, never a history
rewrite. Do not retire the legacy editor until key, taxonomy, relationship,
template, attachment and publication paths pass on both fresh and upgraded
fixtures.

- Inventory existing production-shaped documents by composition complexity.
- Export existing IDs, content, metadata, taxonomy selections, keys and
  relationships into repositories in a deterministic migration commit.
- Support mixed legacy and Git-backed records only for the bounded migration
  window.
- Migrate simple documents first, then reusable blocks/templates after
  `0.9.3` parity.
- Provide dry-run counts, blockers, rollback and repeatability.
- Stop new legacy revisions only after the migrated route passes all write and
  publication paths.

`0.9.6` exit condition: fresh and upgraded `0.8.46` fixtures demonstrate the
same deterministic first-wave export for eligible documents, preserve stable
IDs and retained legacy evidence, and reject unsupported records with explicit
reasons. Preview, import, retry, parity status and guarded rollback pass with
exact-workspace authorization; neither legacy read nor write authority moves.
Full supported-document convergence and legacy-write retirement remain later
gates after file, template, review, key, publication and recovery parity.

### `0.9.7` — publications, files, export and recovery

- Freeze exact repository/commit/blob dependencies in STATIC manifests.
- Retain attachment custody outside Git while resolving Markdown references.
- Update editable exports, sanitized Git exports, templates, monitored sources,
  client listings and portal reads for the content graph.
- The repository editable bundle now carries referenced legacy and Git-owned
  managed files plus retained primary-file versions of Git-owned and copied
  legacy documents in a v4 typed-owner manifest.
  Offline validation checks the exact referenced-file closure and primary-file
  chain, while accepting older v1/v2/v3 bundles; this remains an unsanitized
  editing handoff, not a backup or authority transition.
- Sanitized Git export now accepts an optional complete, exact accepted and
  indexed repository Markdown snapshot for one Workspace. It removes known
  credential references, key bindings and managed attachment links, bounds
  source and ZIP size, and labels the output snapshot-only. This is export
  parity groundwork, not an editable export, Git-history transfer or backup;
  The browser can now select that repository snapshot with or without legacy
  records and identifies saved repository bundles; remaining format parity
  stays open.
- The existing sanitized-export POST now translates its public document and
  publication ID fields to the export service instead of failing before bundle
  creation. Endpoint tests verify document and repository-only selections and
  reject cross-client document selection. ZIP semantics and remaining parity
  work are unchanged.
- A sanitized Git export refuses selected STATIC publications that froze field-
  key values; those values occur in both signed metadata and canonical Markdown
  and cannot be safely removed without falsifying the publication evidence.
  Endpoint tests retain ordinary publication selection and exact-client denial.
- Sanitized legacy-selection and repository-snapshot exports now redact known
  credential-reference and managed-attachment URI targets even when the TekDocs
  URI scheme or target type uses mixed case. Both exported ZIP paths have
  regression evidence. This closes a known-reference omission, not arbitrary
  secret detection or full export parity.
- The staff repository editor can download the exact loaded Markdown file,
  including portable frontmatter, for one document or fragment. It labels the
  accepted Git revision and excludes unsaved edits. This is a per-file editable
  source export, not a complete dependency bundle, Git-history transfer or backup.
- A staff approver can download the signed canonical Markdown from a finalized
  repository STATIC record after its full retained chain verifies. This private,
  audited download may contain frozen field-key values and is not a sanitized
  source export, a client route, or editable-format parity.
- The staff publication-evidence list can filter by one exact document content
  ID before pagination. It remains scoped to the caller's Workspace and
  publication permission; this is a discovery aid, not a publication decision,
  artifact download, or authority change.
- The repository editor can now load that document-scoped evidence history on
  demand, page through it, and check a selected record for a verified finalized
  STATIC record. Denial, unfinished evidence, and integrity failure have distinct
  states. A verified finalized record in an organization Workspace now offers
  approval-gated retained Markdown, HTML, and PDF downloads. Denial or an
  invalid response saves no file; an unsaved editor draft stays intact. The
  view still cannot approve, release, or authorize client delivery.
- A selected signed evidence entry also offers its retained staff review PDF
  in either Workspace scope. Approval and integrity are checked again; a
  denied, corrupt, or mislabeled response saves no file. This review copy
  does not assert finalized STATIC status or client delivery.
- The same final STATIC record permits private, approval-scoped retained HTML
  and PDF downloads. HTML is forced and sandboxed; PDF bytes are rechecked
  after reading. Neither route rerenders Git or changes legacy document authority.
- Staff can download the permission-scoped rendered HTML for one current
  repository document only when its accepted and indexed Git revisions match.
  The private, audited download labels that revision as a live projection,
  never as signed STATIC evidence. Repository DOCX and complete editable
  dependency bundles were separate parity gates at this point.
- A staff-only live PDF API now renders the same permission-scoped repository
  context as the HTML read, including resolved or withheld field keys. It
  requires an accepted-and-indexed document, labels its exact Git revision,
  and refuses fragments, client-portal and foreign-Workspace requests. Editor
  access is now limited to that saved, indexed document and verifies the
  returned revision and PDF response before saving. Denial or a stale response
  leaves the draft untouched. A separate staff-only DOCX API and saved-document
  editor action now check the same accepted/indexed revision and reader context,
  with response validation and dirty-draft preservation. The managed-file
  editable handoff was the next gate; backup-complete bundles remain separate.
- Staff can also download a bounded, deterministic ZIP of every current Markdown
  file in one accepted-and-indexed Workspace commit plus reachable historical
  include, template-source, and copy-provenance Markdown. Dependencies are
  traversed transitively in their historical commit context. It retains exact
  source bytes and a commit/path/hash/role manifest. It is unsanitized and omits
  attachments, database records and Git history; it is not a complete dependency
  bundle or backup. Index lag and unavailable source fail closed.
- An offline verifier checks a downloaded source ZIP's v3 manifest, exact listed
  Markdown identities and checksums, safe paths, bounded entries and unexpected
  files. It also recomputes transitive include/template/copy dependencies and
  refuses omitted, unreferenced or mislabelled historical sources. It proves
  internal consistency only: the manifest is not signed against
  Git, and this neither imports content nor verifies attachments or backup state.
- A separate editable-bundle option now wraps the exact v3 Markdown snapshot
  and every managed file linked from its current or reachable historical
  Markdown. It resolves only active, scanner-clean files in the exact Workspace,
  verifies retained bytes, caps files and ZIP size, and fails before download or
  audit if any link cannot be satisfied. A v1 bundle manifest lists public file
  IDs, owning document IDs, hashes, sizes and paths; an offline verifier checks
  source and file closure. This is an unsanitized editing handoff, not a backup:
  database records, Git history and unreferenced files remain excluded. The
  original Markdown-only v3 download remains available unchanged.
- Extend encrypted backup/restore to repositories and add an accepted-head
  manifest tying repository state to PostgreSQL and retained files.
- Produce complete repository bundles rather than relying on working-tree copies
  or optional remotes, and prove a network-isolated restore.
- Rehearse interrupted commits, corrupt repositories, missing objects, storage
  exhaustion and database/repository mismatch recovery.
- Repository backup and offline bundle validation now run a full strict Git
  object check, and final database/repository verification repeats it. Missing
  file objects fail the backup or final verification even when the retained
  commit itself still exists. Focused Docker tests cover both damaged states;
  the production fault-rehearsal matrix above remains open. A production-shaped
  rehearsal now also advances one isolated Git head away from PostgreSQL's
  accepted commit, proves backup refusal without a partial recovery set, repairs
  custody through a one-off maintenance container, and requires a healthy
  backend and network-isolated restore. A bounded encrypted-artifact write
  rehearsal now also checks failure cleanup, backend health, and a successful
  backup retry before that restore; actual host-disk exhaustion remains open.
- Docker-backed fault injection now covers repository-bundle creation and final
  archive writes running out of space. Both refuse publication, remove temporary
  recovery references/files, preserve the accepted head, and permit a verified
  retry. The supported backup is separately rehearsed with a process file-size
  limit during encrypted PostgreSQL capture; it leaves no final or partial set,
  resumes to a healthy backend, and permits the normal verified retry. This
  simulates a bounded write failure, not whole-host filesystem exhaustion.
- The network-isolated restore rehearsal now retains an authored document and
  reusable fragment with a pinned historical include before backup. The
  restored stack must recover the current fragment, original pinned source,
  indexed composition, and both Git revisions; repository manifests alone
  no longer satisfy this evidence. This is local recovery evidence, not an
  authority handoff or production restore acceptance.
- The same rehearsal now retains a client-owned Markdown document in its
  organization's separate repository while the MSP repository retains the
  portable organization directory entry. After restore it checks the exact
  directory-to-repository mapping, client content, and absence of each
  Workspace's document identity from the other repository. This proves the
  local storage partition, not authorization or hosted Git integration.
- The network-isolated recovery rehearsal now also retains a client-owned
  managed file referenced by its public ID from repository Markdown. It
  compares a byte-verified editable-bundle digest before backup and after
  restore, in addition to reading the restored file through managed custody.
  This proves one exact source/file combination survives the supported local
  recovery path; it does not turn the editable bundle into a backup or prove
  legacy authority handoff. Exercising the public ID also exposed and closed a
  portal attachment-download mismatch: the final retained-file check now
  accepts either the public ID or the older record ID already accepted by
  signed evidence verification, with both paths in the regression suite.
- The supported backup now checks every retained document attachment and
  primary-file version against private storage before publishing a recovery
  set. Restore repeats that check after recovery. The production-shaped
  rehearsal removes a client file, proves backup refusal and cleanup, repairs
  it, and checks that a restored file loss is detected. This broadens custody
  evidence beyond the one exact editable bundle; it does not prove off-host
  retention, whole-host disk exhaustion, or final production restore acceptance.
- The legacy document copy-status preflight now rechecks retained ordinary
  attachment bytes for an otherwise in-sync copy. Changed or missing bytes
  report divergence and suppress the shadow read match until repaired; this
  is not an authority transition or complete file-backed-document parity.
- Read-only migration status separately identifies existing legacy publication
  history while retaining the general publication-parity blocker; this does
  not promote document authority.
- Managed repository authoring now refuses create, update, and move of an ID
  still owned by a same-Workspace legacy `Document` or `Block`. Copied document
  roots and fragments therefore cannot gain a second application writer while
  legacy writes remain authoritative. Native Git content is unchanged;
  operator-level repository writes and later authority handoff remain separate.
- The same preflight now re-reads each copied Markdown source from the accepted
  Git revision and compares exact bytes with the legacy export. Missing or
  changed Git objects report divergence even when indexed rows still match;
  this does not itself promote repository reads or writes.

Exit condition: retained publications remain verifiable and append-only, and a
supported backup restores the exact accepted content graph without network or
GitHub access.

#### Open `0.9.7` file-ownership and authority gates

October 20 readiness reconciliation: limited authority transition and body-edit
rollback code already exists in the released source. Full handoff remains open,
particularly reversibility after structural/metadata edits. See
[first MSP document readiness](migrations/first-msp-document-handoff.md) before
interpreting the historical sequence below as absent implementation.


The managed-file record previously required a legacy `Document` owner. That
schema requirement is now optional for an indexed Git document. A scoped staff
API can now upload an ordinary file for that owner through the existing scanner
and private storage. The repository detail reader now resolves integrity-checked
native file links for authorized staff, and its scoped private download repeats
the byte check. Repository publication evidence can now retain a native file
without a legacy document when its immutable owner matches the exact tenant,
Workspace and Git document. Legacy file and field-key paths keep their
existing owner checks; signed file evidence and client delivery use the same
retained artifact IDs. This closes that native publication-file path, not all
publication or authority parity.
The editable bundle now verifies bytes of referenced, same-Workspace legacy
and Git-owned files. Its v4 manifest identifies the legacy or repository
document owner for each referenced and primary file and includes the complete
retained primary-file chain of each Git-owned or copied legacy document in the
source snapshot. The offline verifier still accepts v1/v2/v3 bundles. Owners
must exist in the exported Markdown snapshot. This closes retained primary-file
bytes in this export, not publication, file-owner transfer, backup or authority
parity.
The supported backup/restore rehearsal now includes an indexed Git document
with a native managed file alongside a legacy-owned file. It verifies both
owner descriptors, exact bytes and the editable-bundle digest after an
independent network-isolated restore. This proves retained native file custody
for that recovery path. The same supported rehearsal now publishes that Git
document with its native file to the client portal, then verifies the released
HTML, PDF and retained file after restore and refuses corrupted retained bytes.
This proves native publication-file recovery, not legacy authority handoff.
The same rehearsal now uses guarded shadow import for a legacy document with
two primary-file versions and proves both historical byte strings, chain
metadata, typed legacy ownership and the complete editable-bundle digest
survive an independent restore. A missing superseded version now blocks both
backup and post-restore integrity verification in the disposable stacks, and
repair must restore a clean sweep. It does not transfer legacy file custody.
The publication path has an internal primary-file snapshot preparation
step. It locks the exact repository/document owner, checks an explicit
current-version selection, verifies the complete retained chain and every
version's private bytes, and produces typed-owner descriptors for later signed
retention. Stale selections, broken history and missing bytes fail closed.
Signed repository evidence now retains the complete selected primary-file
version chain and independently copied bytes under a v2 manifest. Reviewers
can inspect each version and missing or altered retained bytes invalidate the
whole evidence record. Earlier v1 evidence remains verifiable. Accepted
primary-file evidence now produces a v2 internal package containing the exact
selected version and complete retained chain. Package verification rechecks
the evidence bytes; a missing historical artifact invalidates the package.
An authorized v2 package can now create a signed STATIC v2 publication whose
manifest binds the exact selected primary file and complete version chain.
Independent release and client-delivery approval recheck every retained byte;
the client portal lists the selected file and all historical versions and
serves each through the exact-organization artifact route. Missing historical
bytes invalidate the publication and close all portal reads. v1 STATIC
publications retain their existing signature domain and behavior. The
repository-inclusive encrypted recovery rehearsal now independently restores
a released v2 publication and verifies both primary versions through the
client portal against pre-backup hashes. Corrupting the older retained version
after restore makes the publication unavailable to clients and fails recovery
verification; repairing it restores integrity. Pre-backup verification of
signed publication artifacts now runs before media capture: the rehearsal
corrupts the older retained version in the source stack, confirms the backup
is refused without a final or partial recovery set, repairs it, and verifies
the publication sweep again. The final authority handoff remains open.
The supported recovery fixture now also carries a separate Git-only document
with two native primary-file versions. Its editable bundle verifies the
repository-document owner and both exact retained bytes; an independently
restored, released STATIC v2 publication exposes both versions through the
authorized client portal with pre-backup hashes. This validates native primary
history across recovery, not a legacy document authority transition.
The backup and restore rehearsal now also corrupts an older retained version
of the Git-only publication in each disposable stack. Backup refuses the
damaged signed record without leaving a recovery set, and restored portal
routes and the publication verifier deny it until repair. This establishes
the native-owner failure path, not content-authority cutover.
The clean-install rehearsal now creates a Git-only document and managed file
and checks exact owner fields and retained bytes. The PostgreSQL upgrade test
now checks that legacy file identity survives the owner migration and that an
upgraded installation can create and read a Git-only file. These are install
and upgrade custody proofs; they do not switch document authority.

[ADR 0114](../docs/adr/0114-stable-managed-file-content-ownership.md) selects
the existing attachment table for this transition because signed publication
evidence already references its stable file IDs. The first
expand/backfill slice adds nullable Workspace/content UUID ownership, dual-writes
it for legacy uploads, and rejects mismatched legacy owners in PostgreSQL.
Existing file IDs, checksums, and mandatory legacy `Document` links remain
unchanged. Git-only ownership is not enabled by this slice.
The following custody-shape slice made the legacy link optional only for an
ordinary attachment with an accepted-and-indexed Git document owner in the
same Workspace. It also keeps the owner immutable and excludes native primary
versions. A subsequent API upload slice checks the exact accepted/indexed Git
document and Workspace under a database lock, then stores an ordinary scanned
file with the stable owner. A read/download slice now resolves only exact-owner
native links, retains legacy URLs for copied documents, and fails closed on
missing or changed bytes. The repository editor now lets staff upload to a
saved, indexed Git document and inserts the returned private-file link into
the unsaved Markdown draft for explicit saving; denied uploads do not change
the draft. A successful upload whose draft link is later discarded leaves a
retained but unlinked file. The repository editor can now list scoped native
files and archive an unlinked upload only while the accepted/indexed Git head
is the same commit recorded at upload and no later accepted commit exists. The
mutation rechecks exact ownership,
current Markdown references, and commit identity under the repository lock;
later commits and older uploads without a recorded commit fail closed. Archive
also verifies the retained bytes before changing the record; missing or altered
bytes refuse the mutation. A successful archive removes the active link but
deliberately retains bytes for recovery. Historical
reference reconciliation and physical retention policy remain open, as do
publication, recovery, and authority-handoff gates.
The staff Files register now also discovers active Git-owned ordinary files
at an exact, current Workspace/document index and links to their repository
editor and private download. This is file discovery, not an authority switch.

- [x] Give a repository-native document a stable managed-file owner independent
  of the rebuildable content index, while preserving existing legacy file IDs,
  clean-only storage and retained primary-file history.
- [x] Enforce exact tenant/Workspace/content ownership in database guards, RLS,
  upload, archive, read and download paths; prove sibling and cross-tenant
  denial and fail closed on missing or changed retained bytes.
- [x] Resolve authorized file links in repository reads and editable exports,
  and snapshot exact file identities and bytes into publication evidence and
  client delivery without requiring a legacy body row.
- [x] Include the new ownership state and bytes in fresh-install, upgrade,
  backup/restore and corrupt-file rehearsals before allowing handoff.
- [ ] Only then add an explicit per-document authority transition with legacy
  write retirement, full review/template/key/file/publication parity, and
  demonstrated rollback. The existing read-only migration status must not
  silently promote a document.

[Proposed ADR 0115](../docs/adr/0115-explicit-per-document-git-authority-handoff.md)
records the reviewed handoff design: an explicit exact-Workspace authority
state, centralized read/write routing, retained PostgreSQL workflow history,
and a verified reverse projection before rollback. Promotion and recovery
instructions stay in internal operator guidance for this single-operator
deployment; no end-user authority controls or public migration procedure are
required. It is proposed, not an implemented transition or permission to clear
this checklist item.

The next bounded #105 implementation adds a shared reversible-shape comparison
at Git acceptance and rollback, with runtime-role rejection of structural edits
and an expanded edited-document recovery fixture. See
[implementation and evidence](migrations/reversible-handoff-implementation.md).
This does not clear the broader authority checklist or authorize production
copy/promotion. Fresh release validation and a concrete production plan remain
required before the first operator handoff.

The first production handoff exposed a mixed-authority browse regression:
empty search omitted remaining legacy documents although text search found
them. The bounded #105 correction and Docker reproduction are tracked in
[mixed-authority document listing](migrations/mixed-authority-document-list.md).
This does not change publication-bearing document eligibility.

The checked custody gate passed the isolated fresh-install rehearsal, the
PostgreSQL owner-upgrade test, and the supported repository-inclusive,
network-isolated backup/restore rehearsal. The latter restored native and
legacy files plus a released Git-backed publication and refused missing or
corrupted retained bytes. It does not establish the remaining authority gates.
The checked ownership gate passed the content-authoring/read/RLS suite and
database owner-guard tests. Its request cases include MFA-enabled cross-tenant
and sibling denial; archive refuses missing or altered bytes without changing
the file record. This alone does not establish whole-document publication or
legacy-write parity.
The checked file-parity gate passed repository read and editable-bundle tests
plus the composition/publication suite. Its native case proves there is no
legacy `Document` row, ties the signed artifact to the exact Git-owned file
record and checksum, and verifies the retained file through client delivery.
Template, review, key and whole-document authority parity remain separate.

Legacy review requests now retain a SHA-256 of their resolved Markdown, and a
review decision refuses a different current digest. Ordinary edits clear that
pin along with review state. This is a legacy-workflow foundation only: the
future handoff must additionally bind review evidence to the accepted Git
commit and relevant portable metadata before Git-authoritative review is safe.

Authority now has a durable exact-Workspace/content-UUID record separate from
the rebuildable content index. Existing legacy documents are backfilled as
legacy-authoritative; repository-only documents are recorded as
repository-authoritative when indexed; reindexing preserves either state. The
database rejects identity changes, deletion, scope mismatches, and authority
changes outside the future transition service. This records current ownership
but does not implement promotion, legacy-write retirement, or rollback.
Legacy content mutation services now consult this durable state and reject
body edits, semantic restructuring, shared-source edits, placement changes,
and template rollouts when the target document is repository-authoritative.
This is a fail-safe for a future transition, not yet the complete write
retirement gate: read routing, metadata parity, transaction-level enforcement,
promotion, and verified rollback remain open.
The Git content detail/export reader now refuses repository-authoritative
documents while the accepted Git head and indexed projection differ. Its
attachment download already had the same freshness gate; migration parity
reports treat this state as an unavailable read projection. This prevents a
stale indexed copy from being presented as authoritative, but the main legacy
document screen still needs to route its reads and render Git composition.

The read-only legacy migration status names additional handoff blockers when a
document retains a template or enrollment, primary-file history, or review
decisions. Field-key values and permissions remain PostgreSQL-authoritative;
portable references and their rendered projection are verified as part of the
content-copy/read-projection checks rather than treated as data that must move
to Git. These diagnostics are not proof of whole-document parity or an
authority transition.

First foundation (implemented, not the exit condition): an internal source
freezer re-reads the exact accepted Git snapshot, recomputes the audience
composition, compares it with the indexed projection, and records root and
included fragment commit/path/blob identities. Missing historical objects,
index lag and projection drift fail closed. A second foundation holds the
accepted Git head and database row stable through evidence retention, including
inside request transactions. A third foundation signs the exact source proof
and composed Markdown into a separate append-only, exact-Workspace record that
verifies without live Git. It is not a distributable STATIC publication: the
legacy publisher remains authoritative, and approval, final artifacts, file/export/
portal parity and repository-inclusive recovery remain in this milestone.
An additional internal readiness gate blocks retention when the selected
audience composition is empty, has required-topic gaps, or contains dynamic
files, keys, entity cards, images, unsupported TekDocs links or Mermaid output
that has not been frozen. The signed manifest records only versioned,
value-free finding codes; this does not substitute for artifact packaging.
Subsequent internal evidence now retains managed attachment bytes, entity
display cards, frozen field-key values, sanitized HTML and a private PDF
projection. These verify offline against signed inputs but are not yet
approved or distributed as STATIC publications. Historical artifact integrity
is based on signed retained bytes and checksums; current-renderer reproduction
is a diagnostic rather than an upgrade-sensitive validity gate. A staff-only,
MFA-gated API now retains and lists scoped evidence summaries for review; it
does not approve publications or distribute artifacts. A separate approver-only
read verifies the retained evidence before returning exact canonical Markdown;
it does not expose frozen key values or downloadable files.
Managed-file references in repository Markdown use the attachment's public
Entity ID. Retention now resolves that ID to the exact legacy or Git document
owner and Workspace, freezes the verified bytes, and verifies the same ID on
staff review and client delivery. Earlier evidence that used the attachment
record ID remains verifiable; neither spelling bypasses ownership, scanner,
or checksum checks.
The internal path now requires independent evidence review, package creation,
authorization, and a signed repository STATIC record before an MFA-enabled
approver can release it. Release and withdrawal are append-only exact-Workspace
decisions. A replacement must be independently signed and authorized and name
the one active predecessor for the same document and audience; PostgreSQL
serializes the decision and the predecessor remains verifiable as superseded
history even if the replacement is withdrawn. This is not client delivery:
repository portal routes, notifications, and legacy authority handoff remain
separate exit gates.
A separate append-only client-delivery authorization is the next gate after an
active internal release. It rechecks the signed retained chain and current
client-visible entity references; it is ineffective after withdrawal,
supersession, artifact corruption, or a reference-visibility change. It does
not itself add a portal read or download path.
The first client delivery path adds bounded, exact-organization portal API
listing and detail reads plus a checked PDF download. Its attachment extension
lists signed retained-file descriptors in detail and permits only exact-evidence
bytes through a forced, private download after a second returned-byte check.
Every request rechecks current delivery authorization, signed retained artifacts,
and referenced entity visibility; it does not re-render live Git. The existing
portal UI, notifications, exports, and authority handoff remain separate work.
The client portal now has a separate New publications view for the authorized
repository list, retained HTML, PDF and attachment links. It preserves direct
URLs, paging, empty/retry states and server-side revocation. Legacy Documents
stays on its existing path until the authority handoff is independently proven;
notification, export and recovery parity were separate work at this point.
The portal Documents page now also shows the independently paged repository
publication list beside legacy documents, with separate loading and retry
states. Selecting one still opens its existing repository publication route;
this is a discovery improvement, not a merged publication authority or
permission bypass.
Repository delivery authorization now queues a value-minimized publication notice
for the exact organization. Supersession and withdrawal queue a generic
access-change notice only when the predecessor had client-delivery authorization.
The portal inbox opens an available repository publication directly; inbox and
email delivery recheck current authorization and suppress stale availability
after access is revoked. These internal notification topics are not outbound
webhook subscriptions. Export parity, repository-inclusive recovery and the
legacy authority handoff remain open.

### `0.9.8` — version 1 acceptance

- Complete transferred responsive Documentation/Files work and issue #60
  interface review against the new authoring model.
- Complete issue #39 maintainer-led installation, onboarding, daily-work and
  recovery acceptance against the migrated system. External pilots are not a
  release requirement (maintainer decision, October 20, 2026).
- Run issue #38 commit-matched automated security review and disposition all
  Critical and untriaged High findings.
- Complete maintained-browser, keyboard, screen-reader, zoom, performance,
  DAST, production-image, upgrade, backup and recovery evidence.
- Reconcile Wiki, OpenAPI, product contract, roadmap, release notes and known
  risks.

Local gate composition follow-up and its verification status are recorded in
[release-gate composition](releases/0.9.8-release-gate-composition.md).

External validation scope decision — October 20, 2026: the maintainer explicitly
removed external pilots because no independent operators are available. Do not
require three pilots, two independent restores, recruitment, or an external pilot
report, and do not describe these activities as performed. This is removal from
the release scope, not an automatic post-1.0 commitment. Independent operator
usability and recovery validation remain unverified. Fresh-install, supported
upgrade, isolated recovery, authorization/security, maintained-browser and
applicable maintainer acceptance requirements remain in force.

Exit condition: a frozen candidate satisfies the 1.0 release record.

### `1.0.0` — contract freeze

`1.0.0` declares the supported repository/frontmatter schema, Git-backed
revision behavior, content graph, authorization boundaries, upgrade path and
recovery process stable for the 1.x line. It does not imply a commercial
release, hosted service, external certification or independent security audit.

## Current milestone reconciliation

| Current issue(s) | Disposition |
| --- | --- |
| #30 structured topics | Existing guided-authoring behavior is foundation; frontmatter/schema/index integration moves to `0.9.2`, authoring parity to `0.9.5`. |
| #31 publication preflight | Parser/link validation moves to `0.9.2`; Git-object dependency freezing and final publication evidence move to `0.9.7`. |
| #32 taxonomy governance | Taxonomy definitions remain database canonical; file selections and projections move to `0.9.2` and migration to `0.9.6`. |
| #33 invoice boundary | Complete in `0.9.0`: privileged void-before-delivery, separately numbered immutable credit notes, supported recovery and the composed repository gate. It is independent of the document persistence change. |
| #38 security assurance | Final candidate work in `0.9.8`; focused security tests recur in every slice. |
| #39 operator acceptance | Maintainer-led acceptance against the final content model. External pilots and independent-restore participant counts were removed by explicit maintainer decision October 20, 2026; no recruitment obligation is deferred to 1.x. |
| #40 hotspot decomposition | Preserve completed seams; replace remaining old-document model extraction with repository, parser, graph-index and storage-adapter boundaries in `0.9.1`–`0.9.6`. |
| #60 interface review | Final review in `0.9.8`; do not complete the Documentation review against an interface scheduled for replacement. |
| #75–#76 recurring invoices | Evidence reconciliation and reproduced gaps in `0.9.0`. |
| #77–#81, #83–#84 | Close or explicitly transfer remaining non-document responsive acceptance in `0.9.0`. |
| #82 Documentation/Files | Superseded as an implementation plan by `0.9.4`–`0.9.8`; preserve its interaction and accessibility acceptance criteria. |
| #85 final responsive acceptance | Rebased onto `0.9.8`. |
| #86 collection APIs | Finish non-document summaries in `0.9.0`; document queries use the derived index in `0.9.4`. |
| #87 preferences | Close foundation evidence in `0.9.0`; content-graph views must consume the established preference contract where applicable. |
| #88 navigation/draft protection | Close shared foundation evidence in `0.9.0`; managed Git conflict and draft behavior extends it in `0.9.5`. |

## Existing backlog reconciliation

### Folded into version 1 architecture

| Backlog | Disposition |
| --- | --- |
| #42 conditional content profiles | Preserve existing audience behavior in `0.9.3`; multi-dimensional profiles remain a post-1.0 extension. |
| #43 hierarchical document keys | Preserve current key bindings in migration and publication; broader hierarchical scope is post-1.0. |
| #44 entity-linked diagrams/topology | The authorized content/entity graph foundation moves into `0.9.2`/`0.9.4`; additional diagram families remain post-1.0. |
| TD-BACKLOG-MSP-001 / #67 | First value slice after the graph foundation: build the client operational brief as a saved authorized content-graph view. Target 1.1 unless explicitly promoted without delaying 1.0. |
| TD-BACKLOG-MSP-002 / #68 | Define procedures as versioned documents/fragments and runs against exact Git objects. Target after 1.0 unless needed as a final operator-acceptance fixture. |
| TD-BACKLOG-MSP-003 / #69 | Build the portfolio overview from permission-filtered derived signals after 1.0. |
| TD-BACKLOG-MSP-004 / #70 | Reuse entity/content relationships for the business-service catalog after 1.0. |
| TD-BACKLOG-MSP-005 / #71 | Reconsider as Git-backed correction proposals or review branches after managed authoring is stable. |
| TD-BACKLOG-MSP-008 / #74 | Reuse exact Git revisions and STATIC packaging after `0.9.7`; remains post-1.0 unless explicitly promoted. |

### Retained after 1.0 without architectural duplication

- TD-BACKLOG-MSP-006/#72 flexible record layouts and
  TD-BACKLOG-MSP-007/#73 onboarding/offboarding remain application workflow
  work, not Markdown persistence work.
- #21 host-side production updates remains deployment work.
- #45–#58 remain optional external connector/system-of-action work. They may
  project links into the content graph but do not expand the 1.0 canonical
  storage scope.
- #61–#62 remain optional Mermaid authoring/catalog improvements.
- Payment allocation and quotes remain outside the 1.0 invoice boundary.
- Expanded conditional-content profiles, hierarchical key scopes, remote Git
  collaboration, pull-request authoring and bidirectional provider writeback
  remain post-1.0 unless separately promoted with bounded acceptance criteria.
- **Runtime-role arbitrary-SQL resistance (`TD-RISK-073`):** prioritized for
  1.x, not a `0.9.8` blocker. The 1.0 threat boundary trusts the application
  runtime database role; transaction-local custom settings and forced RLS are
  not claimed to resist hostile SQL under that role. Design a least-privilege
  database boundary that prevents forged scope and direct authority changes,
  then test it using the actual runtime credentials.
- **Synced-block-style reuse interaction:** carry forward as an interface
  backlog item for the `0.9.3`–`0.9.5` Git-backed authoring experience, with final
  acceptance during the `0.9.8` interface review. Present reusable fragments as
  visibly shared content in place, show the canonical source and where-used
  locations, disclose which live placements an edit will update, and make
  “edit everywhere,” “keep this version,” and “make an independent copy” clear
  actions. Preserve live, pinned, audience, authorization, conflict-preview and
  detach semantics; this is an interaction direction, not a second persistence
  model or a commitment to match Notion pixel for pixel. Validate it in an early
  usability check and refine against the Git-backed graph before final review.
- The accepted remote-Git follow-on in #107 is one optional connection and private
  repository per organization workspace. It supports local-only, MSP-owned and
  organization-owned custody; a single all-organizations remote is prohibited.

## First implementation slice

The first code slice after `0.9.0` closeout is `0.9.1` repository foundation,
not parser or UI work. Its acceptance fixture should create an MSP workspace and
two organization workspaces, prove separate repository roots and runtime ownership,
make deterministic commits, deny cross-workspace access, survive container
recreation, and restore from the supported encrypted backup without any remote
Git service.

### Promoted document reader identity follow-up

The 0.9.14 production smoke found that Documentation passed the public entity
UUID to a Git route expecting the separate content UUID. Track correction and
Docker reproduction in [promoted reader identity](migrations/promoted-document-reader-identity.md).
This follow-up changes neither authority state nor migration eligibility.

### Publication-bearing migration evidence follow-up

A read-only production assessment found one simple internal-publication case
with intact signed history and retained PDF custody. The bounded #105/#106
implementation adds retained-history diagnostics while preserving publication
import/promotion blockers. See [assessment and implementation](migrations/publication-bearing-document-assessment.md).
Post-promotion publishing, control history, rollback and recovery parity remain
open; a verified history does not close the broader authority gate.

### Bounded internal publication after promotion

The local #105/#106 slice supports signed internal snapshots from pinned Git
content of an already-promoted simple guide and preserves verified v5 history
through rollback. See [lifecycle implementation](migrations/internal-git-publication-lifecycle.md).
Hosted validation for that preceding slice passed at `bef8c90`; see its
[CI closeout](releases/2026-10-26-publication-ci-follow-up.md). Broader shapes,
client delivery and interface integration remain open. Legacy-history migration
is the subsequent slice below and needs its own source-matched validation.

### Publication-bearing ordinary migration — October 27, 2026

The next bounded #105/#106 implementation permits existing verified internal,
permanent publication history on a simple single-owned-fragment document.
Import previews bind the retained-history fingerprint; promotion and rollback
recheck signatures/PDF custody and preserve the original immutable records.
New Git snapshots may supersede legacy snapshots, and verified mixed history
supports rollback/re-promotion. Existing authorization/MFA, review, source parity
and unsupported-shape gates remain. See the [implementation and validation
record](migrations/publication-history-migration.md). This local slice does not
claim a new release, production migration, interface parity or broad 1.0 acceptance.

### Promoted-document publication interface — October 27, 2026

The bounded #106 [publication interface slice](migrations/git-publication-interface.md)
connects the supported internal/permanent workflow to Documentation: Git-aware
readiness, publishing, correction, withdrawal, retained legacy/Git history and
PDF downloads. Browser coverage exercises responsive operation and safe failures;
API coverage verifies source, permissions and retained signed/PDF bytes. Broader
files/templates/keys, client delivery, release and production migration remain open.

### Real migrated-publication acceptance and 0.9.16

The [0.9.16 candidate](releases/0.9.16-candidate.md) adds an unmocked browser
journey through an actually migrated document under the constrained database
role. It verifies legacy and Git corrections, withdrawal, retained PDF bytes,
read-only/anonymous boundaries, filtered publication links and operator
rollback/re-promotion. The filtered-link reproduction corrected the interface's
dependency on the visible collection. This does not close broader managed-file,
template, key/reference or client-delivery parity, or final 1.0 acceptance.

The [0.9.16 publication closeout](releases/0.9.16-operational-closeout.md) records
successful exact-source CI at `0ebb981`, all four published images, eight verified
attestations and atomic application/updater-receipt tags. Hosted upgrade/recovery
and the real publication journey pass. Production deployment and live document
migration remain separate operator actions.

### File-backed publication migration — October 28, 2026

The next bounded #105/#106 [file-backed slice](migrations/file-backed-publication-migration.md)
supports existing managed attachments and complete primary-file version chains
on the already supported single-owned-fragment internal/permanent shape. New
signed v6 snapshots retain every file plus the PDF; existing signed history and
private file ownership remain unchanged. Rollback preserves Git body edits and
subsequent uploads, with missing/foreign file links refused before acceptance.
The expanded live browser and recovery fixtures check exact retained bytes.
Templates, key/entity dependencies, diagrams, client delivery, broader structural
editing and final 1.0 acceptance remain open. Version stays 0.9.16; deployment
and live document migration require separate authorization.

### Shared-block publication migration — October 29, 2026

The bounded #105/#106 [shared-block slice](migrations/shared-block-publication-migration.md)
adds same-Workspace live and pinned leaf references, explicit atomic live groups,
signed v7 publications and collective owner-preserving rollback. It extends the
existing managed-file boundary without rewriting earlier signatures or PDFs.
Templates, repeated Block occurrences, cross-Workspace reuse, dynamic dependencies
and client delivery remain open. This does not close #105/#106 or declare 1.0
acceptance, a new release or a production migration.

### Template source/enrollment migration — October 31, 2026

The bounded #105/#106 [template cohort slice](migrations/template-enrollment-migration.md)
migrates approved MSP sources and enrolled client documents together, preserving
copy/live/pinned behavior, local edits, complete supported file versions and signed
publications/PDFs. Reviewed creation, updates, detach, grouped rollback and encrypted
recovery are validated on runtime `4bb6bdd` by complete Build, CodeQL and Extended
checks. ADR 0116 records the enrollment-specific library boundary. General
cross-Workspace reuse, key/entity-dependent sections, repeated Block occurrences,
client delivery and final 1.0 acceptance remain separate. Version remains 0.9.16;
production deployment and live-data migration require separate authorization.


### Field-key/entity publication migration — October 31, 2026

The bounded #105/#106 [addressed-document slice](migrations/key-entity-publication-migration.md)
adds exact-Workspace field keys and typed record mentions, frozen STATIC v9
publications, readable current-Git key reports and binding configuration guards.
Source review, local validation and exact-source Build/CodeQL/Extended checks
passed at `6ce9519`. Existing signatures/PDFs and file versions survived rollback
and encrypted recovery. Content keys, foreign record
references, diagrams, client delivery and final 1.0 acceptance remain separate.
Version remains 0.9.16; no release or production migration is authorized here.

### Content-key publication migration — October 31, 2026

The maintainer's scope reply explicitly includes content-key block substitution
in the next [#105/#106 continuation](migrations/content-key-publication-migration.md).
Prepare exact-Workspace nested dependency migration, collective handoff/rollback,
current Git reads and frozen STATIC v10 substitution proof, retaining signed
publications, PDFs and managed-file versions. Both source-review axes passed,
as did 496 combined Docker cases, 65 focused content cases and three real-browser
journeys with server-side custody/rollback verification. Exact runtime `781f1ad`
passed Build, CodeQL and Extended validation, including fifteen database groups,
89% coverage, fresh/0.8.46 migration and independent encrypted recovery. The
bounded slice is complete; its record links the receipts. General
cross-Workspace reuse, diagrams, client delivery and final 1.0 acceptance remain
separate. No release or production change is claimed.


### Diagram-bearing publication migration — October 31, 2026

The maintainer authorized the [next #105/#106 slice](migrations/diagram-publication-migration.md)
to preserve canonical Mermaid source revisions, signed graphic/PDF history and
file versions through Git migration, publication, rollback and recovery. The
bounded implementation uses STATIC v11 over existing content certificates;
both source-review axes and local Docker/browser validation passed. Exact runtime
`5b7a9314` passed Build, CodeQL and Extended validation, including sixteen database
groups, 33 diagram cases, 89% coverage, fresh/0.8.46 migration and independent
encrypted recovery. The bounded slice is complete; its record links the receipts. General
cross-Workspace reuse, client delivery and final 1.0 acceptance remain separate.
Version remains 0.9.16; no release or production migration is claimed.

### Monitored-source migration — October 31, 2026

The maintainer authorized the [monitored-source #105/#106 continuation](migrations/monitored-source-publication-migration.md)
to retain source settings, observation history, local edits, signed publications,
PDFs and every file version. The bounded implementation preserves SQL workflow
custody and adds reviewed Git apply and local-edit refusal in the promoted reader.
Both source-review axes and five live browser/server journeys passed. Local
validation passed 656 combined Docker cases, 34 final source/transport cases and
793 frontend cases. Runtime `6c3824c6` passed Build and CodeQL, all seventeen database
groups, 33 monitored cases, 89% backend coverage and five live publication journeys.
Hosted fresh/0.8.46 migration and exact encrypted recovery passed. Extended attempt
2 passed after an unchanged mobile Chromium retry following an infrastructure failure.
The bounded slice is complete. The slice record preserves the original failure and receipt attempt boundaries. This does
not close #105/#106 or aggregate 1.0 acceptance.
Version remains 0.9.16; no release or production migration is claimed.


### Repeated shared occurrences after 0.9.18

The maintainer authorized the [#105/#106 continuation](migrations/repeated-shared-block-migration.md)
for repeated shared leaves and different pins. It preserves ordered occurrence
proof, signed history, PDFs and file versions with rollback/recovery validation.
Local runtime/browser validation and both source-review axes passed; exact-source
hosted upgrade/recovery gates remain mandatory. This continuation does not expand general
cross-Workspace reuse or arbitrary owned structural authoring, freeze 1.x, or
authorize production migration. Version remains 0.9.18.
