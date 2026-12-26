import assert from 'node:assert/strict'
import { expect as browserExpect, type Page, type Request, type Route } from '@playwright/test'
import type { ManagedExploreFeedback } from '@sophia/contracts'
import { parseManagedExploreFeedback } from '@sophia/contracts/validate'

const expect = browserExpect.configure({ timeout: 15_000 })
const b2 = (page: Page) => page.getByRole('region', { name: 'Prototype version 2', exact: true })
const editor = (page: Page) => b2(page).getByRole('textbox', { name: 'Feedback on v2', exact: true })
const save = (page: Page) => b2(page).getByRole('button', { name: 'Save feedback', exact: true })
const retry = (page: Page) => b2(page).getByRole('button', { name: 'Check original feedback', exact: true })
const words = 'Fictional B2 review: keep the chief engineer explanation before shore assignment.'
const newerDraft = 'Unsent B2 note for later review.'

interface Address {
  apiOrigin: string
  sessionPath: string
  actorId: string
  projectId: string
  sessionId: string
  version: { id: string; manifestSha256: string; entrySha256: string }
  expireView: (viewId: string) => Promise<void>
}

export async function assertSavedNativeB2Feedback(page: Page, versionId: string, receipt: ManagedExploreFeedback) {
  await expect(page).toHaveURL((url) => url.pathname.endsWith(`/versions/${versionId}`))
  const history = b2(page).getByRole('region', { name: 'Saved feedback on v2', exact: true })
  await expect(history.getByText(receipt.text, { exact: true })).toBeVisible()
  await expect(b2(page).getByRole('button', { name: 'Check revision terms', exact: true })).toHaveCount(0)
  await expect(b2(page).getByRole('button', { name: 'Request a change', exact: true })).toHaveCount(0)
}

function observedPost(request: Request) {
  const key = request.headers()['idempotency-key']
  const body: unknown = request.postDataJSON()
  assert.ok(key)
  assert.ok(typeof body === 'object' && body !== null && 'target' in body)
  const { target } = body
  assert.ok(typeof target === 'object' && target !== null && 'viewId' in target)
  assert.ok(typeof target.viewId === 'string')
  return { key, body, target, viewId: target.viewId }
}

function observeFeedback({ apiOrigin, sessionPath, version, expireView }: Address) {
  const path = `${sessionPath}/versions/${version.id}/feedback`
  const match = (url: URL) => url.origin === apiOrigin && url.pathname === path
  const isPost = (request: Request) => request.method() === 'POST' && match(new URL(request.url()))
  const posts: ReturnType<typeof observedPost>[] = []
  let lost: ManagedExploreFeedback | undefined
  const intercept = async (route: Route) => {
    const request = route.request()
    if (!isPost(request)) return route.continue()
    const post = observedPost(request)
    posts.push(post)
    if (posts.length === 1) {
      await expireView(post.viewId)
      return route.fulfill({ response: await route.fetch() })
    }
    if (posts.length === 2) {
      const response = await route.fetch()
      assert.equal(response.status(), 202)
      lost = parseManagedExploreFeedback(await response.json())
      return route.abort()
    }
    return route.continue()
  }
  return { posts, match, isPost, intercept, receipt: () => lost }
}

type Observer = ReturnType<typeof observeFeedback>

async function saveAfterStaleView(page: Page, observed: Observer, { actorId, projectId, sessionId, version }: Address) {
  await editor(page).fill(words)
  const stale = page.waitForResponse((response) => observed.isPost(response.request()))
  await save(page).click()
  assert.equal((await stale).status(), 409)
  await expect(save(page)).toBeDisabled()
  await expect(editor(page)).toHaveValue(words)
  assert.equal(observed.posts.length, 1)
  await b2(page).getByRole('button', { name: 'Reopen this version', exact: true }).click()
  await expect(save(page)).toBeEnabled()
  await Promise.all([page.waitForEvent('requestfailed', { predicate: observed.isPost }), save(page).click()])

  const receipt = observed.receipt()
  const [rejected, original] = observed.posts
  assert.ok(receipt && rejected && original)
  assert.notEqual(original.key, rejected.key)
  assert.notEqual(original.viewId, rejected.viewId)
  assert.deepEqual(original.target, {
    scope: 'version',
    viewId: receipt.target.viewId,
    manifestSha256: version.manifestSha256,
    entrySha256: version.entrySha256,
  })
  assert.deepEqual(
    [receipt.actorId, receipt.projectId, receipt.sessionId, receipt.versionId, receipt.operation, receipt.text],
    [actorId, projectId, sessionId, version.id, 'comment', words],
  )
  return { receipt, rejected, original }
}

export async function exerciseNativeB2Feedback(page: Page, address: Address) {
  const observed = observeFeedback(address)
  await expect(editor(page)).toBeEnabled()
  await expect(save(page)).toBeDisabled()
  await expect(b2(page).getByText('Approved · v2', { exact: true })).toHaveCount(0)
  await page.route(observed.match, observed.intercept)
  try {
    const { receipt, rejected, original } = await saveAfterStaleView(page, observed, address)
    await expect(retry(page)).toBeEnabled()
    await editor(page).fill(newerDraft)
    await page.reload()
    await expect(retry(page)).toBeEnabled()
    await expect(editor(page)).toHaveValue(newerDraft)
    await assertSavedNativeB2Feedback(page, address.version.id, receipt)
    assert.equal(observed.posts.length, 2)

    const replay = page.waitForResponse((response) => observed.isPost(response.request()))
    await retry(page).click()
    const replayed = await replay
    assert.equal(replayed.status(), 202)
    assert.deepEqual(parseManagedExploreFeedback(await replayed.json()), receipt)
    assert.deepEqual(observed.posts, [rejected, original, original])
    await expect(save(page)).toBeEnabled()
    await expect(retry(page)).toHaveCount(0)
    await expect(editor(page)).toHaveValue(newerDraft)
    await expect(b2(page).getByText('Approved · v2', { exact: true })).toHaveCount(0)
    return receipt
  } finally {
    await page.unroute(observed.match, observed.intercept)
  }
}
