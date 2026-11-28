import AxeBuilder from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'
import { expect, type Page } from '@playwright/test'
import type { RepositorySource } from '../src/documentation/repositoryApi'

async function saveToGit(page: Page, endpoint: string): Promise<RepositorySource> {
  const responsePromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === endpoint && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  const response = await responsePromise
  expect(response.status()).toBe(200)
  const saved = await response.json() as RepositorySource
  expect(saved.accepted_commit).toMatch(/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/)
  expect(saved.indexed_commit).toBe(saved.accepted_commit)
  await expect(page.getByRole('status')).toHaveText('Saved.')
  return saved
}

async function expectMarkdown(page: Page, markdown: string) {
  await page.getByRole('tab', { name: 'Markdown', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Markdown source', exact: true })).toHaveValue(markdown)
  await page.getByRole('tab', { name: 'Editor', exact: true }).click()
}

async function writeMarkdown(page: Page, markdown: string) {
  await page.getByRole('tab', { name: 'Markdown', exact: true }).click()
  await page.getByRole('textbox', { name: 'Markdown source', exact: true }).fill(markdown)
  await page.getByRole('tab', { name: 'Editor', exact: true }).click()
}

async function readMarkdown(page: Page) {
  await page.getByRole('tab', { name: 'Markdown', exact: true }).click()
  const markdown = await page.getByRole('textbox', { name: 'Markdown source', exact: true }).inputValue()
  await page.getByRole('tab', { name: 'Editor', exact: true }).click()
  return markdown
}

/** Use the real session, HTTP routes, PostgreSQL projection, and managed Git. */
export async function rehearseRepositoryContent(page: Page, organizationId: string) {
  const documentation = `/workspaces/organizations/${organizationId}/documentation`
  const graph = `/api/v1/workspaces/organizations/${organizationId}/content-graph`
  const endpoint = `${graph}/authoring`
  const initialBody = '# Device setup\n\nInitial Git instructions.\n'
  const currentBody = '# Device setup\n\nReviewed enrollment instructions.\n'
  const proposedBody = '# Device setup\n\nReviewed repair instructions.\n'

  await page.goto(documentation)
  const libraryMore = page.locator('.knowledge-page-header .document-more-menu')
  await libraryMore.getByText('More', { exact: true }).click()
  await libraryMore.getByRole('button', { name: 'Repository content', exact: true }).click()
  await page.getByRole('button', { name: 'New document' }).click()
  await page.getByLabel('Title', { exact: true }).fill('Live Git setup guide')
  await page.getByText('Source details', { exact: true }).click()
  await page.getByLabel('Repository path', { exact: true }).fill('docs/live-git-setup.md')
  await writeMarkdown(page, initialBody)
  const created = await saveToGit(page, endpoint)
  expect(created.markdown).toBe(initialBody)
  // A fresh Git-only document is discoverable in the ordinary library too.
  await page.goto(documentation)
  await page.getByRole('button', { name: /Live Git setup guide/ }).click()
  await expectMarkdown(page, initialBody)
  await expect(page).toHaveURL(new RegExp(`repository=${created.content_id}`))
  const directLink = `${documentation}?repository=${created.content_id}`

  // Reopening must read the saved Git file, including after a browser reload.
  await page.goto(directLink)
  await expectMarkdown(page, initialBody)
  await page.reload()
  await expectMarkdown(page, initialBody)

  // Two tabs start from the same revision. The second save must compare versions
  // and retain its draft until the user explicitly rebases and saves again.
  const secondPage = await page.context().newPage()
  try {
    await secondPage.goto(directLink)
    await expectMarkdown(secondPage, initialBody)
    await writeMarkdown(page, currentBody)
    const current = await saveToGit(page, endpoint)
    expect(current.accepted_commit).not.toBe(created.accepted_commit)
    await writeMarkdown(secondPage, proposedBody)
    const conflictPromise = secondPage.waitForResponse((response) =>
      new URL(response.url()).pathname === endpoint && response.request().method() === 'POST')
    await secondPage.getByRole('button', { name: 'Save', exact: true }).click()
    expect((await conflictPromise).status()).toBe(409)
    const conflict = secondPage.getByRole('alert')
    await expect(conflict).toContainText('This document changed after you opened it.')
    await expect(conflict).toContainText(initialBody.trim())
    await expect(conflict).toContainText(currentBody.trim())
    await expect(conflict).toContainText(proposedBody.trim())
    await expectMarkdown(secondPage, proposedBody)
    await secondPage.getByRole('button', { name: 'Use current as base and review my draft' }).click()
    await expect(secondPage.getByRole('status')).toHaveText('Your draft is retained with the latest version as its base. Review it before saving.')
    await expectMarkdown(secondPage, proposedBody)
    const rebased = await saveToGit(secondPage, endpoint)
    expect(rebased.accepted_commit).not.toBe(current.accepted_commit)
  } finally {
    await secondPage.close()
  }

  await page.goto(directLink)
  await expectMarkdown(page, proposedBody)
  // Source and repository listing load independently. Finish the listing before
  // asserting a single upload status, then verify the actual scanned intake.
  await expect(page.getByRole('button', { name: 'New document', exact: true })).toBeEnabled()
  const attachmentResponse = page.waitForResponse(response =>
    new URL(response.url()).pathname === `${endpoint}/${created.content_id}/attachments`
      && response.request().method() === 'POST')
  await page.getByLabel('Attach file to saved document').setInputFiles({
    name: 'live-git-setup.txt', mimeType: 'text/plain', buffer: Buffer.from('Live device setup details.'),
  })
  expect((await attachmentResponse).status()).toBe(201)
  await expect(page.getByRole('status')).toContainText('Save to keep its link')
  const linkedBody = await readMarkdown(page)
  expect(linkedBody).toMatch(/\[live-git-setup\.txt\]\(tekdocs:\/\/attachment\/[0-9a-f-]{36}\)/)
  const beforeSavingLink = await page.request.get(`${endpoint}/${created.content_id}`)
  expect(beforeSavingLink.status()).toBe(200)
  expect((await beforeSavingLink.json() as RepositorySource).markdown).toBe(proposedBody)
  const saved = await saveToGit(page, endpoint)
  expect(saved.markdown).toBe(linkedBody)
  await page.reload()
  await expectMarkdown(page, linkedBody)
  await page.getByText(/Files \(\d+\)/).click()
  await expect(page.getByText('Linked in current Markdown')).toBeVisible()

  // A saved export excludes a later unsaved draft and names its actual Git commit.
  await writeMarkdown(page, `${linkedBody}\nUnsaved browser-only text.\n`)
  const exportPromise = page.waitForResponse((response) =>
    new URL(response.url()).pathname === `${graph}/documents/${created.content_id}/export/html`)
  const downloadPromise = page.waitForEvent('download')
  await page.getByText('File exports', { exact: true }).click()
  await page.getByRole('button', { name: 'Download saved HTML' }).click()
  const exported = await exportPromise
  expect(exported.status()).toBe(200)
  expect(exported.headers()['x-tekdocs-repository-commit']).toBe(saved.accepted_commit)
  expect(exported.headers()['cache-control']).toBe('private, no-store')
  const download = await downloadPromise
  try {
    expect(download.suggestedFilename()).toBe('repository-document.html')
    expect(await download.failure()).toBeNull()
    // Chromium can expose an empty response.text() for a fetch consumed as a
    // Blob. Verify the actual file delivered to the user instead.
    const downloadPath = await download.path()
    expect(downloadPath).not.toBeNull()
    const html = await readFile(downloadPath, 'utf8')
    expect(html).toContain('Reviewed repair instructions.')
    expect(html).not.toContain('Unsaved browser-only text.')
  } finally {
    await download.delete()
  }
  await writeMarkdown(page, linkedBody)

  // Configure monitoring on the newly authored Git-only document through the
  // visible editor, then reload it from the retained SQL settings.
  await page.getByText('Document tools', { exact: true }).click()
  await page.getByRole('button', { name: 'Web source', exact: true }).click()
  await page.getByLabel('Public document URL').fill('https://example.invalid/live-git-setup.md')
  await page.getByLabel('Source format').selectOption('markdown')
  await page.getByLabel('Check every (minutes)').fill('180')
  await page.getByLabel('Check automatically').uncheck()
  const sourcePath = `${endpoint}/${created.content_id}/remote-source`
  const sourceSaved = page.waitForResponse(response =>
    new URL(response.url()).pathname === sourcePath && response.request().method() === 'PUT')
  await page.getByRole('button', { name: 'Save source', exact: true }).click()
  expect((await sourceSaved).status()).toBe(201)
  // The response can arrive before React commits the saved source as the new
  // baseline. Wait for the real dirty-state control before navigating.
  await expect(page.getByRole('button', { name: 'Save source', exact: true })).toBeDisabled()
  await page.goto(directLink)
  await page.getByText('Document tools', { exact: true }).click()
  await page.getByRole('button', { name: 'Web source', exact: true }).click()
  await expect(page.getByLabel('Public document URL')).toHaveValue('https://example.invalid/live-git-setup.md')
  await expect(page.getByLabel('Source format')).toHaveValue('markdown')
  await expect(page.getByLabel('Check every (minutes)')).toHaveValue('180')
  await expect(page.getByLabel('Check automatically')).not.toBeChecked()

  // The same authenticated owner cannot resolve an organization document in MSP scope.
  const foreignScope = await page.request.get(`/api/v1/workspaces/msp/content-graph/authoring/${created.content_id}`)
  expect(foreignScope.status()).toBe(404)

  const viewport = page.viewportSize()
  try {
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByLabel('Markdown body')).toBeVisible()
    // Wait for the shell's 150ms desktop-to-mobile margin transition.
    await expect(page.locator('.app-body')).toHaveCSS('margin-left', '0px')
    const size = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth }))
    expect(size.scroll).toBeLessThanOrEqual(size.width + 1)
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([])
  } finally {
    if (viewport) await page.setViewportSize(viewport)
  }
}
