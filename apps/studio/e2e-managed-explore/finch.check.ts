import { expect, test, type FrameLocator, type Locator, type Page, type TestInfo } from '@playwright/test'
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

const change = (review: Locator) => review.getByRole('button', { name: 'Request a change', exact: true })

async function checkFeedback(study: Study) {
  const { page, workspace, host, isMobile, evidence } = study
  const b1 = host.version('B1')
  const b2 = host.version('B2')
  const before = await openVersion(workspace, b1)
  const draft = (review: Locator) => review.getByRole('textbox', { name: `Feedback on v${String(b1.number)}` })
  await draft(before).fill(inputs.contract.revisionRequest)
  host.publish('B2')
  await discussion(workspace, isMobile)
  await expect(
    historyOf(workspace).getByRole('button', { name: `Open v${String(b2.number)} · Latest`, exact: true }),
  ).toBeVisible()
  await expect(
    historyOf(workspace).getByRole('button', { name: `Viewing v${String(b1.number)}`, exact: true }),
  ).toHaveAttribute('aria-current', 'true')
  await openVersion(workspace, b1)
  await expect(draft(before)).toHaveValue(inputs.contract.revisionRequest)
  evidence['b1DraftSurvivedB2Arrival'] = true
  expect(host.revisions).toEqual([])

  await page.reload()
  const after = await openVersion(await enterExplore(page), b1)
  await expect(draft(after)).toBeVisible()
  const value = await draft(after).inputValue()
  evidence['b1DraftAfterReload'] = value
  evidence['requestChangeEnabledAfterReload'] = await change(after).isEnabled()
  if (value !== inputs.contract.revisionRequest || !(await change(after).isEnabled())) {
    if (await change(after).isDisabled()) await disabledStudioButton(change(after))
    expect(host.revisions).toEqual([])
    throw new UnsupportedFeedback(
      'F10 cannot complete: Studio must restore the B1 draft and enable version-bound submission after reload.',
    )
  }
  await change(after).click()
  await expect.poll(() => host.revisions.length).toBe(1)
  const [submitted] = host.revisions
  expect(submitted?.key).toBeTruthy()
  expect(submitted?.body).toEqual({
    kind: 'revision',
    directionId: b1.directionId,
    parentVersionId: b1.id,
    expectedSessionRevision: host.revision(),
    instruction: inputs.contract.revisionRequest,
  })
  await page.reload()
  await openVersion(await enterExplore(page), b1)
  expect(host.revisions).toHaveLength(1)
  evidence['localRevisionPost'] = submitted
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
    name: 'delayed feedback survives reload and posts exactly once to B1',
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
  if (id === 'F10') return 'host blocked'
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
  if (id !== 'F10') expect(host.revisions).toEqual([])
  if (id !== 'F11') expect(host.approvals).toEqual([])
}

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
        const host = await finchHost(page, producer, check.initial, pending)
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
            approvalPosts: host.approvals,
            unexpectedHostWrites: host.unexpectedWrites,
          })
        }
      })
    }
  })
}
