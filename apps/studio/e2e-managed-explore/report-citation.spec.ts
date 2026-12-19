import { createHash } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import type { ArtifactVersion, ReportSourceList, SourceContent } from '@sophia/contracts'
import { PROJECT } from '../fixtures/data.ts'
import { fixtureSessionId, mockApi, projectRoute, v1 } from './api-fixture.ts'

const reportId = '00000000-0000-4000-8000-0000000000b1'
const reportVersion = '00000000-0000-4000-8000-0000000000b2'
const reportSource = '00000000-0000-4000-8000-0000000000b3'
const citationId = '00000000-0000-4000-8000-0000000000ce'
const citation = 'The vessel acknowledges the weekly exception before shore assigns follow-up.'
const report = `# Explore fixture report\n\nThe comparison relies on a saved project source [${citationId}].\n`

function content(sourceId: string, text: string): SourceContent {
  return {
    sourceId,
    text,
    mime: 'text/markdown',
    sha256: createHash('sha256').update(text).digest('hex'),
    byteLength: Buffer.byteLength(text),
    filename: 'fixture.md',
    disposition: 'inline',
    downloadUrl: null,
    expiresAt: null,
  }
}

async function serveReport(page: Page) {
  const markdown = content(reportSource, report)
  const version: ArtifactVersion = {
    id: reportVersion,
    artifactId: reportId,
    projectId: PROJECT,
    parentId: null,
    sourceId: reportSource,
    sourceHash: markdown.sha256,
    state: 'stable',
    previewId: null,
    format: 'markdown',
    exportEditability: 'source_editable',
    title: 'Explore fixture report',
  }
  const sources: ReportSourceList = {
    sources: [
      {
        sourceId: citationId,
        kind: 'input',
        provider: null,
        title: 'Fixture exception notes',
        url: null,
        coverage: null,
        originHttpStatus: null,
        limitations: [],
        mime: 'text/markdown',
        retrievedAt: null,
      },
    ],
  }
  await page.route(`**/api/v1/artifacts/${reportId}/versions`, (route) => route.fulfill({ json: [version] }))
  await page.route(`**/api/v1/sources/${reportSource}/content?*`, (route) => route.fulfill({ json: markdown }))
  const path = `/api/v1/artifacts/${reportId}/versions/${reportVersion}/sources`
  await page.route(`**${path}`, (route) => route.fulfill({ json: sources }))
  await page.route(`**${path}/${citationId}/content`, (route) => route.fulfill({ json: content(citationId, citation) }))
}

test('a report over Explore keeps its citation controls reachable and closes back to the same workspace', async ({
  page,
}) => {
  await page.route(
    (url) => !['127.0.0.1', 'localhost'].includes(url.hostname),
    (route) => route.abort(),
  )
  const calls = await mockApi(page, { existingVersions: true })
  await serveReport(page)
  const address = `${projectRoute}/explore/${fixtureSessionId}/versions/${v1.id}`
  await page.goto(`${address}?report=${reportId}&version=${reportVersion}`)
  await expect.poll(() => calls.sessionReads).toContain(fixtureSessionId)

  const pane = page.getByRole('complementary', { name: 'Explore fixture report' })
  await expect(pane).toBeVisible()
  await pane.getByRole('tab', { name: /Sources/ }).click({ timeout: 5000 })
  await pane.getByRole('button', { name: 'Show text of citation 1' }).click()
  await expect(pane.getByRole('region', { name: 'Text of citation 1' })).toHaveText(citation)
  const hide = pane.getByRole('button', { name: 'Hide text of citation 1' })
  await hide.press('Enter')
  await expect(pane.getByRole('button', { name: 'Show text of citation 1' })).toBeFocused()
  await expect(pane.getByRole('region', { name: 'Text of citation 1' })).toHaveCount(0)

  const workspace = page.getByRole('complementary', { name: 'Explore workspace' })
  if ((page.viewportSize()?.width ?? 0) <= 760) await expect(workspace).toHaveCount(0)
  else await expect(workspace).toBeVisible()
  await pane.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(pane).toHaveCount(0)
  await expect(workspace).toBeVisible()
  expect(new URL(page.url()).pathname).toBe(address)
})
