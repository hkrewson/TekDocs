import { StrictMode, type ReactElement } from 'react'
import { ApplicationRouter } from '../navigation/ApplicationRouter'
import { act, render as testingRender, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, vi } from 'vitest'
import { browserRepositoryClient } from './repositoryApi'

let restoreNativeCatalog: () => void
beforeEach(() => {
  const catalog = vi.spyOn(browserRepositoryClient, 'templates').mockResolvedValue({ results: [], count: 0, page: 1, page_size: 25, has_more: false })
  restoreNativeCatalog = () => { catalog.mockRestore() }
})
afterEach(() => { restoreNativeCatalog() })

vi.mock('../editor/EditorSpike', () => ({
  EditorSpike: ({ initialMarkdown, onMarkdownChange }: { initialMarkdown: string; onMarkdownChange: (value: string) => void }) => <textarea aria-label="Document Markdown" defaultValue={initialMarkdown} onChange={(event) => onMarkdownChange(event.target.value)} />,
}))

import { Documentation } from './Documentation'
import { RevisionConflictError } from './api'
import type { DocumentInput, DocumentRecord, DocumentUpdateInput, DocumentsClient } from './api'
import type { WorkspaceClient, WorkspaceContext } from '../workspaces/api'

function render(ui: ReactElement) { return testingRender(<ApplicationRouter>{ui}</ApplicationRouter>) }

const primaryPlacement = { id: 'placement-1', parent_id: null, block_id: 'block-1', block_name: 'Firewall standard — content', block_kind: 'rich_text' as const, position: 0, depth: 0, resolution_mode: 'live' as const, audience_profile: 'shared' as const, pinned_revision_id: null, resolved_revision_id: 'revision-1', resolved_revision_number: 1, resolved_checksum: 'abc123', resolved_markdown: '# Firewall', resolved_html: '<h1>Firewall</h1>', is_primary: true }
const document: DocumentRecord = { id: 'doc-1', title: 'Firewall standard', owner_kind: 'msp', owner_organization_id: null, owner_organization_name: null, is_reference: false, category: 'policy', is_template: false, library_visible: false, template_enrollment_id: null, template_applied_revision_id: null, template_source_id: null, collection: 'Security standards', tags: ['firewall'], owner_id: null, owner_name: null, review_due_on: null, review_state: 'unreviewed', review_requested_by_id: null, review_requested_by_name: null, review_requested_at: null, reviewer_id: null, reviewer_name: null, review_decided_at: null, last_reviewed_by_id: null, last_reviewed_by_name: null, last_reviewed_at: null, review_note: '', health_status: 'unowned', attachments: [], attachment_count: 0, primary_file: null, primary_file_versions: [], publications: [], publication_count: 0, markdown: '# Firewall', block_id: 'block-1', current_revision_id: 'revision-1', revision_number: 1, checksum: 'abc123', resolved_markdown: '# Firewall\n', placements: [primaryPlacement], placement_count: 1, created_at: '2026-08-09T00:00:00Z', updated_at: '2026-08-09T00:00:00Z' }
const sourceDocument: DocumentRecord = { ...document, id: 'doc-source', title: 'Shared checklist', block_id: 'block-source', current_revision_id: 'revision-source', placements: [{ ...primaryPlacement, id: 'placement-source', block_id: 'block-source', block_name: 'Shared checklist — content', resolved_revision_id: 'revision-source' }] }

function clients() {
  const getDocument = vi.fn().mockResolvedValue(document)
  const createDocument = vi.fn((_scope: object, input: DocumentInput) => Promise.resolve({ ...document, ...input, id: 'doc-2' }))
  const updateDocument = vi.fn((_scope: object, _id: string, input: DocumentUpdateInput) => Promise.resolve({ ...document, ...input, current_revision_id: 'revision-2', revision_number: 2 }))
  const restructurePreview = { eligible: true, base_revision_id: 'revision-1', base_checksum: 'abc123', section_count: 2, sections: [{ position: 0, kind: 'heading' as const, name: 'Firewall standard — Firewall', markdown: '# Firewall', checksum: 'section-1' }, { position: 1, kind: 'rich_text' as const, name: 'Firewall standard — Require MFA', markdown: 'Require MFA.', checksum: 'section-2' }], blockers: [], warnings: [], dependencies: { publication_count: 0, attachment_count: 0, template_managed: false, remote_managed: false, shared_placement_count: 0 } }
  const restructuredDocument = { ...document, markdown: '# Firewall', resolved_markdown: '# Firewall\n\nRequire MFA.\n', placements: [primaryPlacement, { ...primaryPlacement, id: 'placement-2', block_id: 'block-2', block_name: 'Firewall standard — Require MFA', resolved_revision_id: 'revision-section-2', resolved_markdown: 'Require MFA.', resolved_html: '<p>Require MFA.</p>', position: 1, is_primary: false }], placement_count: 2 }
  const previewRestructure = vi.fn().mockResolvedValue(restructurePreview)
  const applyRestructure = vi.fn().mockResolvedValue({ status: 'restructured', section_count: 2, document: restructuredDocument })
  const addReference = vi.fn(() => Promise.resolve())
  const keyBinding = {
    id: 'binding-1',
    name: 'subject',
    target_entity_id: 'entity-1',
    target_display_name: 'Edge firewall',
    target_entity_type: 'client_asset',
    addressable_fields: ['name', 'serial_number'],
    also_bound_by: [{ id: 'doc-2', title: 'Escalation guide' }],
    created_at: '2026-08-15T00:00:00Z',
  }
  const listKeyBindings = vi.fn().mockResolvedValue({ results: [keyBinding], count: 1, addressable_entity_types: ['client_asset', 'network_device'] })
  const declareKeyBinding = vi.fn().mockResolvedValue(keyBinding)
  const archiveKeyBinding = vi.fn(() => Promise.resolve())
  const browseKeyBindings = vi.fn().mockResolvedValue({
    results: [{ id: 'binding-1', name: 'subject', document_id: 'doc-1', document_title: 'Firewall standard', target_entity_id: 'entity-1', target_display_name: 'Edge firewall', target_entity_type: 'client_asset' }],
    count: 1,
    has_more: false,
  })
  const listDocumentKeys = vi.fn().mockResolvedValue({
    results: [{ expression: 'subject.serial_number', state: 'unresolvable', label: 'Serial number', reason: 'empty' }],
    count: 1,
    unresolved_count: 1,
  })
  const reusedPlacement = { ...sourceDocument.placements[0], id: 'placement-reused', is_primary: false }
  const composed = { ...document, resolved_markdown: '# Firewall\n\nShared content\n', placements: [primaryPlacement, reusedPlacement], placement_count: 2 }
  const addPlacement = vi.fn(() => Promise.resolve(composed))
  const updatePlacement = vi.fn(() => Promise.resolve({ ...composed, placements: [primaryPlacement, { ...reusedPlacement, resolution_mode: 'pinned' as const, pinned_revision_id: 'revision-source' }] }))
  const removePlacement = vi.fn(() => Promise.resolve(document))
  const getReuseImpact = vi.fn().mockResolvedValue({ block_id: 'block-1', block_name: 'Firewall standard — content', revision_id: 'revision-1', revision_number: 1, checksum: 'abc123', markdown: '# Firewall', audiences: [], live_audience_count: 1, pinned_audience_count: 0, can_edit_shared: true, can_detach: false, requires_mfa: true, truncated: false })
  const updateSharedBlock = vi.fn().mockResolvedValue(document)
  const detachPlacement = vi.fn().mockResolvedValue(document)
  const searchMentionEntities = vi.fn().mockResolvedValue({
    results: [{ id: 'entity-1', display_name: 'Router A', entity_type: 'client_asset', workspace_label: 'Acme Dental' }],
    count: 1,
    has_more: false,
  })
  const searchBlockLibrary = vi.fn().mockResolvedValue({ results: [], count: 0 })
  const instantiateTemplate = vi.fn().mockResolvedValue({ ...document, id: 'doc-from-template', title: 'New from Firewall standard', is_template: false })
  const importMarkdown = vi.fn().mockResolvedValue({ ...document, id: 'doc-imported', title: 'imported', category: 'general' })
  const uploadAttachment = vi.fn().mockResolvedValue({ id: 'attachment-1', filename: 'notes.txt', media_type: 'text/plain', size: 5, checksum: 'checksum', scan_status: 'clean', scan_engine: 'test-scanner', scanned_at: '2026-08-09T00:00:00Z', created_at: '2026-08-09T00:00:00Z' })
  const primaryFile = { id: 'primary-1', filename: 'runbook.txt', media_type: 'text/plain', size: 512, checksum: 'p'.repeat(64), scan_status: 'clean' as const, scan_engine: 'test-scanner', scanned_at: '2026-08-09T00:00:00Z', created_at: '2026-08-09T00:00:00Z', version_number: 1, replaces_id: null, is_current: true }
  const createFileBacked = vi.fn((_scope: object, input: { title: string; notes: string; category: string; file: File }) => Promise.resolve({ ...document, id: 'doc-file', title: input.title, markdown: input.notes, category: input.category as DocumentRecord['category'], primary_file: primaryFile, primary_file_versions: [primaryFile] }))
  const replacePrimaryFile = vi.fn().mockResolvedValue({ ...primaryFile, id: 'primary-2', filename: 'firewall-v2.pdf', version_number: 2, replaces_id: 'primary-1' })
  const archiveAttachment = vi.fn().mockResolvedValue(undefined)
  const publication = { id: 'publication-1', source_document_id: 'doc-1', title: 'Firewall standard', category: 'policy' as const, reason: 'Approved for operations', audience: 'msp_internal' as const, retention: 'permanent' as const, retention_review_on: null, lifecycle_state: 'published' as const, supersedes_id: null, superseded_by_id: null, control_events: [{ id: 'event-1', action: 'submitted' as const, reason: 'Approved for operations', actor: 'Primary Owner', occurred_at: '2026-08-09T01:00:00Z' }, { id: 'event-2', action: 'approved' as const, reason: 'Approved for MSP-internal distribution at publication time.', actor: 'Primary Owner', occurred_at: '2026-08-09T01:00:00Z' }], audience_projections: [{ audience: 'msp_staff' as const, available: true, state: 'retained' }, { audience: 'client_portal' as const, available: false, state: 'not_intended' }], artifacts: [{ id: 'pdf-1', kind: 'pdf' as const, filename: 'firewall-static.pdf', media_type: 'application/pdf', size: 1200, checksum: 'c'.repeat(64), source_attachment_id: null }], content_digest: 'a'.repeat(64), signature_algorithm: 'Ed25519' as const, signature: 'signature', public_key: 'public-key', key_fingerprint: 'b'.repeat(64), published_by: 'Primary Owner', published_at: '2026-08-09T01:00:00Z', verification: { valid: true, digest_valid: true, signature_valid: true, key_fingerprint_valid: true }, canonical_markdown: '# Firewall\n', sanitized_html: '<h1>Firewall</h1>', manifest: { format: 'tekdocs-static-publication/v2' } }
  const publish = vi.fn().mockResolvedValue(publication)
  const preflight = vi.fn().mockResolvedValue({
    version: 'tekdocs-preflight/v1', scope: 'document', scope_id: 'doc-1',
    composition_digest: 'a'.repeat(64), audience: 'msp_internal', valid: true,
    counts: { blocker: 0, warning: 0, info: 0 }, findings: [],
  })
  const policyStarter = '## Purpose\n\n## Scope\n'
  const topicSchemas = vi.fn().mockResolvedValue({
    schema_version: 1,
    topics: [
      { type: 'unstructured' as const, label: 'Unstructured', description: 'Start with a blank document.', schema_version: 1, starter_markdown: '', sections: [] },
      { type: 'policy' as const, label: 'Policy', description: 'Set clear rules.', schema_version: 1, starter_markdown: policyStarter, sections: [{ id: 'purpose', label: 'Purpose', description: 'Why.' }, { id: 'scope', label: 'Scope', description: 'Who and what.' }] },
    ],
  })
  const convertTopic = vi.fn()
    .mockResolvedValueOnce({
      topic_type: 'procedure', topic_schema_version: 1, base_revision_id: 'revision-1',
      original_markdown: '# Firewall', converted_markdown: '## Purpose\n\n# Firewall', findings: [],
    })
    .mockResolvedValueOnce({ ...document, topic_type: 'procedure' as const, topic_schema_version: 1, current_revision_id: 'revision-2', revision_number: 2, markdown: '## Purpose\n\n# Firewall' })
  const approvePublication = vi.fn().mockResolvedValue(publication)
  const withdrawPublication = vi.fn().mockResolvedValue({ ...publication, lifecycle_state: 'withdrawn' as const })
  const getPublication = vi.fn().mockResolvedValue(publication)
  const saveRemoteSource = vi.fn().mockResolvedValue({ id: 'source-1', url: 'https://docs.example.invalid/setup', source_kind: 'auto', enabled: true, check_interval_minutes: 1440, next_check_at: '2026-08-16T00:00:00Z', last_checked_at: null, last_applied_observation_id: null })
  const checkRemoteSource = vi.fn().mockResolvedValue({ id: 'observation-1', state: 'changed', status_code: 200, content_type: 'text/markdown', content_digest: 'a'.repeat(64), error_code: '', fetched_at: '2026-08-15T00:00:00Z', canonical_markdown: '# Setup\n', diff: '+# Setup' })
  const applyRemoteObservation = vi.fn().mockResolvedValue({ id: 'observation-1', state: 'changed', status_code: 200, content_type: 'text/markdown', content_digest: 'a'.repeat(64), error_code: '', fetched_at: '2026-08-15T00:00:00Z', canonical_markdown: '# Setup\n', diff: '+# Setup' })
  const updateOperations = vi.fn().mockResolvedValue({ ...document, owner_id: 'reviewer-1', owner_name: 'Alex Rivera', review_due_on: '2026-09-30', health_status: 'unreviewed' as const })
  const requestReview = vi.fn().mockResolvedValue({ ...document, review_state: 'pending' as const, reviewer_id: 'reviewer-1', reviewer_name: 'Alex Rivera', health_status: 'pending' as const })
  const documents: DocumentsClient = {
    list: vi.fn().mockResolvedValue({ results: [document, sourceDocument], count: 2 }),
    listFiles: vi.fn().mockResolvedValue({ results: [], count: 0, page: 1, page_size: 25, has_more: false }),
    get: getDocument,
    getRepositoryContent: vi.fn().mockResolvedValue({ id: 'doc-1', title: 'Git firewall', kind: 'document', indexed_commit: 'a'.repeat(40), sanitized_html: '<h1>Canonical Git content</h1>', entity_context: [] }),
    create: createDocument,
    createFileBacked,
    update: updateDocument,
    operationsChoices: vi.fn().mockResolvedValue([{ id: 'reviewer-1', display_name: 'Alex Rivera', can_approve: true }]),
    updateOperations,
    requestReview,
    decideReview: vi.fn().mockResolvedValue({ ...document, review_state: 'approved' as const, health_status: 'current' as const }),
    previewRestructure,
    applyRestructure,
    listRevisions: vi.fn().mockResolvedValue({ results: [{ id: 'revision-1', parent_id: null, revision_number: 1, checksum: 'abc123', created_by: 'Primary Owner', created_at: '2026-08-09T00:00:00Z', is_current: true }], count: 1, page: 1, page_size: 50, has_more: false }),
    getRevision: vi.fn().mockResolvedValue({ id: 'revision-1', parent_id: null, revision_number: 1, checksum: 'abc123', created_by: 'Primary Owner', created_at: '2026-08-09T00:00:00Z', is_current: true, markdown: '# Firewall', diff_from_parent: '+# Firewall' }),
    addPlacement,
    updatePlacement,
    removePlacement,
    getReuseImpact,
    updateSharedBlock,
    detachPlacement,
    searchMentionEntities,
    searchBlockLibrary,
    listTemplateLibrary: vi.fn().mockResolvedValue({ results: [], count: 0 }),
    instantiateTemplate,
    previewTemplateRollout: vi.fn().mockResolvedValue({ enrollment_id: 'enrollment-1', applied_revision_id: 'template-revision-1', current_revision: 1, available_revision: 1, up_to_date: true, added: [], changed: [], removed: [], conflicts: [] }),
    applyTemplateRollout: vi.fn().mockResolvedValue({ enrollment_id: 'enrollment-1', applied_revision_id: 'template-revision-1', current_revision: 1, available_revision: 1, up_to_date: true, added: [], changed: [], removed: [], conflicts: [] }),
    getRemoteSource: vi.fn().mockResolvedValue(undefined),
    saveRemoteSource,
    listRemoteObservations: vi.fn().mockResolvedValue({ results: [], count: 0 }),
    checkRemoteSource,
    applyRemoteObservation,
    importMarkdown,
    uploadAttachment,
    replacePrimaryFile,
    archiveAttachment,
    preflight,
    topicSchemas,
    convertTopic,
    publish,
    approvePublication,
    withdrawPublication,
    getPublication,
    publicationMarkdownUrl: (_scope, id, publicationId) => `/documents/${id}/publications/${publicationId}/markdown`,
    publicationManifestUrl: (_scope, id, publicationId) => `/documents/${id}/publications/${publicationId}/manifest`,
    publicationArtifactUrl: (_scope, id, publicationId, artifactId) => `/documents/${id}/publications/${publicationId}/artifacts/${artifactId}/download`,
    publicationExportUrl: (_scope, id, publicationId, format) => `/documents/${id}/publications/${publicationId}/export?export_format=${format}`,
    exportUrl: (_scope, id, format = 'md', attachmentIds = []) => {
      const query = new URLSearchParams({ export_format: format })
      attachmentIds.forEach((attachmentId) => query.append('attachment_ids', attachmentId))
      return `/documents/${id}/export?${query.toString()}`
    },
    attachmentDownloadUrl: (_scope, id, attachmentId) => `/documents/${id}/attachments/${attachmentId}/download`,
    archive: vi.fn().mockResolvedValue(undefined),
    addReference,
    listKeyBindings,
    declareKeyBinding,
    archiveKeyBinding,
    listDocumentKeys,
    browseKeyBindings,
  }
  const workspaces: WorkspaceClient = {
    loadMsp: vi.fn(), loadOrganization: vi.fn(),
    searchOrganizations: vi.fn().mockResolvedValue({ results: [{ id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'] }], page: 1, page_size: 15, has_more: false }),
  }
  return { documents, workspaces, getDocument, createDocument, createFileBacked, replacePrimaryFile, updateDocument, updateOperations, requestReview, previewRestructure, applyRestructure, addReference, addPlacement, updatePlacement, removePlacement, getReuseImpact, updateSharedBlock, detachPlacement, searchMentionEntities, searchBlockLibrary, instantiateTemplate, importMarkdown, uploadAttachment, archiveAttachment, publish, preflight, convertTopic, approvePublication, withdrawPublication, getPublication, saveRemoteSource, checkRemoteSource, applyRemoteObservation, publication, listKeyBindings, declareKeyBinding, archiveKeyBinding, listDocumentKeys, browseKeyBindings, keyBinding }
}

it('consolidates document filters into one keyboard-accessible menu', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const listDocuments = vi.fn().mockResolvedValue({
    results: [document, sourceDocument],
    count: 2,
    collections: [{ value: 'Security standards', count: 1 }],
    tags: [{ value: 'firewall', count: 1 }],
    health: [{ value: 'unowned', count: 1 }],
  })
  documents.list = listDocuments
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  const filterButton = await screen.findByRole('button', { name: 'Filters' })
  expect(screen.queryByRole('dialog', { name: 'Document filters' })).not.toBeInTheDocument()
  await user.click(filterButton)

  const menu = screen.getByRole('dialog', { name: 'Document filters' })
  expect(menu.querySelectorAll('details')).toHaveLength(5)
  expect(within(menu).getByText('Category')).toBeVisible()
  expect(within(menu).getByText('Collection')).toBeVisible()
  expect(within(menu).getByText('Tag')).toBeVisible()
  expect(within(menu).getByText('Health')).toBeVisible()
  expect(within(menu).getByText('Type')).toBeVisible()

  await user.click(within(menu).getByText('Category'))
  await user.click(within(menu).getByRole('radio', { name: 'Policy' }))
  await waitFor(() => expect(listDocuments).toHaveBeenLastCalledWith({}, expect.any(AbortSignal), expect.objectContaining({ category: 'policy' })))
  expect(filterButton).toHaveAccessibleName('Filters (1)')

  await user.click(within(menu).getByRole('button', { name: 'Clear all filters' }))
  await waitFor(() => expect(listDocuments).toHaveBeenLastCalledWith({}, expect.any(AbortSignal), expect.objectContaining({ category: '', collection: '', tag: '', health: '', template: 'all' })))
  expect(filterButton).toHaveAccessibleName('Filters')

  await user.keyboard('{Escape}')
  expect(screen.queryByRole('dialog', { name: 'Document filters' })).not.toBeInTheDocument()
  expect(filterButton).toHaveFocus()
})

it('paginates the library and gives an opened document a focused workspace', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const listDocuments = vi.fn().mockResolvedValue({ results: [document, sourceDocument], count: 51, page: 1, page_size: 25, has_more: true })
  documents.list = listDocuments
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  expect(screen.queryByRole('heading', { name: 'Documentation' })).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { name: 'Documents' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Documents' })).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Firewall standard', level: 1 })).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'Documents' }))
  expect(await screen.findByRole('heading', { name: 'Documents', level: 1 })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Next' }))
  await waitFor(() => expect(listDocuments).toHaveBeenLastCalledWith(
    {}, expect.any(AbortSignal), expect.objectContaining({ page: 2, page_size: 25 }),
  ))
})

it('opens a discovered native document in the repository editor without legacy detail calls', async () => {
  const originalLocation = window.location.pathname + window.location.search
  try {
    const user = userEvent.setup()
    const { documents, workspaces, getDocument } = clients()
    vi.spyOn(documents, 'list').mockResolvedValue({ results: [{ ...document, repository_native: true, content_authority: 'repository', content_id: 'native-content' }], count: 1 })
    const { browserRepositoryClient } = await import('./repositoryApi')
    vi.spyOn(browserRepositoryClient, 'list').mockResolvedValue({ results: [], accepted_commit: null, indexed_commit: null, count: 0, has_more: false })
    const source = vi.spyOn(browserRepositoryClient, 'source').mockResolvedValue({ content_id: 'native-content', title: 'Native guide', kind: 'document', path: 'docs/native.md', markdown: 'Native saved body', source: '', source_blob: 'blob', accepted_commit: null, indexed_commit: null })
    render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
    await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
    expect(await screen.findByLabelText('Document Markdown')).toHaveValue('Native saved body')
    expect(source).toHaveBeenCalledWith('native-content', undefined, expect.any(AbortSignal))
    expect(getDocument).not.toHaveBeenCalled()
  } finally {
    window.history.replaceState(null, '', originalLocation)
  }
})

it.each([false, true])('reads repository-owned documents by content identity (organization scope: %s)', async (organizationScope) => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  vi.spyOn(documents, 'list').mockResolvedValue({ results: [{ ...document, content_authority: 'repository', content_id: 'content-1', placements: [{ ...primaryPlacement, resolved_html: '<p>Legacy database copy</p>' }] }], count: 1 })
  render(<Documentation workspace={organizationScope ? { kind: 'organization', id: 'org-1', name: 'Synthetic client', classifications: ['client'], capabilities: ['documentation'], organization: null } : null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))

  expect(await screen.findByRole('heading', { name: 'Canonical Git content' })).toBeVisible()
  expect(screen.getByText(/Git repository · read only/)).toBeVisible()
  expect(screen.getByRole('button', { name: 'Open repository editor' })).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Firewall' })).not.toBeInTheDocument()
  expect(screen.queryByText('Legacy database copy')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'History' })).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Document settings' })).not.toBeInTheDocument()
  expect(Reflect.get(documents, 'getRepositoryContent')).toHaveBeenCalledWith(organizationScope ? { organizationId: 'org-1' } : {}, 'content-1', expect.any(AbortSignal))
  const originalLocation = window.location.href
  try {
    await user.click(screen.getByRole('button', { name: 'Open repository editor' }))
    expect(new URLSearchParams(window.location.search).get('repository')).toBe('content-1')
  } finally {
    window.history.replaceState(null, '', originalLocation)
  }
})

it('fails closed when repository content cannot be read', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  vi.spyOn(documents, 'list').mockResolvedValue({ results: [{ ...document, content_authority: 'repository', content_id: 'content-1', placements: [{ ...primaryPlacement, resolved_html: '<p>Legacy database copy</p>' }] }], count: 1 })
  vi.spyOn(documents, 'getRepositoryContent').mockRejectedValue(new Error('index is behind'))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))

  expect(await screen.findByRole('alert')).toHaveTextContent('Git-backed content is unavailable or its index is not current')
  expect(screen.queryByRole('heading', { name: 'Firewall' })).not.toBeInTheDocument()
  expect(screen.queryByText('Legacy database copy')).not.toBeInTheDocument()
})

it('fails closed without a content identity instead of trying the public document ID', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  vi.spyOn(documents, 'list').mockResolvedValue({ results: [{ ...document, content_authority: 'repository' }], count: 1 })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Git-backed content is unavailable')
  expect(Reflect.get(documents, 'getRepositoryContent')).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'Open repository editor' })).toBeDisabled()
})

it('exposes document settings and opens them before the document content', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  const settingsButton = screen.getByRole('button', { name: 'Document settings' })
  expect(settingsButton).toHaveTextContent('Document settings')
  expect(settingsButton).toHaveAttribute('aria-expanded', 'false')

  await user.click(settingsButton)
  const settingsPanel = screen.getByRole('region', { name: 'Document settings' })
  expect(settingsButton).toHaveAttribute('aria-expanded', 'true')
  expect(settingsPanel).toHaveFocus()
  expect(settingsPanel.compareDocumentPosition(screen.getByRole('article')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
})

it('searches governed terms by alias and permits explicitly allowed client-local terms', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const catalog = {
    id: 'taxonomy-1', key: 'technology', binding: 'document_tags',
    current_version: {
      id: 'taxonomy-version-1', version: 1, label: 'Technology', description: 'Products and platforms.', allow_local_terms: true,
      terms: [
        { id: 'term-entra', stable_key: 'entra-id', label: 'Entra ID', description: 'Identity platform.', parent_key: '', aliases: ['Azure AD'], status: 'active' as const, replacement_key: '', sort_order: 0 },
        { id: 'term-intune', stable_key: 'intune', label: 'Intune', description: 'Device management.', parent_key: '', aliases: [], status: 'active' as const, replacement_key: '', sort_order: 1 },
      ],
    },
  }
  documents.listTaxonomies = vi.fn().mockResolvedValue({ results: [catalog], count: 1 })
  const createLocalTerm = vi.fn().mockResolvedValue({
    ...catalog,
    current_version: { ...catalog.current_version, terms: [...catalog.current_version.terms, { id: 'term-client', stable_key: 'client-app', label: 'Client App', description: '', parent_key: '', aliases: [], status: 'active' as const, replacement_key: '', sort_order: 2, local: true }] },
  })
  documents.createLocalTaxonomyTerm = createLocalTerm
  render(<Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Review and publication' }))
  await user.type(await screen.findByLabelText('Find a term'), 'azure')
  expect(screen.getByText('Entra ID')).toBeVisible()
  expect(screen.queryByText('Intune')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Add client term' }))
  await user.type(screen.getByLabelText('Term key'), 'client-app')
  await user.type(screen.getByLabelText('Label'), 'Client App')
  await user.click(screen.getByRole('button', { name: 'Create client term' }))
  await waitFor(() => expect(createLocalTerm).toHaveBeenCalledWith(
    { organizationId: 'org-1' }, 'taxonomy-1',
    { stable_key: 'client-app', label: 'Client App', description: '', aliases: [] },
  ))
})

it('previews and confirms a document type conversion without rewriting the original revision', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, convertTopic } = clients()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Document settings' }))
  await user.selectOptions(within(screen.getByRole('region', { name: 'Starter template' })).getByRole('combobox'), 'procedure')

  await waitFor(() => expect(convertTopic).toHaveBeenNthCalledWith(1, {}, 'doc-1', 'procedure', 'revision-1', false))
  await waitFor(() => expect(convertTopic).toHaveBeenNthCalledWith(2, {}, 'doc-1', 'procedure', 'revision-1', true))
  expect(await screen.findByRole('status')).toHaveTextContent('Applied the Procedure starter template')
})

it('shows publication findings and keeps a blocked document from publishing', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, preflight, publish } = clients()
  preflight.mockResolvedValue({
    version: 'tekdocs-preflight/v1', scope: 'document', scope_id: 'doc-1',
    composition_digest: 'a'.repeat(64), audience: 'msp_internal', valid: false,
    counts: { blocker: 1, warning: 0, info: 0 },
    findings: [{ code: 'diagram.renderer.unavailable', severity: 'blocker', summary: 'The diagram renderer is unavailable.', remediation: 'Restore the renderer service, then run the check again.', target: 'editor' }],
  })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Check document' }))
  expect(await screen.findByText('The diagram renderer is unavailable.')).toBeVisible()
  expect(screen.getByText('Restore the renderer service, then run the check again.')).toBeVisible()
  expect(screen.getByRole('status')).toHaveTextContent('1 publication blocker')

  await user.click(screen.getByRole('button', { name: 'Publish document' }))
  await user.type(screen.getByLabelText('Why are you publishing this?'), 'Operational release')
  const publishButton = screen.getByRole('button', { name: 'Publish' })
  await waitFor(() => expect(publishButton).toBeDisabled())
  expect(publish).not.toHaveBeenCalled()
})

it('organizes document health and sends an assigned review request', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, updateOperations, requestReview } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Review and publication' }))
  await user.selectOptions(await screen.findByLabelText('Owner'), 'reviewer-1')
  await user.clear(screen.getByLabelText('Review due'))
  await user.type(screen.getByLabelText('Review due'), '2026-09-30')
  await user.click(screen.getByRole('button', { name: 'Save ownership and organization' }))
  await waitFor(() => expect(updateOperations).toHaveBeenCalledWith({}, 'doc-1', expect.objectContaining({ owner_id: 'reviewer-1', review_due_on: '2026-09-30', collection: 'Security standards', tags: ['firewall'] })))

  await user.selectOptions(screen.getByLabelText('Reviewer'), 'reviewer-1')
  await user.type(screen.getByLabelText('Review note'), 'Please confirm the firewall standard.')
  await user.click(screen.getByRole('button', { name: 'Send for review' }))
  await waitFor(() => expect(requestReview).toHaveBeenCalledWith({}, 'doc-1', 'reviewer-1', 'Please confirm the firewall standard.'))
})

it('loads the complete content-health queue from the server', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const currentDocument = { ...document, id: 'doc-current', title: 'Current standard', health_status: 'current' as const }
  const staleDocument = { ...sourceDocument, title: 'Off-page stale checklist', health_status: 'stale' as const }
  const listDocuments = vi.fn((_scope, _signal, filters) => {
    if ((filters as { health?: string } | undefined)?.health === 'attention') {
      return Promise.resolve({ results: [staleDocument], count: 26, page: 1, page_size: 25, has_more: true, health: [{ value: 'stale', count: 26 }] })
    }
    return Promise.resolve({ results: [currentDocument], count: 51, page: 1, page_size: 25, has_more: true, health: [{ value: 'current', count: 51 }, { value: 'stale', count: 26 }] })
  })
  documents.list = listDocuments
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: 'Needs attention (26)' }))
  await waitFor(() => expect(listDocuments).toHaveBeenLastCalledWith(
    {}, expect.any(AbortSignal), expect.objectContaining({ health: 'attention', page: 1, page_size: 25 }),
  ))
  expect(await screen.findByRole('button', { name: /Off-page stale checklist/ })).toBeVisible()
  expect(screen.queryByRole('button', { name: /Current standard/ })).not.toBeInTheDocument()
  expect(within(screen.getByRole('navigation', { name: 'documents pages' })).getByText('1–25 of 26')).toBeVisible()

  await user.click(screen.getByRole('button', { name: 'All documents' }))
  await waitFor(() => expect(listDocuments).toHaveBeenLastCalledWith(
    {}, expect.any(AbortSignal), expect.objectContaining({ health: '', page: 1, page_size: 25 }),
  ))
  expect(await screen.findByRole('button', { name: /Current standard/ })).toBeVisible()
  expect(screen.queryByRole('button', { name: /Off-page stale checklist/ })).not.toBeInTheDocument()
})

it('lists titles and persists an independently edited block', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, updateSharedBlock } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Firewall' })).toBeVisible())
  expect(screen.queryByText('Document blocks')).not.toBeInTheDocument()
  expect(screen.queryByText(/Select a block to edit/)).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Edit this content' }))
  await user.clear(await screen.findByRole('textbox', { name: 'Document Markdown' }))
  await user.type(screen.getByRole('textbox', { name: 'Document Markdown' }), '# Updated')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(updateSharedBlock).toHaveBeenCalledWith({}, 'doc-1', 'placement-1', '# Updated', 'revision-1'))
  expect(screen.getByRole('status')).toHaveTextContent('Changes saved.')
})

it('opens an authorized document supplied by a workspace deep link', async () => {
  const { documents, workspaces } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} initialDocumentId="doc-1" />)

  expect(await screen.findByRole('heading', { name: 'Firewall' })).toBeVisible()
})

it('retrieves an authorized deep-linked document that is outside the first list page', async () => {
  const { documents, workspaces, getDocument } = clients()
  documents.list = vi.fn().mockResolvedValue({ results: [], count: 51 })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} initialDocumentId="doc-1" />)

  expect(await screen.findByRole('heading', { name: 'Firewall' })).toBeVisible()
  expect(getDocument).toHaveBeenCalledWith({}, 'doc-1', expect.any(AbortSignal))
})

it('restores a paged revision and its diff from a direct link', async () => {
  const { documents, workspaces } = clients()
  const revision = { id: 'revision-25', parent_id: 'revision-24', revision_number: 25, checksum: 'def456', created_by: 'Primary Owner', created_at: '2026-08-08T00:00:00Z', is_current: false }
  const listRevisions = vi.fn().mockResolvedValue({ results: [revision], count: 75, page: 2, page_size: 50, has_more: false })
  const getRevision = vi.fn().mockResolvedValue({ ...revision, markdown: '# Older firewall', diff_from_parent: '+# Older firewall' })
  documents.listRevisions = listRevisions
  documents.getRevision = getRevision

  testingRender(<ApplicationRouter initialPath="/documentation?document=doc-1&document_view=history&document_history_page=2&document_revision=revision-25"><Documentation workspace={null} client={documents} workspaceClient={workspaces} initialDocumentId="doc-1" /></ApplicationRouter>)

  expect(await screen.findByRole('heading', { name: 'Revision history' })).toBeVisible()
  expect(await screen.findByRole('heading', { name: 'Revision 25' })).toBeVisible()
  expect(screen.getByText('+# Older firewall')).toBeVisible()
  expect(listRevisions).toHaveBeenCalledWith({}, 'doc-1', 2)
  expect(getRevision).toHaveBeenCalledWith({}, 'doc-1', 'revision-25')
})

it('restores a retained publication history section from a direct link', async () => {
  const { documents, workspaces, getPublication } = clients()

  testingRender(<ApplicationRouter initialPath="/documentation?document=doc-1&publication=publication-1&publication_section=history"><Documentation workspace={null} client={documents} workspaceClient={workspaces} initialDocumentId="doc-1" /></ApplicationRouter>)

  const publicationHistory = await screen.findByRole('region', { name: 'Publication history' })
  expect(publicationHistory).toBeVisible()
  expect(within(publicationHistory).getByText('Approved for operations')).toBeVisible()
  expect(getPublication).toHaveBeenCalledWith({}, 'doc-1', 'publication-1')
})

it('loads revision history and a selected diff', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'History' }))
  await user.click(await screen.findByRole('button', { name: /Revision 1/ }))
  expect(await screen.findByText('+# Firewall')).toBeInTheDocument()
})

it('exports an exact editable snapshot and includes only explicitly selected files in the portable ZIP', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const attachment = { id: 'attachment-1', filename: 'private-notes.txt', media_type: 'text/plain', size: 24, checksum: 'a'.repeat(64), scan_status: 'clean' as const, scan_engine: 'test-scanner', scanned_at: '2026-08-09T00:00:00Z', created_at: '2026-08-09T00:00:00Z' }
  const primary = { ...attachment, id: 'primary-1', filename: 'approved-guide.txt', version_number: 1, replaces_id: null, is_current: true }
  documents.list = vi.fn().mockResolvedValue({ results: [{ ...document, attachments: [attachment], attachment_count: 1, primary_file: primary, primary_file_versions: [primary] }], count: 1 })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Export' }))

  expect(await screen.findByRole('heading', { name: 'Download editable copy' })).toBeVisible()
  expect(screen.getByText(/do not create a published version/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Markdown' })).toHaveAttribute('href', '/documents/doc-1/export?export_format=md')
  expect(screen.getByRole('link', { name: 'DOCX' })).toHaveAttribute('href', '/documents/doc-1/export?export_format=docx')
  expect(screen.getByRole('link', { name: 'Download ZIP' })).toHaveAttribute('href', '/documents/doc-1/export?export_format=bundle')

  await user.click(screen.getByRole('checkbox', { name: /private-notes.txt/ }))
  expect(screen.getByRole('link', { name: 'Download ZIP' })).toHaveAttribute(
    'href',
    '/documents/doc-1/export?export_format=bundle&attachment_ids=attachment-1',
  )
  expect(screen.getByRole('checkbox', { name: /approved-guide.txt/ })).not.toBeChecked()
  expect(screen.queryByRole('button', { name: 'Add content here' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Close downloads' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Export' })).toHaveFocus())
  await user.click(screen.getByRole('button', { name: 'Export' }))
  expect(screen.getByRole('checkbox', { name: /private-notes.txt/ })).toBeChecked()
  expect(screen.getByRole('status')).toHaveTextContent('Files selected for ZIP: 1')
  await user.click(screen.getByRole('button', { name: /Files \(1\)/ }))
  await user.click(screen.getByRole('button', { name: 'Remove private-notes.txt' }))
  await user.click(screen.getByRole('button', { name: 'Export' }))
  expect(screen.getByRole('link', { name: 'Download ZIP' })).toHaveAttribute('href', '/documents/doc-1/export?export_format=bundle')
  expect(screen.queryByRole('checkbox', { name: /private-notes.txt/ })).not.toBeInTheDocument()
})

it('previews and explicitly restructures legacy content from document settings', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, previewRestructure, applyRestructure } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  expect(screen.queryByText('Split into editable sections')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Document settings' }))
  await user.click(screen.getByRole('button', { name: 'Review section conversion' }))
  expect(await screen.findByRole('heading', { name: 'Split into editable sections' })).toBeVisible()
  expect(screen.getByText(/content will become 2 editable sections/)).toBeVisible()
  expect(screen.getByText('Require MFA')).toBeVisible()
  expect(previewRestructure).toHaveBeenCalledWith({}, 'doc-1')
  await user.click(screen.getByRole('button', { name: 'Create 2 sections' }))
  await waitFor(() => expect(applyRestructure).toHaveBeenCalledWith({}, 'doc-1', 'revision-1'))
  expect(screen.getByRole('status')).toHaveTextContent('Content separated into 2 editable sections.')
  expect(screen.getByText('Require MFA.')).toBeVisible()
})

it('navigates large revision histories without loading every revision', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const listRevisions = vi.fn()
    .mockResolvedValueOnce({ results: [{ id: 'revision-75', parent_id: 'revision-74', revision_number: 75, checksum: 'abc123', created_by: 'Primary Owner', created_at: '2026-08-09T00:00:00Z', is_current: true }], count: 75, page: 1, page_size: 50, has_more: true })
    .mockResolvedValueOnce({ results: [{ id: 'revision-25', parent_id: 'revision-24', revision_number: 25, checksum: 'def456', created_by: 'Primary Owner', created_at: '2026-08-08T00:00:00Z', is_current: false }], count: 75, page: 2, page_size: 50, has_more: false })
  documents.listRevisions = listRevisions
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'History' }))
  expect(await screen.findByText(/page 1/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Older' }))
  expect(await screen.findByText(/page 2/)).toBeInTheDocument()
  expect(listRevisions).toHaveBeenLastCalledWith({}, 'doc-1', 2)
})

it('keeps the draft visible when a stale revision is rejected', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  documents.updateSharedBlock = vi.fn().mockRejectedValue(new RevisionConflictError({
    code: 'revision_conflict', detail: 'Changed', submitted_base_revision_id: 'revision-1',
    current_revision: { id: 'revision-2', parent_id: 'revision-1', revision_number: 2, checksum: 'def456', created_by: 'Other editor', created_at: '2026-08-09T01:00:00Z', is_current: true, markdown: '# Server edit', diff_from_parent: '-# Firewall\n+# Server edit' },
    diff: '-# Firewall\n+# Server edit',
  }))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Edit this content' }))
  const editor = await screen.findByRole('textbox', { name: 'Document Markdown' })
  await user.clear(editor); await user.type(editor, '# My unsaved draft')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Newer content detected')
  expect(editor).toHaveValue('# My unsaved draft')
  expect(screen.getByText(/Server edit/)).toBeInTheDocument()
  expect(screen.getByRole('textbox', { name: 'Document Markdown' })).toHaveValue('# My unsaved draft')
})

it('creates a document and adds an MSP-owned reference to a searched client', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, createDocument, addReference } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await screen.findByRole('button', { name: /Firewall standard/ })
  await user.click(screen.getByRole('button', { name: 'New document' }))
  await user.type(screen.getByLabelText('Document title'), 'New guide')
  await user.type(screen.getByRole('textbox', { name: 'Document Markdown' }), 'Portable Markdown')
  await user.click(screen.getByRole('button', { name: 'Create document' }))
  await waitFor(() => expect(createDocument).toHaveBeenCalledWith({}, { title: 'New guide', markdown: 'Portable Markdown', category: 'general', topic_type: 'unstructured', is_template: false, library_visible: false }))
  await user.click(screen.getByRole('button', { name: 'Document settings' }))
  await user.click(screen.getByRole('button', { name: 'Share with clients' }))
  await user.type(screen.getByRole('searchbox', { name: 'Find a client' }), 'Acm')
  await user.click(await screen.findByRole('button', { name: /Acme/ }))
  expect(addReference).toHaveBeenCalledWith('doc-2', 'org-1')
})

it('places the selected starter template directly into a new document draft', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, createDocument } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await screen.findByRole('button', { name: /Firewall standard/ })
  await user.click(screen.getByRole('button', { name: 'New document' }))
  await user.type(screen.getByLabelText('Document title'), 'Acceptable use')
  await user.selectOptions(screen.getByLabelText('Starter template'), 'policy')
  const draft = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Document Markdown' })
  expect(draft.value).toContain('## Purpose')
  expect(draft.value).toContain('## Scope')
  await user.click(screen.getByRole('button', { name: 'Create document' }))
  await waitFor(() => expect(createDocument).toHaveBeenCalled())
  const input = createDocument.mock.calls.at(-1)?.[1]
  expect(input).toMatchObject({ title: 'Acceptable use', topic_type: 'policy' })
  expect(input?.markdown).toContain('## Purpose')
  expect(input?.markdown).not.toContain('tekdocs:section')
})

it('creates a file-backed document with notes and exposes retained primary-file versions', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, createFileBacked, replacePrimaryFile } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await screen.findByRole('button', { name: /Firewall standard/ })
  await user.click(screen.getByRole('button', { name: 'New document' }))
  await user.click(screen.getByRole('button', { name: 'Upload file' }))
  await user.type(screen.getByLabelText('Document title'), 'Vendor runbook')
  const source = new File(['approved instructions'], 'runbook.txt', { type: 'text/plain' })
  await user.upload(screen.getByLabelText('Primary file'), source)
  await user.type(screen.getByRole('textbox', { name: 'Document Markdown' }), '## Local notes')
  await user.click(screen.getByRole('button', { name: 'Create document' }))
  await waitFor(() => expect(createFileBacked).toHaveBeenCalledWith({}, { title: 'Vendor runbook', notes: '## Local notes', category: 'general', file: source }))
  expect(screen.getByText('Primary file · version 1 · 512 bytes')).toBeVisible()
  expect(screen.getByRole('link', { name: /Download/ })).toHaveAttribute('href', '/documents/doc-file/attachments/primary-1/download')

  const replacement = new File(['%PDF-1.4 replacement'], 'firewall-v2.pdf', { type: 'application/pdf' })
  await user.upload(screen.getByLabelText('Replacement primary file'), replacement)
  await waitFor(() => expect(replacePrimaryFile).toHaveBeenCalledWith({}, 'doc-file', replacement))
  expect(await screen.findByText('Primary file · version 2 · 512 bytes')).toBeVisible()
})

it('adds a visible document block live and can pin its resolved revision', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, addPlacement, updatePlacement } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Add content here' }))
  await user.click(screen.getByRole('button', { name: 'Existing content' }))
  await user.click(await screen.findByRole('button', { name: 'Insert Shared checklist' }))
  await waitFor(() => expect(addPlacement).toHaveBeenCalledWith({}, 'doc-1', { source_document_id: 'doc-source', resolution_mode: 'live', pinned_revision_id: null, position: 1, audience_profile: 'shared' }))
  await user.click(screen.getByRole('button', { name: 'Keep this version' }))
  expect(updatePlacement).toHaveBeenCalledWith({}, 'doc-1', 'placement-reused', { resolution_mode: 'pinned', pinned_revision_id: 'revision-source' })
})

it('searches the complete document collection before inserting a link', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, addPlacement } = clients()
  const offPageDocument = { ...sourceDocument, id: 'doc-off-page', title: 'Off-page recovery plan', current_revision_id: 'revision-off-page' }
  const listDocuments = vi.fn((_scope, _signal, filters) => {
    if ((filters as { q?: string; exclude_document?: string } | undefined)?.q === 'recovery') {
      return Promise.resolve({ results: [offPageDocument], count: 1, page: 1, page_size: 20, has_more: false })
    }
    return Promise.resolve({ results: [document], count: 51, page: 1, page_size: 25, has_more: true })
  })
  documents.list = listDocuments
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Add content here' }))
  await user.click(screen.getByRole('button', { name: 'Existing content' }))
  const picker = (await screen.findByRole('searchbox', { name: 'Find a document' })).closest<HTMLElement>('.document-link-picker')
  expect(picker).not.toBeNull()
  await user.click(await within(picker!).findByRole('button', { name: 'Next' }))
  await waitFor(() => expect(listDocuments).toHaveBeenLastCalledWith(
    {}, expect.any(AbortSignal), expect.objectContaining({ exclude_document: 'doc-1', page: 2, page_size: 20 }),
  ))
  await user.type(within(picker!).getByRole('searchbox', { name: 'Find a document' }), 'recovery')
  await waitFor(() => expect(listDocuments).toHaveBeenLastCalledWith(
    {}, expect.any(AbortSignal), expect.objectContaining({ q: 'recovery', exclude_document: 'doc-1', page: 1, page_size: 20 }),
  ))
  await user.click(await screen.findByRole('button', { name: 'Insert Off-page recovery plan' }))
  await waitFor(() => expect(addPlacement).toHaveBeenCalledWith({}, 'doc-1', {
    source_document_id: 'doc-off-page', resolution_mode: 'live', pinned_revision_id: null, position: 1, audience_profile: 'shared',
  }))
})

it('shows explicit placement audiences, previews each publication, and updates a profile', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, updatePlacement } = clients()
  const audienceDocument: DocumentRecord = {
    ...document,
    placements: [
      primaryPlacement,
      { ...primaryPlacement, id: 'placement-internal', block_id: 'block-internal', position: 1, is_primary: false, audience_profile: 'msp_internal', resolved_html: '<p>Operator sentinel</p>', resolved_markdown: 'Operator sentinel' },
      { ...primaryPlacement, id: 'placement-client', block_id: 'block-client', position: 2, is_primary: false, audience_profile: 'client_visible', resolved_html: '<p>Client sentinel</p>', resolved_markdown: 'Client sentinel' },
    ],
    placement_count: 3,
  }
  vi.spyOn(documents, 'list').mockResolvedValue({ results: [audienceDocument], count: 1 })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))

  expect(screen.getByText('MSP and client')).toBeVisible()
  expect(screen.getByText('MSP only')).toBeVisible()
  expect(screen.getByText('Client only')).toBeVisible()
  await user.selectOptions(screen.getByLabelText('Preview'), 'client_visible')
  expect(screen.queryByText('Operator sentinel')).not.toBeInTheDocument()
  expect(screen.getByText('Client sentinel')).toBeVisible()
  expect(screen.getByText('2 visible sections')).toBeVisible()

  await user.selectOptions(screen.getByLabelText('Preview'), 'all')
  const internalSection = screen.getByText('Operator sentinel').closest('li')
  expect(internalSection).not.toBeNull()
  await user.click(within(internalSection!).getByRole('button', { name: 'Include for client only' }))
  expect(updatePlacement).toHaveBeenCalledWith({}, 'doc-1', 'placement-internal', { audience_profile: 'client_visible' })
})

it('creates a typed local block at an explicit document position', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, addPlacement } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Add content here' }))
  await user.click(screen.getByRole('button', { name: 'Heading' }))
  await user.clear(screen.getByRole('textbox', { name: 'Document Markdown' }))
  await user.type(screen.getByRole('textbox', { name: 'Document Markdown' }), '## Addressing')
  await user.click(screen.getByRole('button', { name: 'Add' }))
  await waitFor(() => expect(addPlacement).toHaveBeenCalledWith({}, 'doc-1', {
    operation: 'create_block',
    block_kind: 'heading',
    block_name: 'Heading',
    markdown: '## Addressing',
    position: 1,
    library_visible: false,
    audience_profile: 'shared',
  }))
})

it('discovers and reuses an explicitly available MSP block from a client workspace', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, searchBlockLibrary, addPlacement } = clients()
  searchBlockLibrary.mockResolvedValue({
    count: 1,
    results: [{ id: 'block-shared', name: 'Printer isolation rationale', kind: 'rich_text', markdown: 'Printers belong on IoT.', revision_id: 'revision-shared', revision_number: 3, source_document_id: 'doc-source', source_document_title: 'Network design standard', owner_kind: 'msp', owner_organization_id: null }],
  })
  render(<Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Add content here' }))
  await user.click(screen.getByRole('button', { name: 'Existing content' }))
  expect(await screen.findByText('Printer isolation rationale')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Insert' }))
  await waitFor(() => expect(addPlacement).toHaveBeenCalledWith({ organizationId: 'org-1' }, 'doc-1', {
    operation: 'reuse_block', source_block_id: 'block-shared', resolution_mode: 'live', pinned_revision_id: null, position: 1, audience_profile: 'shared',
  }))
})

it('creates a client document from a published template with per-block behavior', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, instantiateTemplate } = clients()
  const template = {
    ...sourceDocument,
    is_template: true,
    library_visible: true,
    placements: [
      sourceDocument.placements[0],
      { ...sourceDocument.placements[0], id: 'placement-template-2', block_id: 'block-template-2', block_name: 'Printer rationale — content', is_primary: false, position: 1 },
    ],
    placement_count: 2,
  }
  documents.listTemplateLibrary = vi.fn().mockResolvedValue({ results: [template], count: 1 })
  render(<Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} />)
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Knowledge view' }), 'templates')
  await user.click(await screen.findByRole('button', { name: 'Use template' }))
  await user.selectOptions(screen.getByLabelText('Printer rationale'), 'live')
  await user.click(screen.getByRole('button', { name: 'Create document' }))
  await waitFor(() => expect(instantiateTemplate).toHaveBeenCalledWith(
    { organizationId: 'org-1' },
    'doc-source',
    'Acme — Shared checklist',
    'policy',
    { 'block-template-2': 'live' },
  ))
  expect(screen.getByRole('status')).toHaveTextContent('Document created from the selected template.')
})

it('previews and applies a conflict-free client template rollout', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const enrolled = { ...document, template_enrollment_id: 'enrollment-1', template_applied_revision_id: 'template-revision-1', template_source_id: 'doc-source' }
  documents.list = vi.fn().mockResolvedValue({ results: [enrolled], count: 1 })
  documents.previewTemplateRollout = vi.fn().mockResolvedValue({
    enrollment_id: 'enrollment-1', applied_revision_id: 'template-revision-1', current_revision: 1, available_revision: 2, up_to_date: false,
    added: [{ source_block_id: 'block-new', source_revision_id: 'revision-new', name: 'New standard', kind: 'rich_text', position: 1 }], changed: [], removed: [], conflicts: [],
  })
  const applyTemplateRollout = vi.fn().mockResolvedValue({ enrollment_id: 'enrollment-1', applied_revision_id: 'template-revision-2', current_revision: 2, available_revision: 2, up_to_date: true, added: [], changed: [], removed: [], conflicts: [] })
  documents.applyTemplateRollout = applyTemplateRollout
  render(<Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Document settings' }))
  await user.click(screen.getByRole('button', { name: 'Check template updates' }))
  expect(await screen.findByText('Your version: 1 · Latest template: 2')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Apply update' }))
  await waitFor(() => expect(applyTemplateRollout).toHaveBeenCalledWith(
    { organizationId: 'org-1' }, 'enrollment-1', 'template-revision-1', { 'block-new': 'copy' }, 2,
  ))
  expect(screen.getByRole('status')).toHaveTextContent('Template revision 2 applied.')
})

it('reviews a monitored public source before applying its Markdown', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, saveRemoteSource, checkRemoteSource, applyRemoteObservation } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Document settings' }))
  await user.click(screen.getByRole('button', { name: 'Web source' }))
  await user.type(screen.getByLabelText('Public document URL'), 'https://docs.example.invalid/setup')
  await user.click(screen.getByRole('button', { name: 'Save source' }))
  await waitFor(() => expect(saveRemoteSource).toHaveBeenCalledWith({}, 'doc-1', expect.objectContaining({
    url: 'https://docs.example.invalid/setup', enabled: true,
  })))
  await user.click(screen.getByRole('button', { name: 'Check now' }))
  expect(await screen.findByText('Change detected')).toBeVisible()
  expect(screen.getByText('+# Setup')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Apply reviewed change' }))
  await waitFor(() => expect(checkRemoteSource).toHaveBeenCalledWith({}, 'doc-1'))
  expect(applyRemoteObservation).toHaveBeenCalledWith({}, 'doc-1', 'observation-1')
  expect(screen.getByRole('status')).toHaveTextContent('Reviewed source change applied.')
})

it.each(['applied', 'refused', 'refresh_failed'])('reviews a promoted source and preserves mutation outcome (%s)', async (outcome) => {
  const refused = outcome === 'refused'
  const user = userEvent.setup()
  const { documents, workspaces, applyRemoteObservation } = clients()
  vi.spyOn(documents, 'list').mockResolvedValue({ results: [{ ...document, content_authority: 'repository', content_id: 'content-1' }], count: 1 })
  vi.spyOn(documents, 'getRemoteSource').mockResolvedValue({ id: 'source-1', url: 'https://example.invalid/guide', source_kind: 'markdown', enabled: false, check_interval_minutes: 180, next_check_at: '2026-10-31T00:00:00Z', last_checked_at: null, last_applied_observation_id: null })
  vi.spyOn(documents, 'listRemoteObservations').mockResolvedValue({ results: [{ id: 'observation-1', state: 'changed', status_code: 200, content_type: 'text/markdown', content_digest: 'a'.repeat(64), error_code: '', fetched_at: '2026-10-31T00:00:00Z', canonical_markdown: 'Updated instructions.', diff: 'Old baseline diff', apply_review: { fingerprint: 'b'.repeat(64), blocker: '', diff: 'Current document review' } }], count: 1 })
  if (refused) applyRemoteObservation.mockRejectedValue(new Error('The document changed after review.'))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Web source' }))
  expect(await screen.findByText('Current document review')).toBeVisible()
  if (outcome === 'refresh_failed') vi.spyOn(documents, 'getRepositoryContent').mockRejectedValue(new Error('Synthetic reader outage'))
  await user.click(screen.getByRole('button', { name: 'Apply reviewed change' }))
  await waitFor(() => expect(applyRemoteObservation).toHaveBeenCalledWith({}, 'doc-1', 'observation-1', 'b'.repeat(64)))
  if (refused) {
    expect(await screen.findByRole('alert')).toHaveTextContent('changed after review')
    expect(screen.getByLabelText('Public document URL')).toHaveValue('https://example.invalid/guide')
    expect(screen.getByRole('button', { name: 'Apply reviewed change' })).toBeEnabled()
  } else {
    expect(await screen.findByRole('status')).toHaveTextContent('Reviewed source change applied.')
    expect(screen.queryByRole('button', { name: 'Close web source' })).not.toBeInTheDocument()
    expect(Reflect.get(documents, 'getRepositoryContent')).toHaveBeenLastCalledWith({}, 'content-1')
    if (outcome === 'refresh_failed') expect(await screen.findByRole('alert')).toHaveTextContent('Git-backed content is unavailable')
  }
})

it('loads a fresh Git review after a source check has completed', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, checkRemoteSource, applyRemoteObservation } = clients()
  vi.spyOn(documents, 'list').mockResolvedValue({ results: [{ ...document, content_authority: 'repository', content_id: 'content-1' }], count: 1 })
  vi.spyOn(documents, 'getRemoteSource').mockResolvedValue({ id: 'source-1', url: 'https://example.invalid/guide', source_kind: 'markdown', enabled: false, check_interval_minutes: 180, next_check_at: '2026-10-31T00:00:00Z', last_checked_at: null, last_applied_observation_id: null })
  const observed = { id: 'observation-1', state: 'changed' as const, status_code: 200, content_type: 'text/markdown', content_digest: 'a'.repeat(64), error_code: '', fetched_at: '2026-10-31T00:00:00Z', canonical_markdown: 'Observed instructions.', diff: 'Retained source diff', apply_review: { fingerprint: '', blocker: 'source_review_required', diff: '' } }
  checkRemoteSource.mockResolvedValue(observed)
  const listing = vi.spyOn(documents, 'listRemoteObservations').mockResolvedValueOnce({ results: [], count: 0 }).mockResolvedValue({ results: [{ ...observed, apply_review: { fingerprint: 'c'.repeat(64), blocker: '', diff: 'Fresh Git review' } }], count: 1 })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Web source' }))
  await user.click(await screen.findByRole('button', { name: 'Check now' }))
  expect(await screen.findByText('Fresh Git review')).toBeVisible()
  expect(listing).toHaveBeenCalledTimes(2)
  await user.click(screen.getByRole('button', { name: 'Apply reviewed change' }))
  expect(applyRemoteObservation).toHaveBeenCalledWith({}, 'doc-1', 'observation-1', 'c'.repeat(64))
})

it('guards a second source save even while the previous success message is visible', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, saveRemoteSource } = clients()
  const source = { id: 'source-1', url: 'https://example.invalid/guide', source_kind: 'markdown' as const, enabled: false, check_interval_minutes: 180, next_check_at: '2026-10-31T00:00:00Z', last_checked_at: null, last_applied_observation_id: null }
  vi.spyOn(documents, 'list').mockResolvedValue({ results: [{ ...document, content_authority: 'repository', content_id: 'content-1' }], count: 1 })
  vi.spyOn(documents, 'getRemoteSource').mockResolvedValue(source)
  saveRemoteSource.mockResolvedValueOnce({ ...source, check_interval_minutes: 240 })
  let acknowledge!: () => void
  const pendingSave = new Promise<typeof source>(resolve => { acknowledge = () => resolve(source) })
  saveRemoteSource.mockImplementationOnce(() => pendingSave)
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Web source' }))
  const interval = await screen.findByLabelText('Check every (minutes)')
  await user.clear(interval); await user.type(interval, '240')
  await user.click(screen.getByRole('button', { name: 'Save source' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Web source saved.')
  await user.clear(interval); await user.type(interval, '180')
  await user.click(screen.getByRole('button', { name: 'Save source' }))
  expect(screen.getByRole('status')).toHaveTextContent('Web source saved.')
  expect(screen.getByRole('button', { name: 'Save source' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Close web source' }))
  expect(await screen.findByRole('dialog')).toBeVisible()
  await act(async () => { acknowledge(); await pendingSave })
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByLabelText('Check every (minutes)')).toHaveValue(180)
  expect(screen.getByRole('button', { name: 'Save source' })).toBeEnabled()
})

it('reviews shared audiences and detaches a reused block', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, addPlacement, getReuseImpact, detachPlacement } = clients()
  const reusedImpact = { block_id: 'block-source', block_name: 'Shared checklist — content', revision_id: 'revision-source', revision_number: 1, checksum: 'abc123', markdown: 'Shared content', audiences: [{ relationship: 'placement' as const, document_id: 'doc-1', document_title: 'Firewall standard', workspace_kind: 'msp' as const, workspace_id: 'tenant', workspace_name: 'TekDocs MSP', resolution_mode: 'live' as const, will_update: true }], live_audience_count: 1, pinned_audience_count: 0, can_edit_shared: false, can_detach: true, requires_mfa: true, truncated: false }
  getReuseImpact.mockResolvedValue(reusedImpact)
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Add content here' }))
  await user.click(screen.getByRole('button', { name: 'Existing content' }))
  await user.click(await screen.findByRole('button', { name: 'Insert Shared checklist' }))
  await waitFor(() => expect(addPlacement).toHaveBeenCalled())
  await user.click(screen.getAllByRole('button', { name: 'Reuse and impact' })[1])
  expect(await screen.findByRole('heading', { name: 'Where this content is used' })).toBeVisible()
  expect(screen.getByText('Will update')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Make an independent copy here' }))
  expect(detachPlacement).toHaveBeenCalledWith({}, 'doc-1', 'placement-reused')
})

it('imports Markdown and manages a private attachment link', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, importMarkdown, uploadAttachment, archiveAttachment } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await screen.findByRole('button', { name: /Firewall standard/ })
  await user.upload(screen.getByLabelText('Markdown file to import'), new File(['# Imported'], 'imported.md', { type: 'text/markdown' }))
  await waitFor(() => expect(importMarkdown).toHaveBeenCalledWith({}, expect.any(File), 'imported', 'general', false))
  await user.click(screen.getByRole('button', { name: 'Add content here' }))
  await user.click(screen.getByRole('button', { name: 'File' }))
  await user.upload(screen.getByLabelText('Attachment'), new File(['notes'], 'notes.txt', { type: 'text/plain' }))
  await waitFor(() => expect(uploadAttachment).toHaveBeenCalledWith({}, 'doc-imported', expect.any(File)))
  await user.click(await screen.findByRole('button', { name: 'Insert here' }))
  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Document Markdown' }).value).toContain('tekdocs://attachment/attachment-1')
  await user.click(screen.getByRole('button', { name: /Files \(1\)/ }))
  await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
  await user.click(screen.getByRole('button', { name: 'Remove notes.txt' }))
  expect(archiveAttachment).toHaveBeenCalledWith({}, 'doc-imported', 'attachment-1')
})

it('offers inline viewing only for clean PDF files', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  documents.list = vi.fn().mockResolvedValue({ results: [{ ...document, attachments: [
    { id: 'pdf-attachment', filename: 'setup.pdf', media_type: 'application/pdf', size: 512, checksum: 'a'.repeat(64), scan_status: 'clean', scan_engine: 'scanner', scanned_at: '2026-08-15T00:00:00Z', created_at: '2026-08-15T00:00:00Z' },
    { id: 'text-attachment', filename: 'notes.txt', media_type: 'text/plain', size: 12, checksum: 'b'.repeat(64), scan_status: 'clean', scan_engine: 'scanner', scanned_at: '2026-08-15T00:00:00Z', created_at: '2026-08-15T00:00:00Z' },
  ], attachment_count: 2 }], count: 1 })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: /Files/ }))
  expect(screen.getByRole('button', { name: 'View PDF' })).toBeVisible()
  expect(screen.getAllByRole('button', { name: 'Insert here' })).toHaveLength(2)
  await user.click(screen.getAllByRole('button', { name: 'Insert here' })[0])
  expect(await screen.findByRole('textbox', { name: 'Document Markdown' })).toHaveValue('[setup.pdf](tekdocs://attachment/pdf-attachment)')
})

it('publishes and opens a verified locked version', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, publish } = clients()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Publish document' }))
  await user.type(screen.getByLabelText('Why are you publishing this?'), 'Approved for operations')
  await user.click(screen.getByRole('button', { name: 'Publish' }))
  await waitFor(() => expect(publish).toHaveBeenCalledWith({}, 'doc-1', { reason: 'Approved for operations', audience: 'msp_internal', retention: 'permanent', retention_review_on: null, supersedes_id: null }))
  expect(await screen.findByText('Signature verified')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Downloads' }))
  expect(screen.getByRole('link', { name: 'Download PDF' })).toHaveAttribute('href', '/documents/doc-1/publications/publication-1/export?export_format=pdf')
  expect(screen.getByText(`SHA-256 ${'a'.repeat(64)}`)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Download Markdown' })).toHaveAttribute('href', '/documents/doc-1/publications/publication-1/export?export_format=md')
  expect(screen.getByRole('link', { name: 'Download DOCX' })).toHaveAttribute('href', '/documents/doc-1/publications/publication-1/export?export_format=docx')
  expect(screen.queryByRole('textbox', { name: 'Document Markdown' })).not.toBeInTheDocument()
})

it('releases the saved publication draft before updating and closing its direct URL', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  testingRender(<ApplicationRouter initialPath="/documentation?document=doc-1"><Documentation workspace={null} client={documents} workspaceClient={workspaces} initialDocumentId="doc-1" /></ApplicationRouter>)

  await user.click(await screen.findByRole('button', { name: 'Publish document' }))
  await user.type(screen.getByLabelText('Why are you publishing this?'), 'Approved for operations')
  await user.click(screen.getByRole('button', { name: 'Publish' }))
  expect(await screen.findByText('Signature verified')).toBeVisible()
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).not.toBeInTheDocument())

  await user.click(screen.getByRole('button', { name: 'Close published version' }))
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Close published version' })).not.toBeInTheDocument())
  expect(screen.queryByRole('dialog', { name: 'Unsaved changes' })).not.toBeInTheDocument()
})

it('shows pending client publication audiences and records an approval decision', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, publication } = clients()
  const pending = {
    ...publication,
    audience: 'client_visible' as const,
    lifecycle_state: 'pending_approval' as const,
    control_events: [publication.control_events[0]],
    audience_projections: [
      { audience: 'msp_staff' as const, available: true, state: 'retained' },
      { audience: 'client_portal' as const, available: false, state: 'pending_approval' },
    ],
  }
  const approved = {
    ...pending,
    lifecycle_state: 'published' as const,
    control_events: publication.control_events,
    audience_projections: [pending.audience_projections[0], { audience: 'client_portal' as const, available: true, state: 'available' }],
  }
  documents.publish = vi.fn().mockResolvedValue(pending)
  const approvePublication = vi.fn().mockResolvedValue(approved)
  documents.approvePublication = approvePublication
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(<Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Publish document' }))
  await user.type(screen.getByLabelText('Why are you publishing this?'), 'Client policy release')
  await user.selectOptions(screen.getByLabelText('Who can see it?'), 'client_visible')
  await user.click(screen.getByRole('button', { name: 'Publish' }))
  expect((await screen.findAllByText('pending approval')).length).toBeGreaterThan(0)
  await user.click(screen.getByRole('button', { name: 'History' }))
  expect(screen.getAllByText('Client portal').find((element) => element.tagName === 'DT')?.parentElement).toHaveTextContent('pending approval')
  await user.click(screen.getByRole('button', { name: 'Approve publication' }))
  await user.type(screen.getByLabelText('Decision reason'), 'Independent approval')
  await user.click(screen.getByRole('button', { name: 'Approve' }))
  await waitFor(() => expect(approvePublication).toHaveBeenCalledWith({ organizationId: 'org-1' }, 'doc-1', 'publication-1', 'Independent approval'))
  expect(await screen.findByText('Published version approved for the selected audience.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'History' }))
  expect(screen.getAllByText('Client portal').find((element) => element.tagName === 'DT')?.parentElement).toHaveTextContent('Available')
})

it('declares a key binding, inserts a key, and reports what has not resolved', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, declareKeyBinding, archiveKeyBinding, searchMentionEntities } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))

  // The unresolved count is on the control itself, so an author sees there is
  // something to fix without opening the panel.
  await user.click(await screen.findByRole('button', { name: /^Keys/ }))
  expect(await screen.findByRole('button', { name: 'Keys (1)' })).toBeInTheDocument()

  await user.type(screen.getByLabelText('Declare'), 'subject')
  await user.type(screen.getByRole('searchbox', { name: /TekDocs record/ }), 'Edge')
  await waitFor(() => expect(searchMentionEntities).toHaveBeenCalled())
  await user.click(await screen.findByRole('button', { name: /Router A/ }))
  await waitFor(() => expect(declareKeyBinding).toHaveBeenCalledWith({}, 'doc-1', 'subject', 'entity-1'))

  // The report names the key and why it did not resolve, rather than leaving a blank.
  expect(screen.getByText('subject.serial_number')).toBeInTheDocument()
  expect(screen.getByText(/Serial number · empty/)).toBeInTheDocument()

  // Inserting writes the same autolink shape the dialect already understands, into
  // whichever editor is open.
  await user.click(screen.getByRole('button', { name: 'Edit this content' }))
  await user.selectOptions(screen.getByLabelText('subject'), 'serial_number')
  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Document Markdown' }).value)
    .toContain('<tekdocs://key/subject.serial_number>')

  await user.click(screen.getByRole('button', { name: 'Retire subject' }))
  expect(archiveKeyBinding).toHaveBeenCalledWith({}, 'doc-1', 'binding-1')
})

it('inserts a content key on its own Markdown line', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, listKeyBindings, keyBinding } = clients()
  listKeyBindings.mockResolvedValue({
    results: [{ ...keyBinding, name: 'procedure', target_entity_type: 'document_block', addressable_fields: ['content'] }],
    count: 1,
    addressable_entity_types: ['client_asset', 'document_block', 'network_device'],
  })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(await screen.findByRole('button', { name: /^Keys/ }))
  await user.click(screen.getByRole('button', { name: 'Edit this content' }))

  await user.selectOptions(screen.getByLabelText('procedure'), 'content')

  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Document Markdown' }).value)
    .toBe('# Firewall\n\n<tekdocs://key/procedure.content>\n')
})

it('shows retained bindings and current key reports on a promoted document without configuration writes', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, declareKeyBinding, archiveKeyBinding } = clients()
  documents.list = vi.fn().mockResolvedValue({
    results: [{ ...document, content_authority: 'repository', content_id: 'content-1' }], count: 1,
  })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(await screen.findByRole('button', { name: /^Keys/ }))
  expect(await screen.findByRole('heading', { name: 'Resolved keys' })).toBeVisible()
  expect(within(screen.getByRole('group', { name: 'Declared key bindings' })).getByText('Edge firewall · client asset')).toBeVisible()
  expect(within(screen.getByRole('group', { name: 'Keys used in this document' })).getByText('subject.serial_number')).toBeVisible()
  expect(screen.queryByRole('textbox', { name: 'Declare' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Retire subject' })).not.toBeInTheDocument()
  expect(screen.queryByRole('combobox', { name: 'subject' })).not.toBeInTheDocument()
  expect(declareKeyBinding).not.toHaveBeenCalled()
  expect(archiveKeyBinding).not.toHaveBeenCalled()
})

it('retries a failed current key report while keeping the promoted document readable', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, listDocumentKeys } = clients()
  documents.list = vi.fn().mockResolvedValue({
    results: [{ ...document, content_authority: 'repository', content_id: 'content-1' }], count: 1,
  })
  listDocumentKeys.mockRejectedValueOnce(new Error('Current key report unavailable'))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(await screen.findByRole('button', { name: /^Keys/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Keys could not be loaded')
  expect(screen.getByRole('heading', { name: 'Canonical Git content' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Retry keys' }))
  expect(await screen.findByRole('group', { name: 'Keys used in this document' })).toHaveTextContent('subject.serial_number')
  expect(screen.queryByRole('button', { name: 'Retry keys' })).not.toBeInTheDocument()
})

it('answers a binding name the server would refuse before the request is made', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, declareKeyBinding, searchMentionEntities } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(await screen.findByRole('button', { name: /^Keys/ }))

  // A capitalised word is the natural first guess and the grammar forbids it. Taking
  // the capital out as it is typed keeps the field always in a state the server accepts.
  await user.type(screen.getByLabelText('Declare'), 'Network')
  expect(screen.getByLabelText<HTMLInputElement>('Declare').value).toBe('network')

  await user.clear(screen.getByLabelText('Declare'))
  await user.type(screen.getByLabelText('Declare'), '9 gateway')
  expect(screen.getByLabelText('Declare')).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByRole('alert')).toHaveTextContent('Use lowercase letters, digits and underscores')

  await user.type(screen.getByRole('searchbox', { name: /TekDocs record/ }), 'Edge')
  await waitFor(() => expect(searchMentionEntities).toHaveBeenCalled())
  expect(await screen.findByRole('button', { name: /Router A/ })).toBeDisabled()
  expect(declareKeyBinding).not.toHaveBeenCalled()
})

it('does not offer a record no key could read', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, searchMentionEntities } = clients()
  searchMentionEntities.mockResolvedValue({
    results: [{ id: 'entity-9', display_name: 'Onboarding guide', entity_type: 'document', workspace_label: 'Acme Dental' }],
    page: 1, page_size: 20, count: 1, has_more: false,
  })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(await screen.findByRole('button', { name: /^Keys/ }))
  await user.type(screen.getByLabelText('Declare'), 'guide')
  await user.type(screen.getByRole('searchbox', { name: /TekDocs record/ }), 'Onboarding')

  // The server names the record kinds a binding may target; the picker says so in place
  // rather than letting the author discover it from a rejected request.
  const option = await screen.findByRole('button', { name: /Onboarding guide/ })
  expect(option).toBeDisabled()
  expect(option).toHaveTextContent('Keys cannot read fields from this kind of record yet')
})

it('shows the blast radius of a bound record and finds bindings across the workspace', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, browseKeyBindings } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(await screen.findByRole('button', { name: /^Keys/ }))

  // Where-used: the other document that quotes this record is named while binding,
  // not discovered after an edit has already changed it.
  expect(await screen.findByText(/Also used by: Escalation guide/)).toBeInTheDocument()

  await user.type(screen.getByRole('searchbox', { name: /Find bindings/ }), 'Edge')
  await waitFor(() => expect(browseKeyBindings).toHaveBeenCalledWith({}, 'Edge', expect.anything()))
  const browser = within(await screen.findByRole('list', { name: 'Bindings across this workspace' }))
  expect(browser.getByText('Edge firewall')).toBeInTheDocument()
})

it('preserves a template draft after a denied write and guards leaving the library', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, instantiateTemplate } = clients()
  documents.listTemplateLibrary = vi.fn().mockResolvedValue({ results: [{ ...sourceDocument, is_template: true }], count: 1 })
  instantiateTemplate.mockRejectedValue(new Error('Forbidden'))
  render(<Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} />)
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Knowledge view' }), 'templates')
  await user.click(await screen.findByRole('button', { name: 'Use template' }))
  const title = screen.getByLabelText('Document title')
  await user.clear(title)
  await user.type(title, 'Preserved draft')
  await user.click(screen.getByRole('button', { name: 'Create document' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Your choices are preserved')
  expect(title).toHaveValue('Preserved draft')
  expect(instantiateTemplate).toHaveBeenCalledTimes(1)
  await user.selectOptions(screen.getByRole('combobox', { name: 'Knowledge view' }), 'documents')
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }))
  expect(title).toHaveValue('Preserved draft')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Knowledge view' }), 'documents')
  await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
  expect(screen.queryByLabelText('Document title')).not.toBeInTheDocument()
  expect(instantiateTemplate).toHaveBeenCalledTimes(1)
})

it('searches the whole template library, pages results and recovers from a read failure', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const library = vi.fn().mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue({ results: [{ ...sourceDocument, is_template: true }], count: 26, page: 1, page_size: 25, has_more: true })
  documents.listTemplateLibrary = library
  render(<Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} />)
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Knowledge view' }), 'templates')
  await user.click(await screen.findByRole('button', { name: 'Retry' }))
  await user.click(await screen.findByRole('button', { name: 'Next' }))
  await waitFor(() => expect(library).toHaveBeenLastCalledWith({ organizationId: 'org-1' }, expect.any(AbortSignal), '', 2))
  await user.type(screen.getByLabelText('Search templates'), 'off-page')
  await waitFor(() => expect(library).toHaveBeenLastCalledWith({ organizationId: 'org-1' }, expect.any(AbortSignal), 'off-page', 1))
})

it('shows rollout conflicts and prevents applying copied-content changes', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const applyRollout = vi.fn()
  documents.applyTemplateRollout = applyRollout
  documents.list = vi.fn().mockResolvedValue({ results: [{ ...document, template_enrollment_id: 'enrollment-1' }], count: 1 })
  documents.previewTemplateRollout = vi.fn().mockResolvedValue({ enrollment_id: 'enrollment-1', applied_revision_id: 'r1', current_revision: 1, available_revision: 2, up_to_date: false, added: [], changed: [{ source_block_id: 'b1', name: 'Client introduction', mode: 'copy' }], removed: [], conflicts: [{ source_block_id: 'b1', name: 'Client introduction', reason: 'Copied client content is never overwritten automatically.' }] })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Document settings' }))
  await user.click(screen.getByRole('button', { name: 'Check template updates' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Copied client content is never overwritten automatically.')
  expect(screen.getByRole('button', { name: 'Apply update' })).toBeDisabled()
  expect(applyRollout).not.toHaveBeenCalled()
})

it('preserves selected rollout behavior after failure without retrying the mutation', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const applyRollout = vi.fn()
  documents.applyTemplateRollout = applyRollout
  documents.list = vi.fn().mockResolvedValue({ results: [{ ...document, template_enrollment_id: 'enrollment-1' }], count: 1 })
  documents.previewTemplateRollout = vi.fn().mockResolvedValue({ enrollment_id: 'enrollment-1', applied_revision_id: 'r1', current_revision: 1, available_revision: 2, up_to_date: false, added: [{ source_block_id: 'b1', name: 'New guidance' }], changed: [], removed: [], conflicts: [] })
  applyRollout.mockRejectedValue(new Error('Enrollment changed. Refresh the preview.'))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Document settings' }))
  await user.click(screen.getByRole('button', { name: 'Check template updates' }))
  await user.selectOptions(await screen.findByLabelText('New guidance'), 'pinned')
  await user.click(screen.getByRole('button', { name: 'Apply update' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Enrollment changed')
  expect(screen.getByLabelText('New guidance')).toHaveValue('pinned')
  expect(applyRollout).toHaveBeenCalledExactlyOnceWith({}, 'enrollment-1', 'r1', { b1: 'pinned' }, 2)
})

it('keeps failed block searches distinct from empty results and excludes the destination', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, searchBlockLibrary } = clients()
  searchBlockLibrary.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue({ results: [], count: 0 })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  expect(searchBlockLibrary).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Add content here' }))
  await user.click(screen.getByRole('button', { name: 'Existing content' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Reusable content could not be loaded')
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByText('No reusable content matches this search.')).toBeVisible()
  expect(searchBlockLibrary).toHaveBeenLastCalledWith({}, '', expect.any(AbortSignal), 1, 'doc-1')
})

it('loads operations on demand and retries unavailable governed tags before allowing edits', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const listTaxonomies = vi.fn().mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValue({ results: [], count: 0 })
  const operationsChoices = vi.fn().mockResolvedValue([{ id: 'reviewer-1', display_name: 'Alex Rivera', can_approve: true }])
  documents.listTaxonomies = listTaxonomies
  documents.operationsChoices = operationsChoices
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  expect(operationsChoices).not.toHaveBeenCalled()
  expect(listTaxonomies).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Review and publication' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Owners, reviewers or tags could not be loaded')
  expect(screen.queryByLabelText('Tags')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Save ownership and organization' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByLabelText('Owner')).toBeVisible()
  expect(screen.getByRole('heading', { name: 'Ownership and review' })).toHaveFocus()
})

it('preserves denied ownership edits and guards panel changes until explicit discard', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, updateOperations } = clients()
  updateOperations.mockRejectedValue(new Error('Permission denied.'))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Review and publication' }))
  await user.selectOptions(await screen.findByLabelText('Owner'), 'reviewer-1')
  await user.click(screen.getByRole('button', { name: 'Save ownership and organization' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Permission denied. Your unsaved choices are preserved.')
  expect(screen.getByLabelText('Owner')).toHaveValue('reviewer-1')
  await user.click(screen.getByRole('button', { name: 'Document settings' }))
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }))
  expect(screen.getByLabelText('Owner')).toHaveValue('reviewer-1')
  await user.click(screen.getByRole('button', { name: 'Back to document' }))
  await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
  expect(screen.queryByLabelText('Owner')).not.toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Review and publication' })).toHaveFocus())
  await user.click(screen.getByRole('button', { name: 'Review and publication' }))
  expect(await screen.findByLabelText('Owner')).toHaveValue('')
  expect(updateOperations).toHaveBeenCalledTimes(1)
})

it('retains a denied request and separate unsaved owner through a successful review request', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, requestReview } = clients()
  requestReview.mockRejectedValueOnce(new Error('Reviewer no longer eligible.'))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Review and publication' }))
  await user.selectOptions(await screen.findByLabelText('Owner'), 'reviewer-1')
  await user.selectOptions(screen.getByLabelText('Reviewer'), 'reviewer-1')
  await user.type(screen.getByLabelText('Review note'), 'Check access instructions')
  await user.click(screen.getByRole('button', { name: 'Send for review' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Reviewer no longer eligible.')
  expect(screen.getByLabelText('Review note')).toHaveValue('Check access instructions')
  await user.click(screen.getByRole('button', { name: 'Send for review' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Review requested.')
  expect(screen.getByLabelText('Owner')).toHaveValue('reviewer-1')
  await user.click(screen.getByRole('button', { name: 'Documents' }))
  expect(await screen.findByRole('button', { name: 'Keep editing' })).toBeVisible()
})

it('retains denied decision notes and displays a saved decision without a dirty draft', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const pending = { ...document, review_state: 'pending' as const, reviewer_id: 'reviewer-1', reviewer_name: 'Alex Rivera', review_requested_at: '2026-09-20T12:00:00Z', review_requested_by_name: 'Morgan Lee', review_note: 'Please review' }
  documents.list = vi.fn().mockResolvedValue({ results: [pending], count: 1 })
  const decideReview = vi.fn().mockRejectedValueOnce(new Error('Assigned to another person.')).mockResolvedValue({ ...pending, review_state: 'changes_requested', review_decided_at: '2026-09-20T13:00:00Z', review_note: 'Update recovery steps' })
  documents.decideReview = decideReview
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Review and publication' }))
  await user.selectOptions(await screen.findByLabelText('Decision'), 'changes_requested')
  await user.type(screen.getByLabelText('Decision note'), 'Update recovery steps')
  await user.click(screen.getByRole('button', { name: 'Record decision' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Assigned to another person.')
  expect(screen.getByLabelText('Decision')).toHaveValue('changes_requested')
  expect(screen.getByLabelText('Decision note')).toHaveValue('Update recovery steps')
  await user.click(screen.getByRole('button', { name: 'Record decision' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Changes requested.')
  expect(screen.getByText('Update recovery steps')).toBeVisible()
  expect(screen.queryByLabelText('Decision note')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Back to document' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(decideReview).toHaveBeenLastCalledWith({}, 'doc-1', 'changes_requested', 'Update recovery steps')
})

it('prevents duplicate saves and departure while ownership is being saved', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, updateOperations } = clients()
  let finish!: (record: DocumentRecord) => void
  updateOperations.mockImplementation(() => new Promise<DocumentRecord>((resolve) => { finish = resolve }))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Review and publication' }))
  await user.selectOptions(await screen.findByLabelText('Owner'), 'reviewer-1')
  await user.dblClick(screen.getByRole('button', { name: 'Save ownership and organization' }))
  expect(updateOperations).toHaveBeenCalledTimes(1)
  expect(screen.getByLabelText('Owner')).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Back to document' }))
  expect(await screen.findByRole('button', { name: 'Discard changes' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Keep editing' }))
  finish({ ...document, owner_id: 'reviewer-1', owner_name: 'Alex Rivera' })
  expect(await screen.findByRole('status')).toHaveTextContent('Ownership and content organization saved.')
  await user.click(screen.getByRole('button', { name: 'Back to document' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('retries an interrupted deep-link load when workspace context refreshes', async () => {
  const { documents, workspaces } = clients()
  documents.list = vi.fn().mockResolvedValue({ results: [], count: 30 })
  let finish!: (record: DocumentRecord) => void
  const get = vi.fn().mockImplementationOnce(() => new Promise<DocumentRecord>((resolve) => { finish = resolve })).mockResolvedValue(document)
  documents.get = get
  const workspace: WorkspaceContext = { kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }
  const view = render(<Documentation workspace={workspace} client={documents} workspaceClient={workspaces} initialDocumentId="doc-1" />)
  await waitFor(() => expect(get).toHaveBeenCalledTimes(1))
  view.rerender(<ApplicationRouter><Documentation workspace={{ ...workspace }} client={documents} workspaceClient={workspaces} initialDocumentId="doc-1" /></ApplicationRouter>)
  finish(document)
  expect(await screen.findByRole('heading', { name: 'Firewall' })).toBeVisible()
  expect(get).toHaveBeenCalledTimes(2)
})

it('does not overwrite newly edited settings when an explicit selection reaches the router', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  let finish!: (result: { results: DocumentRecord[]; count: number }) => void
  const list = vi.fn().mockResolvedValueOnce({ results: [document], count: 1 }).mockImplementationOnce(() => new Promise<{ results: DocumentRecord[]; count: number }>((resolve) => { finish = resolve }))
  documents.list = list
  const view = render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} initialDocumentId={null} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  view.rerender(<ApplicationRouter><Documentation workspace={null} client={documents} workspaceClient={workspaces} initialDocumentId="doc-1" /></ApplicationRouter>)
  await waitFor(() => expect(list).toHaveBeenCalledTimes(2))
  await user.click(screen.getByRole('button', { name: 'Document settings' }))
  await user.click(await screen.findByRole('checkbox', { name: 'Make reusable content findable in client documents' }))
  finish({ results: [document], count: 1 })
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument())
  expect(screen.getByRole('checkbox', { name: 'Make reusable content findable in client documents' })).toBeChecked()
})

it('ignores an older successful audience check after the current audience is blocked', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, preflight } = clients()
  const report = { version: 'tekdocs-preflight/v1', scope: 'document', scope_id: 'doc-1', composition_digest: 'a'.repeat(64), audience: 'msp_internal', valid: true, counts: { blocker: 0, warning: 0, info: 0 }, findings: [] }
  let resolveOlder!: (value: typeof report) => void
  preflight.mockImplementationOnce(() => new Promise((resolve) => { resolveOlder = resolve }))
  preflight.mockResolvedValueOnce({ ...report, audience: 'client_visible', valid: false, counts: { blocker: 1, warning: 0, info: 0 } })
  render(<Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Publish document' }))
  await user.type(screen.getByRole('textbox', { name: 'Why are you publishing this?' }), 'Client release')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Who can see it?' }), 'client_visible')
  expect(await screen.findByText('1 issue must be fixed before publishing.')).toBeVisible()
  await act(async () => { resolveOlder(report); await Promise.resolve() })
  expect(screen.getByRole('button', { name: 'Publish' })).toBeDisabled()
  expect(screen.getByText('1 issue must be fixed before publishing.')).toBeVisible()
})

it('protects publication drafts on cancel and retries failed checks without clearing inputs', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, preflight } = clients()
  preflight.mockRejectedValueOnce(new Error('Unavailable'))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Publish document' }))
  await user.type(screen.getByRole('textbox', { name: 'Why are you publishing this?' }), 'Keep this reason')
  await user.click(screen.getByRole('button', { name: 'Cancel publication' }))
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('textbox', { name: 'Why are you publishing this?' })).toHaveValue('Keep this reason')
  await user.click(screen.getByRole('button', { name: 'Retry publication check' }))
  expect(await screen.findByRole('button', { name: 'Publish' })).toBeEnabled()
  await user.click(screen.getByRole('button', { name: 'Cancel publication' }))
  await user.click(await screen.findByRole('button', { name: 'Discard changes' }))
  expect(screen.queryByRole('textbox', { name: 'Why are you publishing this?' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Publish document' })).toBeVisible()
})

it('preserves a denied withdrawal reason and guards switching to a correction', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, withdrawPublication } = clients()
  withdrawPublication.mockRejectedValueOnce(new Error('Decision denied'))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Publish document' }))
  await user.type(screen.getByRole('textbox', { name: 'Why are you publishing this?' }), 'Approved release')
  await user.click(screen.getByRole('button', { name: 'Publish' }))
  await user.click(await screen.findByRole('button', { name: 'Withdraw publication' }))
  await user.type(screen.getByRole('textbox', { name: 'Decision reason' }), 'Superseded instructions')
  await user.click(screen.getByRole('button', { name: 'Withdraw' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Decision denied')
  expect(screen.getByRole('textbox', { name: 'Decision reason' })).toHaveValue('Superseded instructions')
  await user.click(screen.getByRole('button', { name: 'Publish correction' }))
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('textbox', { name: 'Decision reason' })).toHaveValue('Superseded instructions')
  await user.click(screen.getByRole('button', { name: 'Withdraw' }))
  expect(await screen.findByText('Published version withdrawn. Authorized MSP staff can still view it.')).toBeVisible()
  expect(screen.queryByRole('textbox', { name: 'Decision reason' })).not.toBeInTheDocument()
})

it('freezes publication inputs during submission and preserves the draft after denial', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, publish } = clients()
  let rejectPublication!: (error: Error) => void
  publish.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectPublication = reject }))
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Publish document' }))
  await user.type(screen.getByRole('textbox', { name: 'Why are you publishing this?' }), 'Retain on failure')
  await user.click(screen.getByRole('button', { name: 'Publish' }))
  expect(screen.getByRole('textbox', { name: 'Why are you publishing this?' })).toBeDisabled()
  expect(screen.getByRole('combobox', { name: 'Who can see it?' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Cancel publication' })).toBeDisabled()
  await act(async () => { rejectPublication(new Error('Publication denied')); await Promise.resolve() })
  expect(await screen.findByRole('alert')).toHaveTextContent('Publication denied')
  expect(screen.getByRole('textbox', { name: 'Why are you publishing this?' })).toHaveValue('Retain on failure')
  expect(screen.getByRole('button', { name: 'Publish' })).toBeEnabled()
})

it('does not reopen a publication after its pending read is closed', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, publication, getPublication } = clients()
  documents.list = vi.fn().mockResolvedValue({ results: [{ ...document, publications: [publication], publication_count: 1 }], count: 1 })
  let resolveRead!: (value: typeof publication) => void
  getPublication.mockImplementationOnce(() => new Promise((resolve) => { resolveRead = resolve }))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Published ·/ }))
  await user.click(screen.getByRole('button', { name: 'Close published version' }))
  await act(async () => { resolveRead(publication); await Promise.resolve() })
  expect(screen.queryByRole('button', { name: 'Close published version' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /Published ·/ })).toBeVisible()
})

it('retries a denied publication read and separates retained downloads from content and history', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, publication, getPublication } = clients()
  documents.list = vi.fn().mockResolvedValue({ results: [{ ...document, publications: [publication], publication_count: 1 }], count: 1 })
  getPublication.mockRejectedValueOnce(new Error('Private server details'))
  getPublication.mockResolvedValueOnce({ ...publication, artifacts: [...publication.artifacts, { id: 'retained-1', kind: 'attachment', filename: 'retained-checklist.txt', media_type: 'text/plain', size: 42, checksum: 'd'.repeat(64), source_attachment_id: 'attachment-1' }] })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Published ·/ }))
  expect(await screen.findByRole('alert')).toHaveTextContent('This published version could not be loaded.')
  expect(screen.queryByText('Private server details')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByRole('region', { name: 'Content' })).toHaveTextContent('Firewall')
  expect(screen.queryByRole('link', { name: 'Download PDF' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Downloads' }))
  expect(screen.queryByRole('region', { name: 'Content' })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /retained-checklist.txt/ })).toHaveAttribute('href', '/documents/doc-1/publications/publication-1/artifacts/retained-1/download')
  expect(screen.getByRole('link', { name: 'Download version details' })).toHaveAttribute('href', '/documents/doc-1/publications/publication-1/manifest')
  await user.click(screen.getByRole('button', { name: 'History' }))
  expect(screen.getByRole('region', { name: 'Publication history' })).toHaveTextContent('Approved for operations')
  await user.click(screen.getByRole('button', { name: 'Close published version' }))
  await waitFor(() => expect(screen.getByRole('button', { name: /Published ·/ })).toHaveFocus())
  expect(getPublication).toHaveBeenCalledTimes(2)
})

it('keeps lifecycle decision drafts while browsing publication sections', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, publication } = clients()
  documents.list = vi.fn().mockResolvedValue({ results: [{ ...document, publications: [publication], publication_count: 1 }], count: 1 })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Published ·/ }))
  await user.click(await screen.findByRole('button', { name: 'Withdraw publication' }))
  await user.type(screen.getByRole('textbox', { name: 'Decision reason' }), 'Keep the reason across sections')
  await user.click(screen.getByRole('button', { name: 'History' }))
  await user.click(screen.getByRole('button', { name: 'Downloads' }))
  expect(screen.getByRole('textbox', { name: 'Decision reason' })).toHaveValue('Keep the reason across sections')
  expect(screen.getByText('No additional files were retained with this publication.')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Close published version' }))
  await user.click(await screen.findByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('textbox', { name: 'Decision reason' })).toHaveValue('Keep the reason across sections')
})

it('keeps the file workspace open during upload and supports retry after denial', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, uploadAttachment } = clients()
  let rejectUpload!: (error: Error) => void
  uploadAttachment.mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectUpload = reject }))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: /Files/ }))
  const file = new File(['notes'], 'notes.txt', { type: 'text/plain' })
  await user.upload(screen.getByLabelText('Attachment'), file)
  expect(screen.getByRole('button', { name: 'Close files' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Documents' }))
  expect(await screen.findByRole('dialog')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Discard changes' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Keep editing' }))
  await act(async () => { rejectUpload(new Error('Upload denied')); await Promise.resolve() })
  expect(await screen.findByRole('alert')).toHaveTextContent('Upload denied')
  expect(screen.getByRole('heading', { name: 'Files' })).toBeVisible()
  await user.upload(screen.getByLabelText('Attachment'), file)
  expect(await screen.findByRole('link', { name: /notes.txt/ })).toBeVisible()
  expect(uploadAttachment).toHaveBeenCalledTimes(2)
  await user.click(screen.getByRole('button', { name: 'Close files' }))
  await waitFor(() => expect(screen.getByRole('button', { name: /Files \(1\)/ })).toHaveFocus())
})

it('protects a new document draft when returning to the library', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: 'New document' }))
  await user.type(screen.getByLabelText('Document title'), 'Unfinished migration plan')
  await user.type(screen.getByRole('textbox', { name: 'Document Markdown' }), 'Keep this draft')
  await user.click(screen.getByRole('button', { name: 'Close document' }))

  expect(await screen.findByRole('dialog')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByLabelText('Document title')).toHaveValue('Unfinished migration plan')
  expect(screen.getByRole('textbox', { name: 'Document Markdown' })).toHaveValue('Keep this draft')

  await user.click(screen.getByRole('button', { name: 'Close document' }))
  await user.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(await screen.findByRole('heading', { name: 'Documents', level: 1 })).toBeVisible()
})

it('protects settings and inline content drafts before switching or cancelling', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Document settings' }))
  await user.clear(screen.getByLabelText('Title'))
  await user.type(screen.getByLabelText('Title'), 'Unfinished firewall title')
  await user.click(screen.getByRole('button', { name: 'Files' }))
  expect(await screen.findByRole('dialog')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByLabelText('Title')).toHaveValue('Unfinished firewall title')

  await user.click(screen.getByRole('button', { name: 'Files' }))
  await user.click(screen.getByRole('button', { name: 'Discard changes' }))
  expect(await screen.findByRole('heading', { name: 'Files' })).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Close files' }))
  await user.click(screen.getByRole('button', { name: 'Edit this content' }))
  const editor = await screen.findByRole('textbox', { name: 'Document Markdown' })
  await user.clear(editor)
  await user.type(editor, '# Unfinished content')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(await screen.findByRole('dialog')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Keep editing' }))
  expect(screen.getByRole('textbox', { name: 'Document Markdown' })).toHaveValue('# Unfinished content')
})

it('keeps departure blocked until a document save has a known result', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, updateDocument } = clients()
  let resolveUpdate!: (record: Awaited<ReturnType<typeof updateDocument>>) => void
  updateDocument.mockImplementationOnce(() => new Promise((resolve) => { resolveUpdate = resolve }))
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)

  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Document settings' }))
  await user.clear(screen.getByLabelText('Title'))
  await user.type(screen.getByLabelText('Title'), 'Saved firewall title')
  await user.click(screen.getByRole('button', { name: 'Save settings' }))
  await user.click(screen.getByRole('button', { name: 'Documents' }))

  expect(await screen.findByRole('dialog')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Discard changes' })).toBeDisabled()
  await act(async () => {
    resolveUpdate({ ...document, title: 'Saved firewall title', base_revision_id: 'revision-1', current_revision_id: 'revision-2', revision_number: 2 })
    await Promise.resolve()
  })
  const continueButton = await screen.findByRole('button', { name: 'Continue' })
  expect(continueButton).toBeEnabled()
  await user.click(continueButton)
  expect(await screen.findByRole('heading', { name: 'Documents', level: 1 })).toBeVisible()
})

it('reviews a promoted template update with the Git content fences', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, getDocument } = clients()
  const enrolled = { ...document, content_id: 'content-1', content_authority: 'repository' as const, template_enrollment_id: 'enrollment-1', template_applied_revision_id: 'template-revision-1', template_source_id: 'doc-source' }
  const preview = { enrollment_id: 'enrollment-1', applied_revision_id: 'template-revision-1', current_revision: 1, available_revision: 2, up_to_date: false, added: [], changed: [{ source_block_id: 'source-section', source_revision_id: 'source-revision-2', checksum: 'checksum-2', kind: 'rich_text' as const, name: 'Shared checklist', depth: 0, mode: 'pinned' as const }], removed: [], conflicts: [], base_commit: 'a'.repeat(40), composition_digest: 'b'.repeat(64), reused_sections: [] }
  documents.list = vi.fn().mockResolvedValue({ results: [enrolled], count: 1 })
  documents.previewTemplateRollout = vi.fn().mockResolvedValue(preview)
  let applied = false
  documents.getRepositoryContent = vi.fn().mockImplementation(() => Promise.resolve({
    id: 'content-1', title: enrolled.title, kind: 'document', indexed_commit: 'a'.repeat(40),
    sanitized_html: `<p>${applied ? 'Updated pinned template instructions.' : 'Original pinned template instructions.'}</p>`,
    entity_context: [],
  }))
  const apply = vi.fn().mockImplementation(() => {
    applied = true
    return Promise.resolve({ ...preview, current_revision: 2, up_to_date: true })
  })
  documents.applyTemplateRollout = apply
  getDocument.mockResolvedValue({ ...enrolled })
  render(<Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Synthetic client', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await screen.findByText('Original pinned template instructions.')
  await user.click(await screen.findByRole('button', { name: 'Check template updates' }))
  await user.click(await screen.findByRole('button', { name: 'Apply update' }))
  await waitFor(() => expect(apply).toHaveBeenCalledWith(
    { organizationId: 'org-1' }, 'enrollment-1', 'template-revision-1', {}, 2,
    { expected_base: 'a'.repeat(40), expected_composition: 'b'.repeat(64) },
  ))
  expect(apply).toHaveBeenCalledTimes(1)
  await screen.findByText('Updated pinned template instructions.')
})

it('binds a Git template enrollment to the reviewed source definition', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, instantiateTemplate } = clients()
  documents.listTemplateLibrary = vi.fn().mockResolvedValue({ results: [{
    ...sourceDocument, content_authority: 'repository', source_state: 'ready', definition_sha256: 'a'.repeat(64),
  }], count: 1 })
  render(<Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} />)
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Knowledge view' }), 'templates')
  await user.click(await screen.findByRole('button', { name: 'Use template' }))
  await user.click(screen.getByRole('button', { name: 'Create document' }))
  await waitFor(() => expect(instantiateTemplate).toHaveBeenCalledWith(
    { organizationId: 'org-1' }, 'doc-source', 'Acme — Shared checklist', 'policy', {}, 'a'.repeat(64),
  ))
})

it('offers retained diagram graphics alongside the signed publication downloads', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, publication, getPublication } = clients()
  documents.list = vi.fn().mockResolvedValue({ results: [{ ...document, publications: [publication], publication_count: 1 }], count: 1 })
  getPublication.mockResolvedValue({ ...publication, artifacts: [
    ...publication.artifacts,
    { id: 'svg-1', kind: 'diagram_svg', filename: 'diagram-001.svg', media_type: 'image/svg+xml', size: 200, checksum: 'd'.repeat(64), source_attachment_id: null },
    { id: 'png-1', kind: 'diagram_png', filename: 'diagram-001.png', media_type: 'image/png', size: 300, checksum: 'e'.repeat(64), source_attachment_id: null },
  ] })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Published ·/ }))
  await user.click(await screen.findByRole('button', { name: 'Downloads' }))
  expect(screen.getByRole('link', { name: /diagram-001.svg/ })).toHaveAttribute('href', '/documents/doc-1/publications/publication-1/artifacts/svg-1/download')
  expect(screen.getByRole('link', { name: /diagram-001.png/ })).toHaveAttribute('href', '/documents/doc-1/publications/publication-1/artifacts/png-1/download')
  expect(screen.queryByText('No additional files were retained with this publication.')).not.toBeInTheDocument()
})

it('shows retained publication graphics from authorized artifact URLs with their accessible source', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, publication, getPublication } = clients()
  documents.list = vi.fn().mockResolvedValue({ results: [{ ...document, publications: [publication], publication_count: 1 }], count: 1 })
  getPublication.mockResolvedValue({ ...publication,
    manifest: { ...publication.manifest, diagrams: [{ title: 'Recovery route', svg_artifact_id: 'svg-1' }] },
    sanitized_html: '<figure class="mermaid-diagram-export"><figcaption>Recovery route</figcaption><img alt="Recovery route" src="data:image/svg+xml;base64,dW50cnVzdGVk"><details><summary>Accessible diagram source</summary><pre><code>Client --&gt; Gateway</code></pre></details></figure><img src="https://untrusted.example.invalid/tracker" onerror="alert(1)">',
    artifacts: [...publication.artifacts, { id: 'svg-1', kind: 'diagram_svg', filename: 'diagram-001.svg', media_type: 'image/svg+xml', size: 200, checksum: 'd'.repeat(64), source_attachment_id: null }],
  })
  render(<Documentation workspace={null} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Published ·/ }))
  const image = await screen.findByRole('img', { name: 'Recovery route' })
  expect(image).toHaveAttribute('src', '/documents/doc-1/publications/publication-1/artifacts/svg-1/download')
  expect(screen.getAllByRole('img')).toHaveLength(1)
  expect(screen.getByText('Accessible diagram source')).toBeVisible()
  expect(window.document.querySelector('img[src^="data:"]')).toBeNull()
})

it('publishes a promoted organization document for its client with review retention', async () => {
  const user = userEvent.setup()
  vi.spyOn(window, 'confirm').mockReturnValue(true)
  const { documents, workspaces, publish } = clients()
  documents.list = vi.fn().mockResolvedValue({
    results: [{ ...document, content_authority: 'repository', content_id: 'content-1' }], count: 1,
  })
  render(<Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} />)
  await user.click(await screen.findByRole('button', { name: /Firewall standard/ }))
  await user.click(screen.getByRole('button', { name: 'Publish document' }))
  await user.selectOptions(screen.getByLabelText('Who can see it?'), 'client_visible')
  await user.selectOptions(screen.getByLabelText('How long should it be kept?'), 'review_on')
  await user.type(screen.getByLabelText('Review date'), '2027-01-15')
  await user.type(screen.getByLabelText('Why are you publishing this?'), 'Reviewed client release')
  await user.click(screen.getByRole('button', { name: 'Publish' }))
  await waitFor(() => expect(publish).toHaveBeenCalledWith({ organizationId: 'org-1' }, 'doc-1', {
    reason: 'Reviewed client release', audience: 'client_visible', retention: 'review_on',
    retention_review_on: '2027-01-15', supersedes_id: null,
  }))
})

it('uses the correction submit control for a retained promoted client publication', async () => {
  const user = userEvent.setup()
  const { documents, workspaces, publication } = clients()
  documents.list = vi.fn().mockResolvedValue({
    results: [{ ...document, content_authority: 'repository', content_id: 'content-1' }], count: 1,
  })
  documents.getPublication = vi.fn().mockResolvedValue({ ...publication, audience: 'client_visible' })
  testingRender(<ApplicationRouter initialPath="/workspaces/organizations/org-1/documentation?document=doc-1&publication=publication-1"><Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} initialDocumentId="doc-1" /></ApplicationRouter>)
  await user.click(await screen.findByRole('button', { name: 'Publish correction' }))
  await user.type(screen.getByLabelText('Why are you publishing this?'), 'Correct retained client publication')
  expect(screen.getByLabelText('Who can see it?')).toHaveValue('client_visible')
  expect(screen.getByRole('button', { name: 'Publish correction' })).toBeEnabled()
  expect(screen.queryByRole('button', { name: 'Publish' })).not.toBeInTheDocument()
})

it('opens the exact newly enrolled native document from the template library', async () => {
  const user = userEvent.setup()
  const { documents, workspaces } = clients()
  const source = { content_id: 'native-enrolled', path: 'docs/native-enrolled.md', kind: 'document' as const, title: 'Native enrolled document', markdown: 'Independent introduction.\n', source: '', source_blob: 'b'.repeat(40), accepted_commit: 'a'.repeat(40), indexed_commit: 'a'.repeat(40) }
  vi.spyOn(browserRepositoryClient, 'templates').mockResolvedValue({ results: [{ id: 'template', title: 'Native template', definition_sha256: 'c'.repeat(64), sections: [] }], count: 1, page: 1, page_size: 25, has_more: false })
  const enrollment = vi.spyOn(browserRepositoryClient, 'enrollTemplate').mockImplementation(() => new Promise(resolve => window.setTimeout(() => resolve(source), 30)))
  const read = vi.spyOn(browserRepositoryClient, 'source').mockImplementation(() => new Promise(resolve => window.setTimeout(() => resolve(source), 30)))
  const list = vi.spyOn(browserRepositoryClient, 'list').mockResolvedValue({ results: [], accepted_commit: source.accepted_commit, indexed_commit: source.indexed_commit, count: 0, has_more: false })
  const attachments = vi.spyOn(browserRepositoryClient, 'listAttachments').mockResolvedValue({ results: [], count: 0, page: 1, page_size: 25, has_more: false })
  try {
    render(<StrictMode><Documentation workspace={{ kind: 'organization', id: 'org-1', name: 'Acme', classifications: ['client'], capabilities: ['documentation'], organization: null }} client={documents} workspaceClient={workspaces} initialDocumentId={null} /></StrictMode>)
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Knowledge view' }), 'templates')
    await user.click(await screen.findByRole('button', { name: 'Use Git-backed template' }))
    await user.click(screen.getByRole('button', { name: 'Create Git-backed document' }))
    await waitFor(() => expect(window.location.search).toContain('repository=native-enrolled'))
    expect(await screen.findByLabelText('Document Markdown')).toHaveValue('Independent introduction.\n')
    expect(read).toHaveBeenCalledWith('native-enrolled', 'org-1', expect.any(AbortSignal))
  } finally { enrollment.mockRestore(); read.mockRestore(); list.mockRestore(); attachments.mockRestore() }
})
