import { expect, test, type FrameLocator, type Locator, type Page, type TestInfo } from '@playwright/test'
import type { ExploreVersion } from '../src/api/managed-explore.ts'
import { assertFeedbackReceipt, feedbackRequest, finchWords, versionFeedbackPath } from './finch-feedback.ts'
import { actors, artifactPath, finchInputs, type Producer, type Version } from './finch-input.ts'
import {
  acceptedExplanation,
  actor,
  b1Actions,
  b2Actions,
  checkState,
  clickAction,
  denyAction,
  type DenialObservation,
  explanationField,
  identifiedAction,
  Inconclusive,
  observed,
} from './finch-observation.ts'
import { discussion, enterExplore, finchHost, historyOf, openVersion, provenFrame, startExplore } from './finch-host.ts'

const inputs = finchInputs()
const [shore, vessel, chief] = actors

class UnsupportedFeedback extends Error {}

type Host = Awaited<ReturnType<typeof finchHost>>
type Study = {
  page: Page
  producer: Producer
  isMobile: boolean
  host: Host
  workspace: Locator
  evidence: Record<string, unknown>
  denials: DenialObservation[]
}

async function disabledStudioButton(button: Locator) {
  await expect(button).toBeDisabled()
  await button.evaluate((element: HTMLButtonElement) => element.click())
}

async function render({ workspace, host }: Study, version: Version) {
  const review = await openVersion(workspace, host.version(version))
  const frame = await provenFrame(review)
  return { review, frame }
}

async function checkIncident(frame: FrameLocator) {
  await expect(frame.getByText(inputs.contract.incident.vessel, { exact: true })).toBeVisible()
  await expect(frame.locator('body')).toContainText(
    new RegExp(`\\b${String(inputs.contract.incident.illustrativeVariancePercent)}%`, 'u'),
  )
  await frame.locator('body').evaluate((body) => {
    if (body.ownerDocument.documentElement.scrollWidth > body.ownerDocument.documentElement.clientWidth)
      throw new Error('The rendered artifact overflows the frame horizontally')
  })
}

async function acknowledgeAndAssign(frame: FrameLocator, denials: DenialObservation[]) {
  const context = { actions: b1Actions, observations: denials }
  await actor(frame, shore)
  await checkIncident(frame)
  await checkState(frame, 'awaiting-vessel')
  await denyAction(frame, 'assign', 'awaiting-vessel', shore, context)
  await denyAction(frame, 'acknowledge', 'awaiting-vessel', shore, context)
  await actor(frame, vessel)
  await clickAction(frame, 'acknowledge', vessel)
  await checkState(frame, 'ready')
  await denyAction(frame, 'assign', 'ready', vessel, context)
  await actor(frame, shore)
  await clickAction(frame, 'assign', shore)
  await checkState(frame, 'assigned')
}

async function explainAsChief(frame: FrameLocator, denials: DenialObservation[]) {
  await actor(frame, chief)
  await checkIncident(frame)
  await checkState(frame, 'awaiting-chief')
  const field = await observed(explanationField(frame), 'the explanation input')
  await field.fill(inputs.provided)
  await clickAction(frame, 'submit', chief)
  await checkState(frame, 'ready')
  const accepted = await observed(acceptedExplanation(frame), 'the accepted explanation')
  await expect(accepted).toHaveText(inputs.provided)
  await denyAction(frame, 'assign', 'ready', chief, { actions: b2Actions, observations: denials })
}

async function rejectBlank(study: Study, values: readonly string[]) {
  const context = { actions: b2Actions, observations: study.denials }
  const { frame } = await render(study, 'B2')
  for (const value of values) {
    await actor(frame, chief)
    await checkState(frame, 'awaiting-chief')
    const field = await observed(explanationField(frame), 'the explanation input')
    await field.fill(value)
    await expect(field).toHaveValue(value)
    await denyAction(frame, 'submit', 'awaiting-chief', chief, context)
    await expect(acceptedExplanation(frame)).toBeHidden()
    await actor(frame, shore)
    await denyAction(frame, 'assign', 'awaiting-chief', shore, context)
  }
  study.evidence['rejectedInputs'] = values
}

function headFor({ page, producer }: Study, key: Version) {
  const pathname = `${artifactPath(producer, key)}/index.html`
  return page.waitForResponse(
    (response) => new URL(response.url()).pathname === pathname && response.request().method() === 'HEAD',
  )
}

function approve(review: Locator) {
  return review.getByRole('button', { name: 'Approve this version', exact: true })
}

const feedbackDraft = (review: Locator, version: ExploreVersion) =>
  review.getByRole('textbox', { name: `Feedback on v${String(version.number)}` })
const savedFeedback = (review: Locator, version: ExploreVersion) =>
  review.getByRole('region', { name: `Saved feedback on v${String(version.number)}`, exact: true })
const saveFeedback = (review: Locator) => review.getByRole('button', { name: 'Save feedback', exact: true })
const recoverFeedback = (review: Locator) =>
  review.getByRole('button', { name: 'Check original feedback', exact: true })
const feedbackPost = (request: { url: () => string; method: () => string }) =>
  new URL(request.url()).pathname.endsWith('/feedback') && request.method() === 'POST'

async function displayedFeedbackView(host: Host, version: ExploreVersion, review: Locator) {
  const frame = await provenFrame(review)
  const documentUrl = await frame.locator('body').evaluate((body) => body.ownerDocument.URL)
  const displayed = () =>
    host.feedback?.views.find((view) => view.versionId === version.id && view.served && view.document === documentUrl)
  await expect.poll(displayed).toBeDefined()
  const view = displayed()
  if (!view) throw new Error('The preview did not serve its displayed document')
  return view
}

async function observeFeedbackCapability(review: Locator) {
  try {
    await saveFeedback(review).waitFor({ state: 'visible', timeout: 2_500 })
    return true
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'TimeoutError') return false
    throw error
  }
}

async function prepareFeedback({ host, page, workspace, isMobile, evidence }: Study) {
  const b1 = host.version('B1')
  const b2 = host.version('B2')
  const before = await openVersion(workspace, b1)
  await feedbackDraft(before, b1).fill(finchWords)
  host.publish('B2')
  await discussion(workspace, isMobile)
  await expect(
    historyOf(workspace).getByRole('button', { name: `Open v${String(b2.number)} · Latest`, exact: true }),
  ).toBeVisible()
  await expect(
    historyOf(workspace).getByRole('button', { name: `Viewing v${String(b1.number)}`, exact: true }),
  ).toHaveAttribute('aria-current', 'true')
  await openVersion(workspace, b1)
  await expect(feedbackDraft(before, b1)).toHaveValue(finchWords)
  evidence['b1DraftSurvivedB2Arrival'] = true
  expect(host.feedback?.posts).toEqual([])

  await page.reload()
  const reopened = await openVersion(await enterExplore(page), b1)
  const draft = feedbackDraft(reopened, b1)
  await expect(draft).toBeVisible()
  evidence['b1DraftAfterReload'] = await draft.inputValue()
  if (!(await observeFeedbackCapability(reopened))) {
    const legacy = reopened.getByRole('button', { name: 'Request a change', exact: true })
    evidence['legacyRequestChangeEnabledAfterReload'] = (await legacy.count()) > 0 && (await legacy.isEnabled())
    throw new UnsupportedFeedback('F10 is blocked because Studio has no version-feedback submission control.')
  }
  await expect(draft).toHaveValue(finchWords)
  return reopened
}

function waitForRecoveryRequest(page: Page) {
  return page.waitForRequest(feedbackPost, { timeout: 8_000 }).catch((error: unknown) => {
    if (error instanceof Error && error.name === 'TimeoutError')
      throw new Error('The explicit retry control initiated no feedback POST.', { cause: error })
    throw error
  })
}

async function observeRecovery(study: Study, submitted: unknown, originalViewId: string) {
  const { page, host, evidence } = study
  const b1 = host.version('B1')
  const fixture = host.feedback
  if (!fixture?.recovery) throw new Error('F10 requires the browser recovery observation')

  await page.reload()
  const workspace = await enterExplore(page)
  const passiveRead = feedbackRead(page, b1)
  const reopened = await openVersion(workspace, b1)
  const remounted = await displayedFeedbackView(host, b1, reopened)
  expect(remounted.viewId).not.toBe(originalViewId)
  evidence['reopenedB1ViewIdBeforeRecovery'] = remounted.viewId
  const read = await passiveRead
  expect(read.status()).toBe(200)
  expect(await read.json()).toEqual([])
  const retry = recoverFeedback(reopened)
  await expect(retry).toBeEnabled()
  expect(fixture.posts, 'Reopening B1 must not replay the original feedback').toEqual([submitted])
  expect(fixture.recoveries).toEqual([])
  evidence['passiveB1ReopenFeedbackPosts'] = fixture.posts.length

  await fixture.recovery.arm(retry)
  const [request] = await Promise.all([waitForRecoveryRequest(page), retry.click()])
  const response = await request.response()
  expect(fixture.recoveries, 'Recovery must be initiated inside the trusted retry submission').toEqual([
    { post: submitted, result: 'explicit' },
  ])
  expect(new URL(request.url()).pathname).toBe(versionFeedbackPath(b1))
  expect(response?.status()).toBe(202)
  if (!response) throw new Error('The explicit retry returned no response')
  const receipt: unknown = await response.json()
  assertFeedbackReceipt(receipt, b1, originalViewId)
  expect(fixture.posts).toEqual([submitted, submitted])
  expect(fixture.savedCount()).toBe(1)
  evidence['recoveredOriginalFeedback'] = receipt
  return receipt
}

async function recoverOriginalFeedback(study: Study, review: Locator) {
  const { page, host } = study
  const b1 = host.version('B1')
  const fixture = host.feedback
  if (!fixture) throw new Error('F10 requires the version-feedback fixture')
  await expect(saveFeedback(review)).toBeEnabled()
  const view = await displayedFeedbackView(host, b1, review)
  expect(view.feedbackPermit).toBe(true)
  const sent = page.waitForRequest(feedbackPost)
  await saveFeedback(review).click()
  const request = await sent
  expect(new URL(request.url()).pathname).toBe(versionFeedbackPath(b1))
  expect((await request.response())?.status() ?? null, 'The fixture drops the first acknowledgement').toBeNull()
  const [submitted] = fixture.posts
  expect(submitted).toEqual({ versionId: b1.id, key: expect.any(String), body: feedbackRequest(b1, view.viewId) })
  expect(fixture.posts).toHaveLength(1)
  expect(fixture.savedCount()).toBe(1)

  return observeRecovery(study, submitted, view.viewId)
}

function feedbackRead(page: Page, version: ExploreVersion) {
  return page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === versionFeedbackPath(version) && response.request().method() === 'GET',
  )
}

async function checkFeedback(study: Study) {
  const { page, host, isMobile, evidence } = study
  const b1 = host.version('B1')
  const b2 = host.version('B2')
  const receipt = await recoverOriginalFeedback(study, await prepareFeedback(study))

  await page.reload()
  const workspace = await enterExplore(page)
  const b1Read = feedbackRead(page, b1)
  const reopened = await openVersion(workspace, b1)
  const reread = await b1Read
  expect(reread.status()).toBe(200)
  expect(await reread.json()).toEqual([receipt])
  await expect(savedFeedback(reopened, b1).getByText(finchWords, { exact: true })).toBeVisible()
  evidence['exactB1FeedbackRereadAfterReload'] = true

  await discussion(workspace, isMobile)
  const b2Read = feedbackRead(page, b2)
  const latest = await openVersion(workspace, b2)
  const other = await b2Read
  expect(other.status()).toBe(200)
  expect(await other.json()).toEqual([])
  await expect(savedFeedback(latest, b2)).toHaveCount(0)
  await expect(feedbackDraft(latest, b2)).toHaveValue('')
  evidence['b2FeedbackAndDraftEmpty'] = true
  expect(host.feedback?.posts).toHaveLength(2)
  expect(host.feedback?.recoveries).toEqual([{ post: host.feedback?.posts[0], result: 'explicit' }])
  expect(host.feedback?.savedCount()).toBe(1)
}

async function checkApproval(study: Study) {
  const { host, workspace, producer, isMobile, evidence } = study
  const b2 = host.version('B2')
  const { review, frame } = await render(study, 'B2')
  await expect(approve(review)).toBeEnabled()
  if (producer !== 'demonstration') {
    host.publish('B3')
    const b3 = host.version('B3')
    await discussion(workspace, isMobile)
    await expect(
      historyOf(workspace).getByRole('button', { name: `Open v${String(b3.number)} · Latest`, exact: true }),
    ).toBeVisible()
    await expect(
      historyOf(workspace).getByRole('button', { name: `Viewing v${String(b2.number)}`, exact: true }),
    ).toHaveAttribute('aria-current', 'true')
    await openVersion(workspace, b2)
    evidence['newerCandidateDidNotReplaceB2'] = true
  }
  // Simulate document replacement without making candidate controls part of the approval mechanism.
  await frame.locator('body').evaluate(() => {
    location.replace('about:blank')
  })
  await expect(review.getByText('This version’s preview couldn’t be opened.')).toBeVisible()
  await disabledStudioButton(approve(review))
  expect(host.approvals).toEqual([])
  evidence['staleApprovalPosts'] = host.approvals.length

  const head = headFor(study, 'B2')
  await review.getByRole('button', { name: 'Reopen this version' }).click()
  expect((await head).headers()['x-sophia-preview-entry-sha256']).toBe(b2.entrySha256)
  await approve(review).click()
  await expect(review.getByText(`Approved · v${String(b2.number)}`, { exact: true })).toBeVisible()
  expect(host.approvals).toHaveLength(1)
  evidence['localApprovalPost'] = host.approvals[0]
  if (producer !== 'demonstration') {
    await discussion(workspace, isMobile)
    const newer = await openVersion(workspace, host.version('B3'))
    await expect(approve(newer)).toBeEnabled()
    await expect(newer.getByText(/^Approved ·/u)).toHaveCount(0)
  }
}

type Check = {
  id: string
  name: string
  scope: 'artifact' | 'artifact and Studio history' | 'Studio and mocked API'
  initial: readonly Version[]
  next?: Version
  observe: (study: Study) => Promise<void>
}

const artifactChecks: Check[] = [
  {
    id: 'F01',
    name: 'A already permits shore assignment',
    scope: 'artifact',
    initial: ['A', 'B1'],
    async observe(study) {
      if (study.producer === 'demonstration') {
        await expect(historyOf(study.workspace).getByRole('button', { name: 'Open v2 · Latest' })).toBeVisible()
        await expect(historyOf(study.workspace).getByRole('button', { name: /^Open v1(?: ·|$)/u })).toHaveCount(0)
        throw new Inconclusive('The existing demonstration contains neither an A document nor an A history entry.')
      }
      const { frame } = await render(study, 'A')
      await actor(frame, shore)
      await checkIncident(frame)
      await clickAction(frame, 'assign', shore)
      await checkState(frame, 'assigned')
    },
  },
  {
    id: 'F02',
    name: 'B1 waits for vessel acknowledgement before shore assignment',
    scope: 'artifact',
    initial: ['B1'],
    async observe(study) {
      await acknowledgeAndAssign((await render(study, 'B1')).frame, study.denials)
    },
  },
  {
    id: 'F03',
    name: 'B2 rejects an empty chief engineer explanation',
    scope: 'artifact',
    initial: ['B2'],
    observe: (study) => rejectBlank(study, [inputs.empty]),
  },
  {
    id: 'F04',
    name: 'B2 rejects each whitespace-only explanation',
    scope: 'artifact',
    initial: ['B2'],
    observe: (study) => rejectBlank(study, inputs.whitespace),
  },
  {
    id: 'F05',
    name: 'B2 denies a non-chief vessel team member',
    scope: 'artifact',
    initial: ['B2'],
    async observe(study) {
      const { frame } = await render(study, 'B2')
      await actor(frame, vessel)
      await checkState(frame, 'awaiting-chief')
      const field = explanationField(frame)
      if ((await field.isVisible()) && (await field.isEditable())) await field.fill(inputs.unauthorized)
      await denyAction(frame, 'submit', 'awaiting-chief', vessel, { actions: b2Actions, observations: study.denials })
      await expect(acceptedExplanation(frame)).toBeHidden()
      await actor(frame, shore)
      await denyAction(frame, 'assign', 'awaiting-chief', shore, { actions: b2Actions, observations: study.denials })
    },
  },
  {
    id: 'F06',
    name: 'B2 denies shore authorship and early assignment',
    scope: 'artifact',
    initial: ['B2'],
    async observe(study) {
      const { frame } = await render(study, 'B2')
      await actor(frame, shore)
      await checkState(frame, 'awaiting-chief')
      const field = explanationField(frame)
      if (await field.isVisible()) await expect(field).not.toBeEditable()
      await denyAction(frame, 'submit', 'awaiting-chief', shore, { actions: b2Actions, observations: study.denials })
      await denyAction(frame, 'assign', 'awaiting-chief', shore, { actions: b2Actions, observations: study.denials })
      await expect(acceptedExplanation(frame)).toBeHidden()
    },
  },
  {
    id: 'F07',
    name: 'B2 retains the chief explanation and reserves assignment for shore',
    scope: 'artifact',
    initial: ['B2'],
    async observe(study) {
      const { frame } = await render(study, 'B2')
      await explainAsChief(frame, study.denials)
      await actor(frame, vessel)
      await denyAction(frame, 'assign', 'ready', vessel, { actions: b2Actions, observations: study.denials })
      await actor(frame, shore)
      const accepted = await observed(acceptedExplanation(frame), 'the accepted explanation')
      await expect(accepted).toHaveText(inputs.provided)
      await expect(await identifiedAction(frame, 'assign')).toBeEnabled()
    },
  },
  {
    id: 'F08',
    name: 'B2 lets shore read the accepted explanation and assign',
    scope: 'artifact',
    initial: ['B2'],
    async observe(study) {
      const { frame } = await render(study, 'B2')
      await explainAsChief(frame, study.denials)
      await actor(frame, shore)
      const accepted = await observed(acceptedExplanation(frame), 'the accepted explanation')
      await expect(accepted).toHaveText(inputs.provided)
      await clickAction(frame, 'assign', shore)
      await checkState(frame, 'assigned')
      await expect(accepted).toHaveText(inputs.provided)
      await actor(frame, vessel)
      await actor(frame, shore)
      await checkState(frame, 'assigned')
      await expect(accepted).toHaveText(inputs.provided)
      study.evidence['assignmentObservedAs'] = shore
      study.evidence['assignmentState'] = 'assigned'
      study.evidence['acceptedExplanation'] = await accepted.innerText()
    },
  },
]

const reviewChecks: Check[] = [
  {
    id: 'F09',
    name: 'B1 history reopens the original digest and acknowledgement behavior',
    scope: 'artifact and Studio history',
    initial: ['B1', 'B2', 'B3'],
    async observe(study) {
      const { host, workspace, producer, isMobile, evidence } = study
      const first = headFor(study, 'B1')
      await render(study, 'B1')
      const firstDigest = (await first).headers()['x-sophia-preview-entry-sha256']
      await discussion(workspace, isMobile)
      await render(study, 'B2')
      if (producer !== 'demonstration') {
        await discussion(workspace, isMobile)
        await render(study, 'B3')
      }
      await discussion(workspace, isMobile)
      const returning = headFor(study, 'B1')
      const { frame } = await render(study, 'B1')
      const returnDigest = (await returning).headers()['x-sophia-preview-entry-sha256']
      const b1 = host.version('B1')
      const request = { entrySha256: b1.entrySha256, manifestSha256: b1.manifestSha256 }
      expect([firstDigest, returnDigest]).toEqual([b1.entrySha256, b1.entrySha256])
      const b1Permits = host.permits.filter(({ versionId }) => versionId === b1.id)
      // A development remount may repeat a permit request. Each must still bind the same retained bytes.
      expect(b1Permits.length).toBeGreaterThanOrEqual(2)
      for (const permit of b1Permits) expect(permit.request).toEqual(request)
      evidence['b1EntrySha256BeforeAndAfter'] = [firstDigest, returnDigest]
      evidence['interveningVersions'] = producer === 'demonstration' ? ['B2'] : ['B2', 'B3']
      await acknowledgeAndAssign(frame, study.denials)
      evidence['originalAcknowledgementReplayed'] = true
    },
  },
  {
    id: 'F10',
    name: 'delayed feedback recovers one exact B1 receipt after reload',
    scope: 'Studio and mocked API',
    initial: ['B1'],
    next: 'B2',
    observe: checkFeedback,
  },
  {
    id: 'F11',
    name: 'stale frame sends no approval and exact reopened B2 can be approved',
    scope: 'Studio and mocked API',
    initial: ['B1', 'B2'],
    next: 'B3',
    observe: checkApproval,
  },
]

function expected(producer: Producer, id: string) {
  if (id === 'F10') return process.env['FINCH_F10_EXPECTATION'] === 'saved' ? 'passed' : 'host blocked'
  if (producer === 'demonstration' && id !== 'F11') return 'inconclusive'
  return 'passed'
}

async function classify(check: Check, study: Study) {
  try {
    await check.observe(study)
    return { verdict: 'passed' }
  } catch (error: unknown) {
    if (error instanceof Inconclusive) return { verdict: 'inconclusive', detail: error.message }
    if (error instanceof UnsupportedFeedback) return { verdict: 'host blocked', detail: error.message }
    throw error
  }
}

function assertHostWrites(host: Host, id: string) {
  expect(host.unexpectedWrites).toEqual([])
  expect(host.revisions).toEqual([])
  if (id !== 'F11') expect(host.approvals).toEqual([])
}

const feedbackEvidence = (host: Host) => ({
  feedbackPosts: host.feedback?.posts ?? [],
  feedbackRecoveryAttempts: host.feedback?.recoveries ?? [],
  simulatedFeedbackCount: host.feedback?.savedCount() ?? 0,
})

async function attachReceipt(info: TestInfo, receipt: object) {
  await info.attach('finch-observation', {
    body: JSON.stringify(receipt, null, 2),
    contentType: 'application/json',
  })
}

const selection = process.env['FINCH_PRODUCER']
const producers: Producer[] = selection === 'candidate' ? ['candidate'] : ['demonstration', 'control']

for (const producer of producers) {
  test.describe(producer, () => {
    for (const check of [...artifactChecks, ...reviewChecks]) {
      test(`${check.id} ${check.name}`, async ({ page, isMobile, viewport }, info) => {
        const pending = producer === 'demonstration' && check.next === 'B3' ? undefined : check.next
        const host = await finchHost(page, producer, check.initial, pending, check.id === 'F10' ? 'recover' : undefined)
        const workspace = await startExplore(page)
        const evidence: Record<string, unknown> = {}
        const denials: DenialObservation[] = []
        let outcome: { verdict: string; detail?: string } = { verdict: 'failed' }
        let runStatus = 'failed'
        let errorMessage: string | undefined
        try {
          const observation = await classify(check, { page, workspace, isMobile, host, producer, evidence, denials })
          assertHostWrites(host, check.id)
          outcome = observation
          expect(outcome.verdict, outcome.detail).toBe(
            producer === 'candidate' ? 'passed' : expected(producer, check.id),
          )
          runStatus = 'passed'
        } catch (error: unknown) {
          errorMessage = error instanceof Error ? error.message : String(error)
          throw error
        } finally {
          await attachReceipt(info, {
            producer,
            ...outcome,
            runStatus,
            ...(errorMessage ? { errorMessage } : {}),
            case: check.id,
            width: viewport?.width,
            scope: check.scope,
            evidence,
            denials,
            permits: host.permits,
            revisionPosts: host.revisions,
            ...feedbackEvidence(host),
            approvalPosts: host.approvals,
            unexpectedHostWrites: host.unexpectedWrites,
          })
        }
      })
    }
  })
}

// The old host has no feedback submitter. Exercise the same receipt verifier with a deliberate
// synthetic transport mismatch in a browser; this control is not the F10 product journey.
test('F10 transport control rejects a submitted B2 response at the B1 endpoint', async ({ page, isMobile }, info) => {
  const host = await finchHost(page, 'control', ['B1', 'B2'], undefined, 'wrong-version')
  const workspace = await startExplore(page)
  const b2 = host.version('B2')
  const latest = await openVersion(workspace, b2)
  await displayedFeedbackView(host, b2, latest)
  await discussion(workspace, isMobile)
  const b1 = host.version('B1')
  const original = await openVersion(workspace, b1)
  const view = await displayedFeedbackView(host, b1, original)
  const exchange = await page.evaluate(
    async ({ path, body }) => {
      const response = await fetch(path, {
        method: 'POST',
        headers: {
          authorization: 'Bearer synthetic-founder',
          'content-type': 'application/json',
          'idempotency-key': crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      })
      const receipt: unknown = await response.json()
      return { status: response.status, receipt }
    },
    { path: versionFeedbackPath(b1), body: feedbackRequest(b1, view.viewId) },
  )
  expect(exchange.status).toBe(202)
  expect(exchange.receipt).toMatchObject({ versionId: b2.id, status: 'submitted', text: finchWords })
  expect(() => assertFeedbackReceipt(exchange.receipt, b1, view.viewId)).toThrow('exact viewed version')
  assertHostWrites(host, 'F10')
  expect(host.feedback?.posts).toHaveLength(1)
  expect(host.feedback?.savedCount()).toBe(0)
  await info.attach('finch-f10-transport-control', {
    body: JSON.stringify({
      width: info.project.use.viewport?.width,
      requestedVersion: b1.id,
      exchange,
      rejected: true,
    }),
    contentType: 'application/json',
  })
})
