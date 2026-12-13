import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect as browserExpect, type Page, type Request, type Route } from '@playwright/test'
import type { ManagedExploreApprovalRequest, NativeInteractiveRevisionResultPointer } from '@sophia/contracts'
import { exploreResultPath } from '../src/app/route.ts'
import { tipSeenAt } from '../e2e/tip-seen.ts'
import {
  setNativeFinchTestIdentity,
  withNativeFinchStudio,
  type NativeFinchStudioFixture,
} from './native-finch-tasks.ts'

export interface NativeFinchApprovalFixture extends NativeFinchStudioFixture {
  parentNumber: number
  child: NativeInteractiveRevisionResultPointer
  revision: number
  bindStudioOrigin: (origin: string) => void
  expireView: (viewId: string) => Promise<() => Promise<void>>
  revokeChild: () => Promise<void>
}

const expect = browserExpect.configure({ timeout: 20_000 })
const retryApproval = (page: Page) => page.getByRole('button', { name: 'Retry same approval', exact: true })
const earlierCriterion = 'Earlier approval criteria for the stale view.'
const approve = (page: Page) => page.getByRole('button', { name: 'Approve this version', exact: true })
const version = (page: Page, number: number) =>
  page.getByRole('region', { name: `Prototype version ${String(number)}`, exact: true })
const content = (page: Page, number: number) =>
  version(page, number)
    .frameLocator(`iframe[title="Interactive prototype, version ${String(number)}"]`)
    .frameLocator('iframe')
const criteriaField = (page: Page, number: number) =>
  version(page, number).getByRole('textbox', { name: `Acceptance criteria for v${String(number)}`, exact: true })

const buildEntries = (page: Page) =>
  page
    .getByRole('button', { name: /Open in Build|Build handoff/u })
    .or(page.getByRole('link', { name: /Open in Build|Build handoff/u }))

async function expectBuildClosed(page: Page) {
  await expect(page.getByRole('region', { name: 'Build handoff', exact: true })).toHaveCount(0)
  await expect(page.getByText(/^Opening the Build handoff…$|^The Build handoff is unavailable\./u)).toHaveCount(0)
}

async function guardBuild(page: Page) {
  await expect(buildEntries(page)).toHaveCount(0)
  await expectBuildClosed(page)
}

function viewIdOf(page: Page, previewOrigin: string) {
  const document = page.frames().find((frame) => {
    const url = new URL(frame.url())
    return url.origin === previewOrigin && url.pathname.endsWith('/document.html')
  })
  const token = document && new URL(document.url()).pathname.split('/').at(-2)
  assert.ok(token)
  return createHash('sha256').update(token).digest('hex')
}

function observeRequests(page: Page, path: string) {
  const approvals: { key: string | undefined; body: unknown }[] = []
  const build: string[] = []
  page.on('request', (request) => {
    const pathname = new URL(request.url()).pathname
    if (pathname === path && request.method() === 'POST') {
      approvals.push({ key: request.headers()['idempotency-key'], body: request.postDataJSON() as unknown })
    }
    if (/\/handoff(?:\/|$)/u.test(pathname)) build.push(pathname)
  })
  return { approvals, build }
}

async function openChild(page: Page, origin: string, fixture: NativeFinchApprovalFixture) {
  const { projectId, child, parentNumber } = fixture
  const draft = 'Keep the engine acknowledgement. This B1 feedback is still a draft.'
  const parentPath = exploreResultPath({ projectId, sessionId: child.sessionId, versionId: child.parentVersionId })
  await page.goto(origin + parentPath)
  await expect(page.getByRole('complementary', { name: 'Explore workspace' })).toBeVisible({ timeout: 60_000 })
  const feedback = version(page, parentNumber).getByRole('textbox', { name: `Feedback on v${String(parentNumber)}` })
  await expect(feedback).toBeEnabled()
  await expect(approve(page)).toHaveCount(0)
  await guardBuild(page)
  await feedback.fill(draft)
  await moveVersion(page, child.lineageRevision, ' · Latest')
  await expect(page).toHaveURL((url) => url.pathname.endsWith(`/versions/${child.versionId}`))
  return { draft, feedback, parentPath }
}

async function moveVersion(page: Page, number: number, tag = '') {
  const back = page.getByRole('button', { name: 'Back to versions', exact: true })
  if (await back.isVisible()) await back.press('Enter')
  await page.getByRole('button', { name: `Open v${String(number)}${tag}`, exact: true }).press('Enter')
  await expect(version(page, number).getByRole('heading', { name: `Prototype v${String(number)}` })).toBeFocused()
}

async function blockUnservedDocument(page: Page, fixture: NativeFinchApprovalFixture) {
  const unserved = (url: URL) => url.origin === fixture.previewOrigin && url.pathname.endsWith('/document.html')
  const attempted = Promise.withResolvers<void>()
  await page.route(unserved, async (route) => {
    attempted.resolve()
    await route.abort()
  })
  return { attempted: attempted.promise, allow: () => page.unroute(unserved) }
}

async function openExactChild(page: Page, fixture: NativeFinchApprovalFixture) {
  await expect(
    content(page, fixture.child.lineageRevision).getByText('Role simulation · disposable page state'),
  ).toBeVisible()
  await expect(approve(page)).toBeEnabled()
  return viewIdOf(page, fixture.previewOrigin)
}

function isApprovalPost(request: Request, path: string) {
  return request.method() === 'POST' && new URL(request.url()).pathname === path
}

async function fetchWithExpiredView(route: Route, fixture: NativeFinchApprovalFixture, viewId: string) {
  await fixture.expireView(viewId)
  const response = await route.fetch()
  assert.equal(response.status(), 409)
  return response
}

async function deliverEarlierResponse(page: Page, original: Request, deliver: () => void, expectedStatus: number) {
  const delayed = page.waitForResponse((response) => response.request() === original)
  deliver()
  const response = await delayed
  assert.equal(response.status(), expectedStatus)
  assert.equal(await response.finished(), null)
  // Let the browser consume the delivered response before reloading the current workspace.
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => done())
        })
      }),
  )
}

async function stageEarlierApproval(
  page: Page,
  fixture: NativeFinchApprovalFixture,
  path: string,
  viewId: string,
  lateSuccess: boolean,
) {
  const first = Promise.withResolvers<Request>()
  const deliver = Promise.withResolvers<void>()
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      // The form already checked its view. Withdraw the lease before the signed POST is handled.
      const rejected = lateSuccess ? null : await fetchWithExpiredView(route, fixture, viewId)
      first.resolve(route.request())
      await deliver.promise
      await route.fulfill({ response: rejected ?? (await route.fetch()) })
    },
    { times: 1 },
  )
  const number = fixture.child.lineageRevision
  await criteriaField(page, number).fill(earlierCriterion)
  await approve(page).press('Enter')
  const original = await first.promise
  await moveVersion(page, fixture.parentNumber)
  await guardBuild(page)
  await moveVersion(page, number, ' · Latest')
  if (lateSuccess) {
    await page.route(
      (url) => url.pathname === path,
      async (route) => {
        const restore = await fixture.expireView(viewId)
        try {
          await route.fulfill({ response: await route.fetch() })
        } finally {
          await restore()
        }
      },
      { times: 1 },
    )
  }
  const retryResult = page.waitForResponse(
    (response) => response.request() !== original && isApprovalPost(response.request(), path),
  )
  await expect(retryApproval(page)).toBeEnabled()
  await retryApproval(page).press('Enter')
  assert.equal((await retryResult).status(), 409)
  await expect(approve(page)).toBeEnabled()

  return {
    original,
    release: async () => {
      await deliverEarlierResponse(page, original, deliver.resolve, lateSuccess ? 200 : 409)
    },
  }
}

const heldApproval = (page: Page) =>
  page.evaluate(() => {
    const storageKey = Object.keys(sessionStorage).find(
      (key) => key.startsWith('sophia.held.v1:') && key.includes('"native-approval"'),
    )
    return storageKey ? sessionStorage.getItem(storageKey) : null
  })

async function expectPendingApproval(page: Page, number: number, criteria: readonly string[]) {
  const title = `Approval awaiting confirmation · v${String(number)}`
  const pending = page.getByRole('region', { name: title, exact: true })
  const heading = pending.getByRole('heading', { name: title, level: 4, exact: true })
  const retry = pending.getByRole('button', { name: 'Retry same approval', exact: true })
  await expect(heading).toBeVisible()
  await expect(heading).toHaveAttribute('aria-live', 'polite')
  await expect(heading).toHaveAttribute('aria-atomic', 'true')
  await expect(pending.getByRole('status')).toHaveCount(0)
  await expect(retry).toBeVisible()
  await expect(retry).toHaveAccessibleDescription(title)
  assert.deepEqual(await pending.getByRole('listitem').allTextContents(), criteria)
  await expect(pending.getByRole('textbox')).toHaveCount(0)
  assert.ok(
    await pending.evaluate((element) => {
      const { left, right } = element.getBoundingClientRect()
      return left >= 0 && right <= window.innerWidth && element.scrollWidth <= element.clientWidth
    }),
  )
  return { pending, retry }
}

async function expectConfirmedApproval(
  page: Page,
  pending: Awaited<ReturnType<typeof expectPendingApproval>>['pending'],
) {
  const heading = page.getByRole('heading', { name: 'Approved criteria' })
  await expect(heading).toBeVisible()
  const confirmed = heading.locator('..')
  await expect(confirmed.getByRole('listitem')).toHaveText([earlierCriterion])
  await expect(pending.getByText(earlierCriterion, { exact: true })).toHaveCount(0)
}

function axScalar(value: unknown) {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : undefined
}

async function capturePendingAccessibility(page: Page, path: string, number: number) {
  const chrome = await page.context().newCDPSession(page)
  try {
    const { nodes } = await chrome.send('Accessibility.getFullAXTree')
    const region = nodes.find(
      ({ role, name }) =>
        role?.value === 'region' && axScalar(name?.value) === `Approval awaiting confirmation · v${String(number)}`,
    )
    assert.ok(region)
    const describe = ({ role, name, description, properties }: (typeof nodes)[number]) => ({
      role: axScalar(role?.value),
      name: axScalar(name?.value),
      description: axScalar(description?.value),
      level: axScalar(properties?.find((property) => property.name === 'level')?.value.value),
      live: axScalar(properties?.find((property) => property.name === 'live')?.value.value),
      atomic: axScalar(properties?.find((property) => property.name === 'atomic')?.value.value),
    })
    const direct = (region.childIds ?? []).map((id) => nodes.find(({ nodeId }) => nodeId === id))
    const snapshot = await page.locator('.prototype-approval-pending').ariaSnapshot()
    await writeFile(
      path,
      JSON.stringify(
        {
          region: describe(region),
          children: direct.filter((node) => node !== undefined).map(describe),
          snapshot,
        },
        null,
        2,
      ) + '\n',
    )
  } finally {
    await chrome.detach()
  }
}

async function captureLateApproval(page: Page, number: number) {
  const visual = process.env.SOPHIA_TEST_FINCH_APPROVAL_VISUAL_DIR
  if (!visual) return
  const width = page.viewportSize()?.width
  if (!width) throw new Error('The review needs a fixed viewport')
  await expect(page.getByRole('heading', { name: 'Approved criteria' })).toBeVisible()
  await page
    .locator('.managed-prototype-review')
    .screenshot({ path: join(visual, `${String(width)}-approval-after-reload.png`), animations: 'disabled' })
  await capturePendingAccessibility(page, join(visual, `${String(width)}-approval-after-reload.ax.json`), number)
}

interface RetryCheck {
  number: number
  criteria: readonly string[]
  afterCommit: (() => Promise<unknown>) | undefined
  retryStatus: 200 | 409
}

async function submitAndRecover(
  page: Page,
  path: string,
  releaseEarlier: () => Promise<void>,
  { number, criteria, afterCommit, retryStatus }: RetryCheck,
) {
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      if (afterCommit) {
        const response = await route.fetch()
        assert.equal(response.status(), 200)
      }
      await route.abort('failed')
    },
    { times: 1 },
  )
  const submitted = page.waitForRequest((request) => isApprovalPost(request, path))
  await approve(page).press('Enter')
  const request = await submitted
  const key = request.headers()['idempotency-key']
  assert.ok(key)
  const args: unknown = request.postDataJSON()
  const held = JSON.stringify({ key, args })
  await expectPendingApproval(page, number, criteria)
  assert.equal(await heldApproval(page), held)
  await releaseEarlier()
  await expectPendingApproval(page, number, criteria)
  assert.equal(await heldApproval(page), held)
  await afterCommit?.()
  await page.reload()
  const { pending, retry } = await expectPendingApproval(page, number, criteria)
  await expect(retry).toBeEnabled()
  assert.equal(await heldApproval(page), held)
  if (retryStatus === 409) {
    await expectConfirmedApproval(page, pending)
    await captureLateApproval(page, number)
  }
  await retry.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(retry).not.toBeFocused()
  await page.keyboard.press('Tab')
  await expect(retry).toBeFocused()
  const retried = page.waitForResponse((response) => isApprovalPost(response.request(), path))
  await page.keyboard.press('Enter')
  assert.equal((await retried).status(), retryStatus)
  if (retryStatus === 200) {
    await expect(page.getByRole('status').filter({ hasText: /^Approval saved\.$/u })).toBeFocused()
  } else {
    await expect(retryApproval(page)).toHaveCount(0)
    assert.equal(await heldApproval(page), null)
  }
  return key
}

async function checkUnservedChild(page: Page, fixture: NativeFinchApprovalFixture) {
  await openExactChild(page, fixture)
  const blocked = await blockUnservedDocument(page, fixture)
  await page.reload()
  await blocked.attempted
  await expect(approve(page)).toBeDisabled()
  await guardBuild(page)
  await blocked.allow()
}

async function checkedApprovalView(page: Page, fixture: NativeFinchApprovalFixture, acceptanceCriteria: string[]) {
  await page.reload()
  const expiredView = await openExactChild(page, fixture)
  const field = criteriaField(page, fixture.child.lineageRevision)
  await field.fill(acceptanceCriteria.join('\n'))
  await fixture.expireView(expiredView)
  await approve(page).press('Enter')
  await expect(page.getByText('Open the preview again to approve.')).toBeVisible()
  await page.getByRole('button', { name: 'Reopen prototype', exact: true }).press('Enter')
  const viewId = await openExactChild(page, fixture)
  assert.notEqual(viewId, expiredView)
  await expect(field).toHaveValue(acceptanceCriteria.join('\n'))
  return viewId
}

async function checkApprovalQuota(page: Page, fixture: NativeFinchApprovalFixture, acceptanceCriteria: string[]) {
  await page.reload()
  await openExactChild(page, fixture)
  const field = criteriaField(page, fixture.child.lineageRevision)
  const initial = await field.inputValue()
  await field.fill(acceptanceCriteria.join('\n'))
  const filled = await page.evaluate(() => {
    let count = 0
    for (let size = 262_144; size > 0;) {
      try {
        sessionStorage.setItem(`finch-approval-quota-${String(count)}`, 'x'.repeat(size))
        count += 1
      } catch (error: unknown) {
        if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error
        size = Math.floor(size / 2)
      }
    }
    return count
  })
  assert.ok(filled > 0)
  const retry = retryApproval(page)
  await approve(page).press('Enter')
  await expect(page.getByText('This tab couldn’t save the approval for recovery.', { exact: false })).toBeVisible()
  await expect(field).toHaveValue(acceptanceCriteria.join('\n'))
  await expect(retry).toHaveCount(0)

  await page.reload()
  await openExactChild(page, fixture)
  await expect(field).toHaveValue(initial)
  await expect(retry).toHaveCount(0)
  await page.evaluate(() => {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith('finch-approval-quota-')) sessionStorage.removeItem(key)
    }
  })
}

async function verifyApprovalReadback(
  page: Page,
  childUrl: string,
  fixture: NativeFinchApprovalFixture,
  acceptanceCriteria: readonly string[],
) {
  await expectBuildClosed(page)
  await page.reload()
  await expect(page).toHaveURL(childUrl)
  const { child } = fixture
  const retained = version(page, child.lineageRevision)
  await expect(retained.getByText(`Approved · v${String(child.lineageRevision)}`, { exact: true })).toBeVisible()
  const criteria = retained.getByRole('heading', { name: 'Approved criteria', exact: true })
  await expect(criteria).toBeVisible()
  await expect(criteria.locator('..').getByRole('listitem')).toHaveText([...acceptanceCriteria])
  await expect(approve(page)).toHaveCount(0)
  const entry = retained.getByRole('button', { name: 'Open in Build', exact: true })
  await expect(entry).toBeVisible()
  await expect(entry).toBeEnabled()
  await expect(entry).toHaveAttribute('aria-expanded', 'false')
  await expect(buildEntries(page)).toHaveCount(1)
  await expectBuildClosed(page)
  return { versionId: child.versionId, count: await entry.count(), expanded: await entry.getAttribute('aria-expanded') }
}

function approvalBodies(
  fixture: NativeFinchApprovalFixture,
  acceptanceCriteria: string[],
  viewId: string,
  staleView: string,
) {
  const body: ManagedExploreApprovalRequest = {
    prototypeVersionId: fixture.child.versionId,
    expectedManifestDigest: fixture.child.manifestSha256,
    expectedSessionRevision: fixture.revision,
    acceptanceCriteria,
    viewId,
  }
  const earlier = { ...body, viewId: staleView, acceptanceCriteria: [earlierCriterion] }
  return { body, earlier }
}

async function checkCompletionRace(
  page: Page,
  fixture: NativeFinchApprovalFixture,
  approvalPath: string,
  acceptanceCriteria: string[],
  { dropReply, lateSuccess }: { dropReply: boolean; lateSuccess: boolean },
) {
  const { child } = fixture
  const staleView = await checkedApprovalView(page, fixture, acceptanceCriteria)
  const { original, release } = await stageEarlierApproval(page, fixture, approvalPath, staleView, lateSuccess)
  const viewId = await openExactChild(page, fixture)
  await criteriaField(page, child.lineageRevision).fill(acceptanceCriteria.join('\n'))
  await criteriaField(page, child.lineageRevision).press('Tab')
  await expect(approve(page)).toBeFocused()

  const freshKey = await submitAndRecover(page, approvalPath, release, {
    number: child.lineageRevision,
    criteria: acceptanceCriteria,
    afterCommit: dropReply ? () => fixture.expireView(viewId) : undefined,
    retryStatus: lateSuccess ? 409 : 200,
  })
  const earlierKey = original.headers()['idempotency-key']
  assert.ok(earlierKey)
  assert.notEqual(freshKey, earlierKey)
  const { body, earlier } = approvalBodies(fixture, acceptanceCriteria, viewId, staleView)
  const prior = { key: earlierKey, body: earlier }
  const current = { key: freshKey, body }

  const accepted = lateSuccess ? prior : current
  return { accepted, otherKey: lateSuccess ? freshKey : earlierKey, posts: [prior, prior, current, current] }
}

async function exerciseAtWidth(
  page: Page,
  origin: string,
  fixture: NativeFinchApprovalFixture,
  width: number,
  lateSuccess: boolean,
) {
  const { child, projectId } = fixture
  const approvalPath = `/api/v1/projects/${projectId}/explore/sessions/${child.sessionId}/approvals`
  const requests = observeRequests(page, approvalPath)
  await page.route(
    (url) => /^https?:$/u.test(url.protocol) && ![origin, fixture.previewOrigin].includes(url.origin),
    (route) => route.abort(),
  )
  await setNativeFinchTestIdentity(page, origin)
  const b1 = await openChild(page, origin, fixture)
  const childUrl = page.url()
  await checkUnservedChild(page, fixture)
  assert.equal(requests.approvals.length, 0)

  const acceptanceCriteria = [
    'Only the chief engineer can submit a nonblank explanation.',
    `Shore waits for a valid explanation before assigning. Verified at ${String(width)} px.`,
  ]
  const dropReply = width === 390 && !lateSuccess
  if (dropReply) await checkApprovalQuota(page, fixture, acceptanceCriteria)
  assert.equal(requests.approvals.length, 0)
  await guardBuild(page)
  const { accepted, otherKey, posts } = await checkCompletionRace(page, fixture, approvalPath, acceptanceCriteria, {
    dropReply,
    lateSuccess,
  })
  assert.deepEqual(requests.approvals, posts)
  const buildEntryAfterReload = await verifyApprovalReadback(page, childUrl, fixture, accepted.body.acceptanceCriteria)
  await moveVersion(page, fixture.parentNumber)
  await expect(b1.feedback).toHaveValue(b1.draft)
  await expect(approve(page)).toHaveCount(0)
  await guardBuild(page)

  await fixture.revokeChild()
  await page.goto(childUrl)
  await expect(page.getByText('This prototype version is unavailable.', { exact: true })).toBeVisible()
  await expect(approve(page)).toHaveCount(0)
  await guardBuild(page)
  await page.goto(origin + b1.parentPath)
  await expect(b1.feedback).toHaveValue(b1.draft)
  await guardBuild(page)
  assert.equal(requests.approvals.length, 4)
  assert.equal(requests.build.length, 0)
  return {
    width,
    ...accepted,
    staleKey: otherKey,
    earlierStatus: lateSuccess ? 200 : 409,
    droppedReplyRecovered: dropReply,
    buildEntryAfterReload,
    buildRequests: requests.build.length,
  }
}

export function exerciseNativeFinchApproval(
  executable: string,
  fixture: NativeFinchApprovalFixture,
  width: number,
  lateSuccess: boolean,
) {
  return withNativeFinchStudio(
    executable,
    fixture,
    async (browser, origin) => {
      fixture.bindStudioOrigin(origin)
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        storageState: tipSeenAt(origin),
        ignoreHTTPSErrors: true,
      })
      return exerciseAtWidth(page, origin, fixture, width, lateSuccess)
    },
    true,
  )
}
