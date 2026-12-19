import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { expect as playwrightExpect, type Page } from '@playwright/test'
import type {
  ManagedExploreFeedback,
  NativeInteractiveRevisionReceipt,
  NativeInteractiveRevisionResultReceipt,
} from '@sophia/contracts'
import { tipSeenAt } from '../e2e/tip-seen.ts'
import {
  nativeFeedbackPage,
  openFeedback,
  saveFeedback,
  watchFeedback,
  type NativeFinchSignedPreview,
} from './native-finch-feedback.ts'
import { withNativeFinchStudio } from './native-finch-tasks.ts'

const expect = playwrightExpect.configure({ timeout: 25_000 })

export interface FinchRevisionFixture extends NativeFinchSignedPreview {
  text: string
  briefRevision: number
  explanation: string
  whitespace: readonly string[]
  prepare: (feedback: ManagedExploreFeedback) => Promise<void>
  reduceCap: () => Promise<void>
  demote: () => Promise<void>
  verifyUnstarted: () => Promise<void>
  finishWithoutResult?: (
    receipt: Pick<NativeInteractiveRevisionReceipt, 'id' | 'attemptId' | 'goalId' | 'taskId'>,
  ) => Promise<void>
  publish: (
    receipt: Pick<NativeInteractiveRevisionReceipt, 'id' | 'attemptId' | 'goalId' | 'taskId'>,
  ) => Promise<NativeInteractiveRevisionResultReceipt>
}

const OTHER_FEEDBACK = 'A separate saved comment on B1 with no revision release.'
const B1_DRAFT = 'Separate B1 draft while the revision runs.'
const region = (page: Page) => page.getByRole('region', { name: 'Finch B2 revision', exact: true })
const version = (page: Page, number: number) =>
  page.getByRole('region', { name: `Prototype version ${String(number)}` })
const frame = (page: Page, number: number) =>
  version(page, number)
    .frameLocator(`iframe[title="Interactive prototype, version ${String(number)}"]`)
    .frameLocator('iframe')

const press = async (control: ReturnType<Page['getByRole']>) => {
  await control.focus({ timeout: 10_000 })
  await control.page().keyboard.press('Enter')
}

async function exerciseB2(page: Page, { explanation, whitespace }: FinchRevisionFixture) {
  const child = frame(page, 2)
  await expect(child.getByText('Role simulation · disposable page state')).toBeVisible()
  const actor = child.getByLabel('Simulated role')
  const field = child.getByLabel('Vessel explanation')
  const submit = child.getByRole('button', { name: 'Submit explanation' })
  const assign = child.getByRole('button', { name: 'Assign follow-up' })
  const status = child.getByRole('status')
  const blocked = async () => {
    await expect(status).toHaveText('Awaiting chief engineer')
    await expect(assign).toBeDisabled()
  }
  for (const invalid of ['', ...whitespace]) {
    await actor.selectOption('chief_engineer')
    await field.fill(invalid)
    await submit.click()
    await blocked()
    await actor.selectOption('shore_analyst')
    await blocked()
  }
  await actor.selectOption('vessel_member')
  await field.fill('A valid but unauthorized explanation.')
  await expect(submit).toBeDisabled()
  await blocked()
  await actor.selectOption('shore_analyst')
  await expect(submit).toBeDisabled()
  await blocked()
  await actor.selectOption('chief_engineer')
  await field.fill(explanation)
  await submit.click()
  await expect(status).toHaveText('Ready for shore assignment')
  await expect(assign).toBeDisabled()
  await actor.selectOption('shore_analyst')
  await expect(child.getByText(explanation, { exact: true })).toBeVisible()
  await assign.click()
  await expect(status).toHaveText('Assigned')
}

async function exerciseB1(page: Page) {
  const root = frame(page, 1)
  const assign = root.getByRole('button', { name: 'Assign follow-up' })
  const actor = root.getByLabel('Simulated actor')
  await expect(assign).toBeDisabled()
  await actor.selectOption({ label: 'Vessel team member' })
  await root.getByRole('button', { name: 'Acknowledge exception' }).click()
  await actor.selectOption({ label: 'Shore analyst' })
  await assign.click()
  await expect(root.getByRole('status')).toHaveText('Follow-up assigned')
}

async function assertServedEntry(page: Page, previewOrigin: string, expected: string) {
  const document = page.frames().find((item) => {
    const url = new URL(item.url())
    return url.origin === previewOrigin && url.pathname.endsWith('/document.html')
  })
  assert.ok(document)
  const response = await page.request.get(new URL('index.html', document.url()).href)
  assert.equal(response.status(), 200)
  assert.equal(
    createHash('sha256')
      .update(await response.body())
      .digest('hex'),
    expected,
  )
}

async function capture(page: Page, width: number, panel: string) {
  const directory = process.env.SOPHIA_TEST_FINCH_REVISION_EVIDENCE
  if (directory) await page.screenshot({ path: join(directory, `finch-${String(width)}-${panel}.png`) })
}

async function watchStarts(page: Page, fixture: FinchRevisionFixture) {
  const { result } = fixture.commit
  const path = `/api/v1/projects/${fixture.projectId}/explore/sessions/${result.sessionId}/versions/${result.versionId}/revisions`
  const starts: { key: string | undefined; body: string | null; status: number; data: unknown }[] = []
  await page.route(
    (url) => url.pathname === path,
    async (route) => {
      const upstream = await route.fetch({ maxRetries: 0 })
      const body: unknown = await upstream.json()
      const requestKey = route.request().headers()['idempotency-key']
      const firstAdmitted =
        upstream.status() === 202 && !starts.some(({ status, key }) => status === 202 && key === requestKey)
      starts.push({
        key: requestKey,
        body: route.request().postData(),
        status: upstream.status(),
        data: body,
      })
      if (firstAdmitted) await route.abort('failed')
      else await route.fulfill({ response: upstream })
    },
  )
  return starts
}

type Starts = Awaited<ReturnType<typeof watchStarts>>

const history = (page: Page) => version(page, 1).getByRole('region', { name: 'Saved feedback on v1' })
const earlier = (page: Page) => history(page).getByText('Earlier feedback on v1', { exact: true })
const currentAction = (page: Page) =>
  history(page).getByRole('button', { name: 'Check revision terms', exact: true }).first()
const oldAction = (page: Page, text: string) =>
  history(page)
    .getByRole('listitem')
    .filter({ hasText: text })
    .getByRole('button', { name: 'Check revision terms', exact: true })
const closeTerms = (page: Page) => press(region(page).getByRole('button', { name: 'Back to saved feedback' }))
const noTerms = (page: Page) =>
  expect(region(page).getByText('Sophia has no revision terms for this feedback.')).toBeVisible()
const start = (page: Page) => region(page).getByRole('button', { name: 'Start Finch B2 revision' })
const checked = (page: Page) => region(page).getByRole('checkbox', { name: 'Use these terms for one revision' })

async function confirm(page: Page) {
  await expect(checked(page)).not.toBeChecked()
  await expect(start(page)).toBeDisabled()
  await checked(page).focus()
  await checked(page).press('Space')
  await press(start(page))
}

async function checkComment(
  page: Page,
  fixture: FinchRevisionFixture,
  button: ReturnType<Page['getByRole']>,
  feedbackId: string,
) {
  const { versionId, entrySha256, manifestSha256 } = fixture.commit.result
  await expect(button).toBeEnabled()
  const requests = ['revision-preflight', 'revision-quote'].map((step) =>
    page.waitForRequest((request) => new URL(request.url()).pathname.endsWith(`/versions/${versionId}/${step}`)),
  )
  await press(button)
  for (const request of await Promise.all(requests)) {
    const body: unknown = request.postDataJSON()
    assert.ok(
      body && typeof body === 'object' && 'feedbackId' in body && 'entrySha256' in body && 'manifestSha256' in body,
    )
    assert.equal(body.feedbackId, feedbackId)
    assert.equal(body.entrySha256, entrySha256)
    assert.equal(body.manifestSha256, manifestSha256)
  }
}

async function confirmAdmission(
  page: Page,
  fixture: FinchRevisionFixture,
  starts: Starts,
  width: number,
  originalId: string,
) {
  await expect(region(page).getByText(fixture.text, { exact: true })).toBeVisible()
  await expect(region(page).getByText(B1_DRAFT, { exact: true })).toHaveCount(0)
  await expect(region(page).getByText('Synthetic Finch payer', { exact: true })).toBeVisible()
  await expect(region(page).getByText(/USD 0\./u)).toBeVisible()
  await expect(
    region(page).getByText(`Current accepted Brief ${String(fixture.briefRevision)}`, { exact: true }),
  ).toBeVisible()
  await expect(region(page).getByText(/fixture-interactive-local/u)).toBeVisible()
  await start(page).scrollIntoViewIfNeeded()
  await capture(page, width, 'terms')
  assert.equal(starts.length, 0)
  if (width === 1440) {
    await fixture.reduceCap()
    await confirm(page)
    await expect(region(page).getByText(/terms changed before it started/u)).toBeVisible()
    const stale = starts[0]
    assert.equal(stale?.status, 409)
    const rejection = stale.data
    assert.ok(typeof rejection === 'object' && rejection && 'code' in rejection)
    assert.equal(rejection.code, 'stale_revision')
    await fixture.verifyUnstarted()
    await checkComment(page, fixture, oldAction(page, fixture.text), originalId)
    await expect(region(page).getByText('USD 0.125000', { exact: true })).toBeVisible()
  }

  await confirm(page)
}

async function recoverAdmission(
  page: Page,
  fixture: FinchRevisionFixture,
  draft: ReturnType<Page['getByRole']>,
  starts: Starts,
  width: number,
) {
  const { result } = fixture.commit
  const recover = region(page).getByRole('button', { name: 'Resend original revision', exact: true })
  await expect(recover).toBeVisible()
  await page.reload()
  await openFeedback(page, result.versionId)
  await expect(draft).toHaveValue(B1_DRAFT)
  await expect(recover).toBeVisible()
  await expect(region(page).getByText(fixture.text, { exact: true })).toBeVisible()
  await expect(region(page).getByText(OTHER_FEEDBACK, { exact: true })).toHaveCount(0)
  await recover.scrollIntoViewIfNeeded()
  await capture(page, width, 'held')
  await press(recover)
  await expect(region(page).getByText('Revision queued.', { exact: true })).toBeVisible()
  const [lost, replayed] = starts.filter(({ status }) => status === 202).slice(-2)
  assert.ok(lost?.key && replayed)
  assert.equal(replayed.key, lost.key)
  assert.equal(replayed.body, lost.body)
  assert.deepEqual(replayed.data, lost.data)

  const value = replayed.data
  assert.ok(
    value &&
      typeof value === 'object' &&
      'id' in value &&
      'attemptId' in value &&
      'taskId' in value &&
      'goalId' in value,
  )
  const { id, attemptId, taskId, goalId } = value
  assert.ok(
    typeof id === 'string' && typeof attemptId === 'string' && typeof taskId === 'string' && typeof goalId === 'string',
  )
  return { id, attemptId, taskId, goalId }
}

async function openChildAndReturn(
  page: Page,
  fixture: FinchRevisionFixture,
  publication: NativeInteractiveRevisionResultReceipt,
  width: number,
) {
  const { result } = fixture.commit
  const openB2 = region(page).getByRole('button', { name: 'Open Finch B2', exact: true })
  await openB2.scrollIntoViewIfNeeded()
  await capture(page, width, 'available')
  await press(openB2)
  await expect(page).toHaveURL((url) => url.pathname.endsWith(`/versions/${publication.result.versionId}`))
  await expect(page.getByRole('heading', { name: 'Prototype v2', exact: true })).toBeFocused()
  await exerciseB2(page, fixture)
  await assertServedEntry(page, fixture.previewOrigin, publication.result.entrySha256)
  await page.reload()
  await expect(frame(page, 2).getByText('Role simulation · disposable page state')).toBeVisible()
  if (width === 390) await press(version(page, 2).getByRole('button', { name: 'Back to versions', exact: true }))
  await press(page.getByRole('button', { name: 'Open v1', exact: true }))
  await openFeedback(page, result.versionId)
  await page.reload()
  await openFeedback(page, result.versionId)
  await press(earlier(page))
  await expect(history(page).getByText(fixture.text, { exact: true })).toBeVisible()
  await expect(history(page).getByText(OTHER_FEEDBACK, { exact: true })).toBeVisible()
  await assertServedEntry(page, fixture.previewOrigin, result.entrySha256)
  await exerciseB1(page)
}

async function selectEarlierComment(
  page: Page,
  fixture: FinchRevisionFixture,
  watch: ReturnType<typeof watchFeedback>,
) {
  const { versionId } = fixture.commit.result
  const draft = await openFeedback(page, versionId)
  await expect(region(page)).toHaveCount(0)
  await draft.fill(fixture.text)
  const original = await saveFeedback(page, fixture, watch, fixture.text)
  await checkComment(page, fixture, currentAction(page), original.id)
  await noTerms(page)
  await fixture.verifyUnstarted()
  await closeTerms(page)
  await fixture.prepare(original)
  await draft.fill(OTHER_FEEDBACK)
  const other = await saveFeedback(page, fixture, watch, OTHER_FEEDBACK)
  assert.notEqual(other.id, original.id)
  await draft.fill(B1_DRAFT)
  await page.reload()
  await openFeedback(page, versionId)
  await expect(draft).toHaveValue(B1_DRAFT)
  await expect(oldAction(page, fixture.text)).toBeHidden()
  await press(earlier(page))
  return { draft, original, other }
}

async function checkBothComments(
  page: Page,
  fixture: FinchRevisionFixture,
  saved: Awaited<ReturnType<typeof selectEarlierComment>>,
  width: number,
) {
  const first = oldAction(page, fixture.text)
  await expect(first).toHaveAccessibleDescription(fixture.text)
  await checkComment(page, fixture, first, saved.original.id)
  await expect(checked(page)).toBeVisible()
  await checked(page).check()

  // Choosing another row cancels the visible confirmation and checks that row's own receipt.
  await checkComment(page, fixture, currentAction(page), saved.other.id)
  await noTerms(page)
  await expect(region(page).getByText(OTHER_FEEDBACK, { exact: true })).toBeVisible()
  await expect(region(page).getByText(fixture.text, { exact: true })).toHaveCount(0)
  await expect(start(page)).toHaveCount(0)
  await fixture.verifyUnstarted()
  await capture(page, width, 'newer-unreleased')

  await checkComment(page, fixture, first, saved.original.id)
  await expect(first).toHaveAttribute('aria-current', 'true')
  await expect(checked(page)).not.toBeChecked()
}

type Child = Awaited<ReturnType<typeof recoverAdmission>>

async function retryTerminal(
  page: Page,
  fixture: FinchRevisionFixture,
  { draft, original }: Pick<Awaited<ReturnType<typeof selectEarlierComment>>, 'draft' | 'original'>,
  starts: Starts,
  { first, width }: { first: Child; width: number },
) {
  assert.ok(fixture.finishWithoutResult)
  await expect(history(page).getByRole('button', { name: 'Check revision terms' })).toHaveCount(0)
  await fixture.finishWithoutResult(first)
  await expect(region(page).getByText('The revision ended without a preview.')).toBeVisible({ timeout: 15_000 })
  await page.reload()
  await openFeedback(page, fixture.commit.result.versionId)
  await expect(region(page).getByText('The revision ended without a preview.')).toBeVisible()
  await expect(region(page).getByRole('button', { name: 'Resend original revision' })).toHaveCount(0)
  await expect(draft).toHaveValue(B1_DRAFT)
  await checkComment(page, fixture, currentAction(page), original.id)
  await expect(checked(page)).not.toBeChecked()
  assert.equal(starts.length, 2)
  await start(page).scrollIntoViewIfNeeded()
  await capture(page, width, 'terminal-fresh-terms')
  await confirm(page)
  const second = await recoverAdmission(page, fixture, draft, starts, width)
  assert.notEqual(second.id, first.id)
  assert.notEqual(starts[2]?.key, starts[0]?.key)
  await press(region(page).getByText('Earlier revisions', { exact: true }))
  await expect(region(page).getByRole('link', { name: 'Revision attempt 1' })).toHaveAttribute(
    'href',
    new RegExp(first.taskId, 'u'),
  )
  await capture(page, width, 'terminal-history')
  return second
}

async function verifyRoomWhileQueued(page: Page, origin: string, fixture: FinchRevisionFixture, width: number) {
  const { result } = fixture.commit
  const room = page.getByRole('navigation', { name: 'Room controls' })
  if (width === 390) {
    await press(
      page.getByRole('complementary', { name: 'Explore workspace' }).getByRole('button', { name: 'Room', exact: true }),
    )
    await expect(room.getByRole('button', { name: 'Join the room' })).toBeVisible()
    await nativeFeedbackPage(page, origin, fixture)
    await openFeedback(page, result.versionId)
  } else {
    await expect(room.getByRole('button', { name: 'Join the room' })).toBeVisible()
  }
}

async function revisionJourney(page: Page, origin: string, fixture: FinchRevisionFixture, width: number) {
  const { result } = fixture.commit
  const starts = await watchStarts(page, fixture)
  const watch = watchFeedback(page, fixture)
  await nativeFeedbackPage(page, origin, fixture)
  const saved = await selectEarlierComment(page, fixture, watch)
  const { draft, original, other } = saved
  await checkBothComments(page, fixture, saved, width)
  await confirmAdmission(page, fixture, starts, width, original.id)
  const receipt = await recoverAdmission(page, fixture, draft, starts, width)
  await verifyRoomWhileQueued(page, origin, fixture, width)
  await expect(draft).toBeEditable()
  const amended = B1_DRAFT + ' Edited after admission.'
  await draft.fill(amended)
  const publication = await fixture.publish(receipt)
  await expect(region(page).getByText('Finch B2 is available.', { exact: true })).toBeVisible({ timeout: 25_000 })
  await expect(page).toHaveURL((url) => url.pathname.endsWith(`/versions/${result.versionId}`))
  await expect(draft).toHaveValue(amended)
  await openChildAndReturn(page, fixture, publication, width)
  await expect(draft).toHaveValue(amended)
  const later = await saveFeedback(page, fixture, watch, amended)
  await fixture.demote()
  await page.reload()
  await expect(page.getByText('This Explore version is unavailable.', { exact: true })).toBeVisible({ timeout: 15_000 })
  await expect(draft).toHaveCount(0)
  await expect(region(page)).toHaveCount(0)
  assert.equal(watch.posts.length, 3)
  assert.equal(starts.length, width === 1440 ? 3 : 2)
  assertReceiptBound(starts, original.id)
  return {
    width,
    original,
    other,
    later,
    publication,
    terminalRunId: null,
    startStatuses: starts.map(({ status }) => status),
  }
}

function assertReceiptBound(starts: Starts, feedbackId: string) {
  for (const attempt of starts) {
    const body: unknown = JSON.parse(attempt.body ?? '{}')
    assert.ok(body && typeof body === 'object' && 'feedbackId' in body)
    assert.equal(body.feedbackId, feedbackId)
  }
}

async function terminalJourney(page: Page, origin: string, fixture: FinchRevisionFixture, width: number) {
  const starts = await watchStarts(page, fixture)
  const watch = watchFeedback(page, fixture)
  await nativeFeedbackPage(page, origin, fixture)
  const { versionId } = fixture.commit.result
  const draft = await openFeedback(page, versionId)
  await draft.fill(fixture.text)
  const original = await saveFeedback(page, fixture, watch, fixture.text)
  await fixture.prepare(original)
  await draft.fill(B1_DRAFT)
  await checkComment(page, fixture, currentAction(page), original.id)
  await confirm(page)
  const first = await recoverAdmission(page, fixture, draft, starts, width)
  const second = await retryTerminal(page, fixture, { draft, original }, starts, { first, width })
  const publication = await fixture.publish(second)
  await expect(region(page).getByText('Finch B2 is available.', { exact: true })).toBeVisible()
  await expect(page).toHaveURL((url) => url.pathname.endsWith(`/versions/${versionId}`))
  await expect(draft).toHaveValue(B1_DRAFT)
  assert.equal(watch.posts.length, 1)
  assert.equal(starts.length, 4)
  assertReceiptBound(starts, original.id)
  return {
    width,
    original,
    other: null,
    later: null,
    publication,
    terminalRunId: first.id,
    startStatuses: starts.map(({ status }) => status),
  }
}

export function exerciseNativeFinchRevision(executable: string, fixture: FinchRevisionFixture, width: number) {
  return withNativeFinchStudio(
    executable,
    { ...fixture, nativeRevision: true },
    async (browser, origin) => {
      fixture.bindStudioOrigin(origin)
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        storageState: tipSeenAt(origin),
        ignoreHTTPSErrors: true,
      })
      try {
        return await (fixture.finishWithoutResult ? terminalJourney : revisionJourney)(page, origin, fixture, width)
      } catch (error: unknown) {
        await capture(page, width, 'failure')
        throw error
      }
    },
    true,
  )
}
