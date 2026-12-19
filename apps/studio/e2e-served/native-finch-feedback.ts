// The normal Tasks link opens an A89 result through the real loopback content listener.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { expect as playwrightExpect, type Page } from '@playwright/test'
import type { NativeInteractiveResultReceipt } from '@sophia/contracts'
import { parseManagedExploreFeedback, parseManagedExploreFeedbackPreviewPermit } from '@sophia/contracts/validate'
import { tipSeenAt } from '../e2e/tip-seen.ts'
import {
  setNativeFinchTestIdentity,
  withNativeFinchStudio,
  type NativeFinchStudioFixture,
} from './native-finch-tasks.ts'

const expect = playwrightExpect.configure({ timeout: 25_000 })

export interface NativeFinchSignedPreview extends NativeFinchStudioFixture {
  actorId: string
  commit: NativeInteractiveResultReceipt
  bindStudioOrigin: (studioOrigin: string) => void
}

export interface NativeFinchFeedbackFixture extends NativeFinchSignedPreview {
  retainFixtureVersion: () => Promise<string>
}

export async function nativeFeedbackPage(page: Page, origin: string, fixture: NativeFinchSignedPreview) {
  await page.route(
    (url) => url.protocol === 'https:' && url.origin !== fixture.previewOrigin,
    (route) => route.abort(),
  )
  await setNativeFinchTestIdentity(page, origin)
  await page.goto(`${origin}/p/${fixture.projectId}`)
  await page
    .getByRole('navigation', { name: 'Project views' })
    .getByRole('link', { name: 'Tasks', exact: true })
    .click()
  const draft = page.getByRole('link', { name: 'Open draft', exact: true })
  await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible()
  await page.locator(`button[data-task="${fixture.commit.taskId}"]`).click()
  await expect(draft).toBeVisible()
  await draft.click()
}

const b1 = (page: Page) => page.getByRole('region', { name: 'Prototype version 1', exact: true })

export async function openFeedback(page: Page, versionId: string) {
  await expect(page).toHaveURL((url) => url.pathname.endsWith(`/versions/${versionId}`))
  const frame = b1(page).frameLocator('iframe[title="Interactive prototype, version 1"]').frameLocator('iframe')
  await expect(frame.getByText('Simulation · no real assignments')).toBeVisible()
  const field = b1(page).getByRole('textbox', { name: 'Feedback on v1', exact: true })
  await expect(field).toBeEnabled()
  await expect(b1(page).getByRole('button', { name: 'Request a change', exact: true })).toHaveCount(0)
  return field
}

export function watchFeedback(page: Page, fixture: NativeFinchSignedPreview) {
  const { sessionId, versionId } = fixture.commit.result
  const path = `/api/v1/projects/${fixture.projectId}/explore/sessions/${sessionId}/versions/${versionId}/feedback`
  const permits = new Map<string, ReturnType<typeof parseManagedExploreFeedbackPreviewPermit>>()
  const posts: string[] = []
  page.on('response', async (response) => {
    if (new URL(response.url()).pathname !== `${path}/preview-permits` || response.status() !== 200) return
    const permit = parseManagedExploreFeedbackPreviewPermit(await response.json())
    permits.set(permit.viewId, permit)
  })
  page.on('request', (request) => {
    const pathname = new URL(request.url()).pathname
    if (request.method() === 'POST' && pathname.endsWith('/feedback')) posts.push(pathname)
  })
  return { path, permits, posts }
}

type FeedbackWatch = ReturnType<typeof watchFeedback>

export async function saveFeedback(page: Page, fixture: NativeFinchSignedPreview, watch: FeedbackWatch, text: string) {
  const document = page.frames().find((frame) => {
    const url = new URL(frame.url())
    return url.origin === fixture.previewOrigin && url.pathname.endsWith('/document.html')
  })
  const token = document && new URL(document.url()).pathname.split('/').at(-2)
  assert.ok(token)
  const renderedViewId = createHash('sha256').update(token).digest('hex')
  const save = b1(page).getByRole('button', { name: 'Save feedback', exact: true })
  await expect(save).toBeEnabled()
  const [submitted] = await Promise.all([
    page.waitForResponse(
      (response) => new URL(response.url()).pathname === watch.path && response.request().method() === 'POST',
    ),
    save.click(),
  ])
  assert.equal(submitted.status(), 202)
  const receipt = parseManagedExploreFeedback(await submitted.json())
  const { sessionId, versionId, manifestSha256, entrySha256 } = fixture.commit.result
  const permit = watch.permits.get(receipt.target.viewId)
  assert.ok(permit)
  assert.equal(permit.versionId, versionId)
  assert.equal(receipt.target.viewId, renderedViewId)
  assert.equal(receipt.projectId, fixture.projectId)
  assert.equal(receipt.actorId, fixture.actorId)
  assert.equal(receipt.sessionId, sessionId)
  assert.equal(receipt.versionId, versionId)
  assert.equal(receipt.text, text)
  assert.deepEqual(receipt.target, { scope: 'version', viewId: permit.viewId, manifestSha256, entrySha256 })
  assert.equal(watch.posts.at(-1), watch.path)
  return receipt
}

async function feedbackAtWidth(page: Page, origin: string, fixture: NativeFinchFeedbackFixture, width: number) {
  const { versionId } = fixture.commit.result
  const watch = watchFeedback(page, fixture)
  await nativeFeedbackPage(page, origin, fixture)
  const field = await openFeedback(page, versionId)
  const text = `Fixture on ${String(width)}. Keep acknowledgement before assignment.`
  await field.fill(text)
  await page.reload()
  await openFeedback(page, versionId)
  await expect(field).toHaveValue(text)
  const fixtureVersionId = await fixture.retainFixtureVersion()
  await page.reload()
  await openFeedback(page, versionId)
  await expect(field).toHaveValue(text)
  if (width === 390) await b1(page).getByRole('button', { name: 'Back to versions' }).click()
  await expect(page.getByRole('button', { name: 'Open v2 · Latest' })).toBeVisible()
  if (width === 390) await page.reload()
  await openFeedback(page, versionId)
  await expect(field).toHaveValue(text)
  const { id: receiptId } = await saveFeedback(page, fixture, watch, text)
  const history = b1(page).getByRole('region', { name: 'Saved feedback on v1' })
  await expect(history.getByText(text, { exact: true })).toBeVisible()
  await expect(b1(page).getByRole('region', { name: 'Finch B2 revision' })).toHaveCount(0)
  const unsent = `Unsent fixture draft at ${String(width)}.`
  await field.fill(unsent)
  await page.reload()
  await openFeedback(page, versionId)
  await expect(history.getByText(text, { exact: true })).toBeVisible()
  await expect(b1(page).getByRole('region', { name: 'Finch B2 revision' })).toHaveCount(0)
  await expect(field).toHaveValue(unsent)
  assert.deepEqual(watch.posts, [watch.path])
  return { width, versionId, receiptId, fixtureVersionId }
}

export function exerciseNativeFinchFeedback(executable: string, fixture: NativeFinchFeedbackFixture) {
  return withNativeFinchStudio(
    executable,
    fixture,
    async (browser, origin) => {
      fixture.bindStudioOrigin(origin)
      const results = []
      for (const width of [1440, 390]) {
        const page = await browser.newPage({
          viewport: { width, height: 900 },
          storageState: tipSeenAt(origin),
          ignoreHTTPSErrors: true,
        })
        try {
          results.push(await feedbackAtWidth(page, origin, fixture, width))
        } finally {
          await page.close()
        }
      }
      return results
    },
    true,
  )
}
