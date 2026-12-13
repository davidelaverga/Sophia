import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Goal, NativeInteractiveProgress } from '@sophia/contracts'
import { expect, test, type Page } from '@playwright/test'
import { DESIGNED } from '../fixtures/report-data.ts'
import { assignment, goal, item, plan, view } from '../src/features/work/planning/board-samples.ts'
import { readBoardView, type BoardDecision, type BoardView } from '../src/features/work/planning/board-view.ts'

const PROJECT = '00000000-0000-4000-8000-0000000000aa'
const VIEWER = '00000000-0000-4000-8000-0000000000a1'
const REVIEW = '00000000-0000-4000-8000-0000000000d1'
const VERSION = '00000000-0000-4000-8000-0000000000d2'
const GOAL = '00000000-0000-4000-8000-0000000000d3'
const PROTOTYPE = '00000000-0000-4000-8000-0000000000d4'
const DECISION = '00000000-0000-4000-8000-0000000000d5'
const RESULT = '## Findings\nOnly the chief engineer may submit a non-blank explanation. Shore assignment must wait.'
const SHA = createHash('sha256').update(RESULT).digest('hex')

const FINCH_GOAL = {
  id: GOAL,
  projectId: PROJECT,
  title: 'Fleet handoff',
  revision: 1,
  authorityEpoch: 1,
  status: 'running',
  stateRevision: 1,
  outcome:
    'A shore analyst can assign the weekly energy exception after the chief engineer submits a non-blank explanation.',
  criteria: [],
} satisfies Goal

async function screenshot(page: Page, file: string) {
  const dir = process.env.SOPHIA_TASKS_EVIDENCE
  if (dir) await page.screenshot({ path: join(dir, file), animations: 'disabled' })
}

const fixtureItems = (now: Date) => [
  view(REVIEW, {
    assignment: assignment(REVIEW, {
      executor: {
        kind: 'sophia_native',
        role: 'Source reviewer',
        display_name: 'Sophia',
        owner_id: null,
        resource_id: null,
      },
    }),
    lifecycle: 'complete',
    completion: {
      policy_ref: 'policy:source-review-structural-v1',
      status: 'satisfied',
      evidence_refs: ['review-record'],
    },
    candidates: [
      {
        version_id: VERSION,
        source_id: VERSION,
        sha256: SHA,
        media_type: 'text/markdown',
        state: 'current',
        created_at: now.toISOString(),
      },
    ],
    available_actions: [{ kind: 'open_result', availability: 'allowed', reason: 'Result readable.', boundary: null }],
  }),
  view(PROTOTYPE, {
    lifecycle: 'waiting',
    assignment: assignment(PROTOTYPE, {
      executor: {
        kind: 'owner_native',
        display_name: 'Codex',
        role: 'Prototyping',
        owner_id: VIEWER,
        resource_id: 'owner-resource',
      },
    }),
    waiting_on: [
      {
        kind: 'dependency',
        state: 'pending',
        reference_id: 'chief-engineer',
        respondent_id: null,
        detail: 'Waiting for the chief engineer’s explanation.',
      },
    ],
  }),
]

const fixture = (): BoardView => {
  const now = new Date()
  const finch = plan(
    [
      item(REVIEW, { purpose: 'Review B1 sources', recipe_ref: 'sophia-source-review-v1' }),
      item(PROTOTYPE, { purpose: 'Prepare B2 prototype' }),
    ],
    { project_id: PROJECT, goal_id: GOAL },
  )
  const decision: BoardDecision = {
    decision_id: DECISION,
    revision: 1,
    work_id: PROTOTYPE,
    plan_id: finch.plan_id,
    plan_revision: finch.revision,
    candidate_version_ref: null,
    question: 'Review the B2 workflow',
    decider_id: VIEWER,
    choices: [
      { key: 'inspect', label: 'Inspect the workflow' },
      { key: 'defer', label: 'Decide later' },
    ],
    expires_at: new Date(now.getTime() + 180_000).toISOString(),
    state: 'proposed',
    selected_choice: null,
    choice_receipt_id: null,
    plan_reaction: 'not_needed',
  }
  return {
    schema_version: 'sophia.work.board.v1',
    project_id: PROJECT,
    snapshot_cursor: '1',
    coverage: 'complete',
    observed_at: now.toISOString(),
    goals: [goal(finch, fixtureItems(now), { goal_id: GOAL, decisions: [decision] })],
  }
}

const proposedFixture = (): BoardView => {
  const board = fixture()
  const [g] = board.goals
  if (!g?.current_plan) throw new Error('The task fixture must contain an accepted plan')
  const proposed = {
    ...g.current_plan,
    state: 'proposed' as const,
    decision_ref: null,
    items: [item(PROTOTYPE, { purpose: 'Prepare B2 prototype', assignee_kind: 'human', assignee_id: VIEWER })],
  }
  return { ...board, goals: [{ ...g, current_plan: null, proposed_plans: [proposed], items: [] }] }
}

type ResultMode = 'ready' | 'refused' | 'mismatched'

interface FixtureTransport {
  planReply: BoardView | { code: string; message: string; retry: string; requestId: string }
  planStatus: number
  project: string
  review: string
  version: string
  result: object
  finchGoal: Goal
  runs?: NativeInteractiveProgress[] | undefined
}

interface InteractiveReadFixture {
  status?: 403 | 503
  viewer?: boolean
  runs?: NativeInteractiveProgress[] | undefined
}

declare global {
  interface Window {
    interactiveReadFixture?: InteractiveReadFixture
  }
}

/** Supply synthetic GET replies through the room fixture’s installed transport. */
function installBoardFixture({
  planReply,
  planStatus,
  project,
  review,
  version,
  result,
  finchGoal,
  runs,
}: FixtureTransport) {
  let fetch = window.fetch
  window.interactiveReadFixture = { runs }
  const base = `/api/v1/projects/${project}`
  const resultPath = `${base}/work/${review}/result?version=${version}`
  const readWithPatch = async (input: RequestInfo | URL, init: RequestInit | undefined, patch: object) => {
    const reply = await fetch(input, init)
    if (!reply.ok) return reply
    const data: unknown = await reply.json()
    return Response.json(typeof data === 'object' && data !== null ? { ...data, ...patch } : data)
  }
  const snapshot = (input: RequestInfo | URL, init: RequestInit | undefined) => {
    const current = window.interactiveReadFixture
    const status = current?.status
    if (status) {
      const code = status === 403 ? 'forbidden' : 'unavailable'
      return Response.json({ code, message: 'Fixture reply', retry: 'never', requestId: project }, { status })
    }
    const patch = { title: 'Example Finch', goals: [finchGoal], nativeInteractiveRuns: current?.runs }
    return readWithPatch(input, init, patch)
  }
  Object.defineProperty(window, 'fetch', {
    configurable: true,
    set: (delegate: typeof fetch) => {
      fetch = delegate
    },
    get: () => (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href)
      const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
      if (method !== 'GET') return fetch(input, init)
      if (url.pathname === `${base}/snapshot`) return Promise.resolve(snapshot(input, init))
      if (url.pathname === `${base}/membership` && window.interactiveReadFixture?.viewer)
        return readWithPatch(input, init, { role: 'viewer' })
      if (url.pathname === `${base}/plans`) return Promise.resolve(Response.json(planReply, { status: planStatus }))
      if (url.pathname + url.search === resultPath) return Promise.resolve(Response.json(result))
      return fetch(input, init)
    },
  })
}

async function open(page: Page, mode: ResultMode = 'ready', board = fixture(), runs?: NativeInteractiveProgress[]) {
  const checked = readBoardView(board)
  if (!checked.ok) throw new Error(checked.problems.join('\n'))
  const refused = { code: 'forbidden', message: 'Unavailable', retry: 'never', requestId: PROJECT }
  await page.addInitScript(installBoardFixture, {
    planReply: mode === 'refused' ? refused : board,
    planStatus: mode === 'refused' ? 403 : 200,
    project: PROJECT,
    review: REVIEW,
    version: VERSION,
    finchGoal: FINCH_GOAL,
    runs,
    result: {
      state: 'ready',
      workId: REVIEW,
      sourceId: VERSION,
      versionId: mode === 'mismatched' ? PROJECT : VERSION,
      mediaType: 'text/markdown',
      sha256: SHA,
      text: RESULT,
      verdict: 'changes_required',
    },
  })
  await page.goto('/room.html?place=work&humantasks=seed')
  await expect(page.getByRole('heading', { name: 'Tasks', exact: true })).toBeVisible()
}

const filters = (page: Page) => page.getByRole('group', { name: 'Task filters' })
const cards = (page: Page) => page.locator('.workspace-task-card')
const result = (page: Page) => page.getByRole('button', { name: /^Review B1 sources/ })

async function selectAndCount(page: Page, label: string, count: number) {
  await filters(page)
    .getByRole('button', { name: new RegExp(`^${label} ${count}$`) })
    .click()
  await expect(cards(page)).toHaveCount(count)
}

for (const width of [1280, 390]) {
  test(`workspace tasks · authoritative interactive progress keeps the task address and filters at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 })
    const runningId = '00000000-0000-4000-8000-0000000000d8'
    const queuedId = '00000000-0000-4000-8000-0000000000d9'
    const base = { runId: REVIEW, goalId: GOAL, attemptId: VERSION, revision: 1 }
    await open(page, 'ready', fixture(), [
      { ...base, taskId: runningId, stage: 'running' },
      { ...base, runId: PROTOTYPE, taskId: queuedId, stage: 'queued' },
    ])
    const queued = page.locator(`[data-task="${queuedId}"]`)
    const running = page.locator(`[data-task="${runningId}"]`)
    await expect(queued).toContainText('Queued')
    await expect(running).toContainText('Running')
    await expect(result(page)).toBeVisible()
    await screenshot(page, `finch-progress-${width}.png`)
    await selectAndCount(page, 'Waiting', 3)
    await expect(queued).toBeVisible()
    await expect(running).toHaveCount(0)
    await queued.click()
    await expect(page).toHaveURL(new RegExp(`#task-${queuedId}$`))
    await page.reload()
    const sheet = page.getByRole('dialog', { name: 'Interactive prototype' })
    await expect(sheet).toBeFocused()
    await expect(sheet).toContainText('Queued')
    await expect(sheet.getByRole('link')).toHaveCount(0)
    await expect(sheet.getByRole('button', { name: /start|authorize/i })).toHaveCount(0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await screenshot(page, `finch-queued-sheet-${width}.png`)
    await page.keyboard.press('Escape')
    await expect(sheet).toHaveCount(0)
  })
}

test('workspace tasks · a project denial fences cached private progress until the latest allowed read', async ({
  page,
}) => {
  test.setTimeout(60_000)
  const base = { runId: REVIEW, goalId: GOAL, attemptId: VERSION, revision: 1 }
  const previous = '00000000-0000-4000-8000-0000000000d8'
  const current = '00000000-0000-4000-8000-0000000000d9'
  await open(page, 'ready', fixture(), [{ ...base, taskId: previous, stage: 'running' }])
  const cached = page.locator(`[data-task="${previous}"]`)
  await expect(cached).toContainText('Running')
  await cached.click()
  const sheet = page.getByRole('dialog', { name: 'Interactive prototype' })
  await expect(sheet).toBeVisible()

  const refresh = (status: 403 | 503 | null) =>
    page.evaluate(
      ([projectId, responseStatus]) => {
        const reads = window.interactiveReadFixture
        if (!reads) throw new Error('Interactive reads not installed')
        if (responseStatus) reads.status = responseStatus
        else delete reads.status
        window.fixture?.refetch(['snapshot', projectId])
      },
      [PROJECT, status] as const,
    )
  await refresh(403)
  await expect(page.getByRole('heading', { name: 'No access to this project' })).toBeVisible()
  await expect(sheet).toHaveCount(0)

  await refresh(503)
  await expect(result(page)).toBeVisible({ timeout: 12_000 })
  await expect(cached).toHaveCount(0)
  await expect(sheet).toHaveCount(0)

  await page.evaluate(
    ([projectId, pending]) => {
      const reads = window.interactiveReadFixture
      if (!reads) throw new Error('Interactive reads not installed')
      reads.viewer = true
      reads.runs = [pending]
      window.fixture?.refetch(['membership', projectId])
    },
    [PROJECT, { ...base, taskId: current, stage: 'queued' }] as const,
  )
  await expect(page.getByRole('button', { name: 'New task' })).toHaveCount(0)
  await expect(cached).toHaveCount(0)
  await refresh(null)
  await expect(page.locator(`[data-task="${current}"]`)).toContainText('Queued')
  await expect(cached).toHaveCount(0)
  await expect(sheet).toHaveCount(0)
  await expect(result(page)).toBeVisible()
})

test('workspace tasks · all filters, search, exact result and keyboard share the same collection', async ({ page }) => {
  await open(page)
  await expect(result(page)).toContainText('Changes required')
  await expect(result(page)).toContainText('Review finished')
  await selectAndCount(page, 'All', 8)
  await screenshot(page, 'after-desktop.png')
  await selectAndCount(page, 'For you', 3)
  await expect(page.getByRole('button', { name: /^Check the March figure/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Prepare B2 prototype/ })).toHaveCount(0)
  await selectAndCount(page, 'Waiting', 2)
  await selectAndCount(page, 'Complete', 2)
  await result(page).focus()
  await page.keyboard.press('Enter')
  const sheet = page.getByRole('dialog', { name: 'Review B1 sources' })
  await expect(sheet).toContainText('Review finished')
  await expect(sheet.getByText('Changes required', { exact: true })).toBeVisible()
  await expect(sheet).not.toContainText('Approved')
  await expect(sheet.getByRole('button', { name: 'Fleet handoff' })).toBeVisible()
  await screenshot(page, 'after-desktop-review.png')
  await sheet.getByRole('button', { name: 'Open result' }).click()
  await expect(sheet).toContainText('Only the chief engineer may submit a non-blank explanation.')
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  await expect(result(page)).toBeFocused()
  const search = page.getByRole('searchbox', { name: 'Search tasks' })
  await search.fill('B1 sources')
  await expect(filters(page).getByRole('button', { name: 'For you 0' })).toBeVisible()
  await selectAndCount(page, 'For you', 0)
  await expect(page.getByText('No tasks match your search.')).toBeVisible()
  // A followed deep link opens the exact detail even when the current filter and search hide its row.
  await page.evaluate((id) => {
    location.hash = `task-${id}`
  }, REVIEW)
  await expect(sheet).toBeVisible()
  await expect(cards(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Show all tasks' }).click()
  await expect(cards(page)).toHaveCount(8)
})

test('workspace tasks · a proposal adds its real decision and leaves the proposed work with the goal', async ({
  page,
}) => {
  await open(page, 'ready', proposedFixture())
  await selectAndCount(page, 'All', 6)
  await selectAndCount(page, 'For you', 3)
  await expect(page.getByRole('button', { name: /^Review the B2 workflow/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Prepare B2 prototype/ })).toHaveCount(0)
  await screenshot(page, 'after-proposed-for-you.png')
  await page.getByRole('searchbox', { name: 'Search tasks' }).fill('Prepare B2 prototype')
  await selectAndCount(page, 'All', 0)
  await expect(page.getByText('No tasks match your search.')).toBeVisible()
  await page.evaluate((id) => {
    location.hash = `task-${id}`
  }, PROTOTYPE)
  const details = page.getByRole('dialog', { name: 'Fleet handoff' })
  await expect(details.getByRole('heading', { name: 'Proposed plan' })).toBeVisible()
  await expect(details.locator('[aria-current=true]')).toHaveText('Prepare B2 prototype')
  await expect(details).not.toContainText('Up next')
  await screenshot(page, 'after-proposed-plan.png')
  await expect(cards(page)).toHaveCount(0)
})

test('workspace tasks · narrow cards, search and an unavailable source', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'refused')
  await expect(page.getByText('Project work can’t be read right now.')).toBeVisible()
  await expect(result(page)).toHaveCount(0)
  await expect(page.getByText('No tasks yet.')).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await expect
    .poll(() =>
      page
        .locator('.workspace-task-list')
        .evaluate((list) => getComputedStyle(list).gridTemplateColumns.split(' ').length),
    )
    .toBe(1)
})

test('workspace tasks · 390px presents one readable column and its review sheet stays in view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page)
  await expect(result(page)).toContainText('Changes required')
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await screenshot(page, 'after-390.png')
  await result(page).click()
  const sheet = page.getByRole('dialog', { name: 'Review B1 sources' })
  await expect(sheet.getByRole('button', { name: 'Open result' })).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  await screenshot(page, 'after-390-review.png')
})

test('workspace tasks · the Finch dependency stays readable on a narrow card', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  await open(page)
  const card = page.getByRole('button', { name: /^Prepare B2 prototype/ })
  const dependency = card.getByText('Waiting for the chief engineer’s explanation.', { exact: true })
  await expect(dependency).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const lines = await dependency.evaluate((el) => {
    const text = document.createRange()
    text.selectNodeContents(el)
    return text.getClientRects().length
  })
  expect(lines).toBeGreaterThan(1)
  await screenshot(page, 'finch-dependency-320.png')
})

test('workspace tasks · the linked report takes focus and its task reopens on return', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: /^Research report/ }).click()
  const task = page.getByRole('dialog', { name: 'Research report' })
  await task
    .locator('.work-card-foot')
    .getByRole('button', { name: /sources?/ })
    .click()
  const reader = page.getByRole('complementary', { name: 'Fixture report' })
  await expect(reader).toBeVisible()
  await expect(task).toHaveCount(0)
  await reader.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(task).toBeVisible()
})

test('workspace tasks · a completed research task keeps its report loading state and Markdown output', async ({
  page,
}) => {
  await page.goto('/room.html?place=work&hold=task')
  const task = page.getByRole('button', { name: /^Research report/ })
  await expect(task).toContainText('Complete')
  await task.click()
  const detail = page.getByRole('dialog', { name: 'Research report' })
  await expect(detail).toContainText('Reading its report…')
  await expect(detail).not.toContainText('Researching')
  await page.evaluate(() => window.fixture?.releaseTask())
  await expect(detail.getByRole('button', { name: 'Open fixture-report-v1.md, Markdown' })).toBeVisible()
  await expect(detail.getByRole('button', { name: /HTML page/ })).toHaveCount(0)
})

test('workspace tasks · retrying a failed project board restores work to the filtered collection', async ({ page }) => {
  await page.goto('/room.html?demo=1&place=work&boardRead=fail')
  const notice = page.getByRole('status').filter({ hasText: 'Project work can’t be read right now.' })
  const work = cards(page).filter({ hasText: 'Review the first-week report' })
  await expect(notice).toBeVisible({ timeout: 20_000 })
  await expect(work).toHaveCount(0)
  await page.evaluate(() => window.fixture?.failBoard(false))
  await notice.getByRole('button', { name: 'Try again' }).click()
  await expect(notice).toHaveCount(0)
  await expect(work).toBeVisible()
})

test('workspace tasks · the research task opens its designed report with exact download bytes and revision controls', async ({
  page,
}) => {
  await page.goto('/room.html?place=work&designed=on')
  const card = page.getByRole('button', { name: /^Research report/ })
  await card.focus()
  await page.keyboard.press('Enter')
  const task = page.getByRole('dialog', { name: 'Research report' })
  const output = task.getByRole('button', { name: 'Open fixture-report-v1.html, HTML page' })
  await expect(output).toContainText('design checked')
  await screenshot(page, 'flagged-research-detail.png')
  const saved = page.waitForEvent('download')
  await task.getByRole('button', { name: 'Download fixture-report-v1.html, HTML page' }).click()
  const download = await saved
  expect(download.suggestedFilename()).toBe('fixture-report-v1.html')
  expect(await readFile(await download.path(), 'utf8')).toBe(DESIGNED.text)
  await output.click()
  const reader = page.getByRole('complementary', { name: 'Fixture report' })
  const frame = reader.locator('iframe')
  await expect(frame).toHaveAttribute('sandbox', '')
  await expect(frame).toHaveAttribute('srcdoc', DESIGNED.text)
  await expect(task).toHaveCount(0)
  await reader.getByRole('button', { name: 'Revise with Sophia…' }).click()
  const revision = page.getByRole('dialog', { name: 'Revise with Sophia' })
  await expect(revision.getByText('Version 1', { exact: true })).toBeVisible()
  await expect(revision.getByRole('textbox', { name: 'What to change' })).toBeVisible()
  await expect(revision.getByRole('button', { name: 'Ask Sophia' })).toBeDisabled()
})

test('workspace tasks · a mismatched review result leaves its verdict unverified', async ({ page }) => {
  await open(page, 'mismatched')
  await expect(result(page)).toContainText('Review finished')
  await result(page).click()
  const sheet = page.getByRole('dialog', { name: 'Review B1 sources' })
  await sheet.getByRole('button', { name: 'Open result' }).click()
  await expect(sheet).toContainText('can’t be read right now')
  await expect(sheet).not.toContainText('Changes required')
})
