import { expect, test, type Page } from '@playwright/test'

// A project's human tasks as A39 serves them (docs/handoffs/FND-C5-HUMAN-TASKS-attempt-1.md): the room's fixture page
// built with VITE_SOPHIA_TASKS=1 and without the vision flag (vite.search.config.ts), so the Studio reads and writes
// tasks through its served adapter (api/tasks.ts) and the generated A39 parsers, and the fixture answers as A39 does
// (human-tasks-data.ts). A synthetic fixture, not the API: the API's own proof is human-tasks.db.test.ts. Every word is
// synthetic.

test.use({ timezoneId: 'UTC', locale: 'en-US' })

const PROJECT = '00000000-0000-4000-8000-0000000000aa'
const REPORT = '00000000-0000-4000-8000-0000000000b1'
const ME = '00000000-0000-4000-8000-0000000000a1'
/** Marco, an editor of the fixture project (fake-people.ts personId(1)). */
const MARCO = '00000000-0000-4000-8000-0000000000b1'
const taskId = (n: number) => `00000000-0000-4000-8000-0000000c${String(n).padStart(4, '0')}`
const TASKS = `/api/v1/projects/${PROJECT}/tasks`

const served = (page: Page) => page.evaluate(() => [...(window.fixture?.served ?? [])])
const requests = async (page: Page) =>
  (await served(page)).filter((s) => s.startsWith('task-request:')).map((s) => s.slice('task-request:'.length))
const reads = async (page: Page) =>
  (await served(page)).filter((s) => s.startsWith('task-read:')).map((s) => s.slice('task-read:'.length))

const brief = (page: Page) => page.locator('.project-tasks')
const rows = (page: Page) => brief(page).getByRole('list', { name: 'Project tasks' }).getByRole('listitem')
const row = (page: Page, title: string) => rows(page).filter({ hasText: title })
const pane = (page: Page) => page.getByRole('complementary', { name: 'Fixture report' })
const tabRows = (page: Page) => pane(page).getByRole('list', { name: 'Tasks' }).getByRole('listitem')

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.origin !== 'http://127.0.0.1:5198',
    (route) => route.abort(),
  )
})

test.afterEach(async ({ page }) => {
  expect(await page.evaluate(() => [...(window.fixture?.unexpected ?? [])])).toEqual([])
})

/** The room with the seeded tasks (one for nobody, one for the reader from a passage, one for Lucía, one from a passage
 * the reader may not follow), and the brief opened. */
async function openBrief(page: Page, query = '') {
  await page.goto(`/room.html?people=2&humantasks=seed${query}`)
  await expect(page.locator('.room-stage')).toBeVisible()
  await page.getByRole('button', { name: 'Brief', exact: true }).click()
  await expect(rows(page)).toHaveCount(4)
}

/** A JSON object as parsed, its fields readable; anything else fails the check. */
function record(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new Error(`not an object: ${String(value)}`)
  return { ...value }
}

/** The last write's request as sent: method, path and body. */
const lastRequest = async (page: Page) => (await requests(page)).at(-1) ?? ''

test('served tasks · the brief lists them through A39: a passage as a link only, one the reader may not follow redacted, no words of it anywhere', async ({
  page,
}) => {
  await openBrief(page)
  expect(await reads(page)).toContain(TASKS)
  const march = row(page, 'Check the March figure')
  await expect(march).toContainText('For you')
  const link = march.getByRole('link', { name: 'v1' })
  await expect(link).toHaveAttribute('href', /passage=2\.0\.3/)
  const hidden = row(page, 'Read the private draft')
  await expect(hidden).toContainText('The passage it came from isn’t available to you')
  await expect(hidden.getByRole('link')).toHaveCount(0)
  await expect(row(page, 'Book the room')).toContainText('For nobody yet')
  await expect(brief(page)).not.toContainText('The fixture holds')
  await expect(brief(page)).not.toContainText('“')
})

test('served tasks · an admin claims, releases, assigns and finishes, each against the revision shown, sent as A39 asks', async ({
  page,
}) => {
  await openBrief(page)
  const room = row(page, 'Book the room')
  await room.getByRole('button', { name: 'Claim' }).click()
  await expect(room).toContainText('For you')
  expect(await lastRequest(page)).toBe(`PUT ${TASKS}/${taskId(1)}/owner {"ownerId":"${ME}","expectedRevision":1}`)
  await room.getByRole('button', { name: 'Release' }).click()
  await expect(room).toContainText('For nobody yet')
  expect(await lastRequest(page)).toBe(`PUT ${TASKS}/${taskId(1)}/owner {"ownerId":null,"expectedRevision":2}`)
  await room.getByRole('combobox', { name: 'Assign to' }).selectOption({ label: 'Marco' })
  await expect(room).toContainText('For Marco')
  expect(await lastRequest(page)).toBe(`PUT ${TASKS}/${taskId(1)}/owner {"ownerId":"${MARCO}","expectedRevision":3}`)
  await room.getByRole('button', { name: 'Done' }).click()
  await expect(room).toContainText('Done by you.')
  expect(await lastRequest(page)).toBe(`POST ${TASKS}/${taskId(1)}/done {"expectedRevision":4}`)
  // Done, it offers nothing more.
  await expect(room.getByRole('button')).toHaveCount(0)
})

test('served tasks · a viewer finishes only a task theirs: no Claim, Release or Assign, no Done on nobody’s or Lucía’s', async ({
  page,
}) => {
  await openBrief(page, '&role=viewer')
  for (const name of ['Claim', 'Release']) await expect(brief(page).getByRole('button', { name })).toHaveCount(0)
  await expect(brief(page).getByRole('combobox', { name: 'Assign to' })).toHaveCount(0)
  await expect(row(page, 'Book the room').getByRole('button', { name: 'Done' })).toHaveCount(0)
  await expect(row(page, 'Call the venue').getByRole('button', { name: 'Done' })).toHaveCount(0)
  await row(page, 'Check the March figure').getByRole('button', { name: 'Done' }).click()
  await expect(row(page, 'Check the March figure')).toContainText('Done by you.')
  expect(await lastRequest(page)).toBe(`POST ${TASKS}/${taskId(2)}/done {"expectedRevision":1}`)
  expect(await requests(page)).toHaveLength(1)
})

test('served tasks · changed meanwhile, a Claim answers 409: the row says so and is read again as it is now', async ({
  page,
}) => {
  await openBrief(page)
  const before = (await reads(page)).filter((r) => r === TASKS).length
  // Marco took it meanwhile; this page still shows revision 1.
  await page.evaluate(([id, marco]) => window.fixture?.bumpTask(id, marco), [taskId(1), MARCO] as const)
  const room = row(page, 'Book the room')
  await room.getByRole('button', { name: 'Claim' }).click()
  expect(await lastRequest(page)).toBe(`PUT ${TASKS}/${taskId(1)}/owner {"ownerId":"${ME}","expectedRevision":1}`)
  await expect(room).toContainText('This task changed meanwhile. It’s shown as it is now.')
  await expect(room).toContainText('For Marco')
  expect((await reads(page)).filter((r) => r === TASKS).length).toBeGreaterThan(before)
})

test('served tasks · #todo-<id> opens the brief on that task, again after a reload; one that isn’t there says so', async ({
  page,
}) => {
  await page.goto(`/room.html?people=2&humantasks=seed#todo-${taskId(3)}`)
  const target = page.locator(`#todo-${taskId(3)}`)
  await expect(target).toBeFocused()
  await expect(page.getByRole('button', { name: 'Brief', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(page.locator(`#todo-${taskId(3)}`)).toBeFocused()
  const unknown = '00000000-0000-4000-8000-0000000cffff'
  await page.goto(`/room.html?people=2&humantasks=seed#todo-${unknown}`)
  await expect(page.getByText('The task you opened isn’t available.')).toBeVisible()
  expect(await reads(page)).toContain(`${TASKS}/${unknown}`)
})

/** The report open in the pane, in a call, its first paragraph's passage selected and Task pressed. */
async function startPassageTask(page: Page) {
  await page.goto(`/room.html?call=on&exchange=open&people=3&guest&report=${REPORT}&humantasks=seed`)
  const passage = pane(page).locator('.md p', { hasText: 'The fixture holds.' })
  await expect(passage).toBeVisible()
  await passage.selectText()
  await page.getByRole('toolbar', { name: 'The selected passage' }).getByRole('button', { name: 'Task' }).click()
  const form = pane(page).getByRole('form', { name: 'New task' })
  await expect(form).toBeVisible()
  return form
}

test('served tasks · a passage’s task: its words start empty and are the member’s; the request carries them and the link, never the passage’s words', async ({
  page,
}) => {
  const form = await startPassageTask(page)
  const what = form.getByRole('textbox', { name: 'What needs doing?' })
  await expect(what).toHaveValue('')
  await what.fill('Check it')
  await form.getByRole('combobox', { name: 'For' }).selectOption({ label: 'Me' })
  await form.getByRole('button', { name: 'Create' }).click()
  await expect(form).toHaveCount(0)
  const sent = await lastRequest(page)
  expect(sent.startsWith(`POST ${TASKS} `)).toBe(true)
  const body = record(JSON.parse(sent.slice(`POST ${TASKS} `.length)))
  expect(Object.keys(body).toSorted()).toEqual(['origin', 'ownerId', 'title'])
  expect([body.title, body.ownerId]).toEqual(['Check it', ME])
  const origin = record(body.origin)
  expect(Object.keys(origin).toSorted()).toEqual(['artifactId', 'block', 'count', 'versionId', 'word'])
  expect(origin.artifactId).toBe(REPORT)
  expect([typeof origin.block, typeof origin.word, origin.count]).toEqual(['number', 'number', 3])
  for (const copy of ['fixture holds', 'Fixture report', 'quote', 'sha256']) expect(sent).not.toContain(copy)
  // The report's tab shows it with its version as the link, not the passage's words.
  await pane(page)
    .getByRole('tab', { name: /^Tasks/ })
    .click()
  const made = tabRows(page).filter({ hasText: 'Check it' })
  await expect(made.getByRole('link', { name: 'v1' })).toBeVisible()
  await expect(pane(page).getByRole('list', { name: 'Tasks' })).not.toContainText('“The fixture holds.”')
})

test('served tasks · the report’s tab lists only the tasks whose passage this reader may follow', async ({ page }) => {
  await startPassageTask(page)
  await pane(page).getByRole('button', { name: 'Cancel' }).click()
  await pane(page)
    .getByRole('tab', { name: /^Tasks/ })
    .click()
  await expect(tabRows(page)).toHaveCount(1)
  await expect(tabRows(page).first()).toContainText('Check the March figure')
  expect(await reads(page)).toContain(`/api/v1/artifacts/${REPORT}/tasks`)
})

test('served tasks · an answer in the A17 proposal’s shape (a quote, no revision) is refused by the generated parser', async ({
  page,
}) => {
  await page.goto(`/room.html?call=on&exchange=open&people=3&guest&report=${REPORT}&humantasks=seed&proposedtasks=1`)
  await expect(pane(page).locator('.md p', { hasText: 'The fixture holds.' })).toBeVisible()
  await pane(page)
    .getByRole('tab', { name: /^Tasks/ })
    .click()
  await expect(pane(page).getByRole('alert')).toContainText('Tasks can’t be read now.')
  await page.evaluate(() => window.fixture?.tasksAsProposed(false))
  await pane(page).getByRole('button', { name: 'Try again' }).click()
  await expect(tabRows(page)).toHaveCount(1)
})

/** A row by its exact title (`Later task 6` is not `Later task 60`). */
const titled = (page: Page, title: string) =>
  rows(page).filter({ has: page.locator('.task-text', { hasText: new RegExp(`^${title}$`) }) })

const STALE = 'This task changed meanwhile. It’s shown as it is now.'

/** Sixty tasks newer than the seeded four, so they are past the first page; the address names one of those. */
async function openOffPage(page: Page, id: string) {
  await page.goto(`/room.html?people=2&humantasks=many#todo-${id}`)
  const named = page.locator(`#todo-${id}`)
  await expect(named).toBeFocused()
  return named
}

test('served tasks · R-C5-01: with the project’s pages and one task read, a Claim and a Done that land say so, and nothing throws', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const named = await openOffPage(page, taskId(2))
  const later = titled(page, 'Later task 60')
  await later.getByRole('button', { name: 'Claim' }).click()
  await expect(later).toContainText('For you')
  await expect(later).not.toContainText('Not sent.')
  await named.getByRole('button', { name: 'Done' }).click()
  await expect(named).toContainText('Done by you.')
  expect(errors).toEqual([])
})

test('workspace tasks · acknowledged Claim and Done refresh an off-page link while the feed is held', async ({
  page,
}) => {
  test.setTimeout(35_000)
  await gatedWorkspace(page)
  const id = taskId(1)
  const exactPath = `${TASKS}/${id}`
  const readsOf = async () => (await reads(page)).filter((path) => path === exactPath).length
  await page.goto(`/room.html?place=work&people=2&humantasks=many#todo-${id}`)
  const sheet = page.getByRole('dialog', { name: 'Book the room' })
  await expect(sheet.getByText('For nobody yet')).toBeVisible()
  await expect(page.locator('.workspace-task-card').filter({ hasText: 'Book the room' })).toHaveCount(0)
  await page.evaluate(() => window.fixture?.holdFeed(true))
  const beforeClaim = await readsOf()
  await sheet.getByRole('button', { name: 'Claim', exact: true }).click()
  await expect(sheet.getByText('For you')).toBeVisible()
  await expect.poll(readsOf).toBeGreaterThan(beforeClaim)
  const beforeDone = await readsOf()
  await sheet.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(sheet.getByText('Done by you.')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Done', exact: true })).toHaveCount(0)
  await expect.poll(readsOf).toBeGreaterThan(beforeDone)
  const exactReadsOnClose = await readsOf()
  const pageReadsOnClose = await projectReadCount(page)
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)
  await page.evaluate(() => {
    window.fixture?.holdFeed(false)
    window.fixture?.say('The latest project update')
  })
  await expect.poll(() => projectReadCount(page)).toBeGreaterThan(pageReadsOnClose)
  expect(await readsOf()).toBe(exactReadsOnClose)
  expect(await page.evaluate(() => window.workspaceReads?.emptyTaskReads)).toBe(0)
  expect(await requests(page)).toEqual([
    `PUT ${exactPath}/owner {"ownerId":"${ME}","expectedRevision":1}`,
    `POST ${exactPath}/done {"expectedRevision":2}`,
  ])
})

test('served tasks · R-C5-02: a Done whose answer is lost, retried after the task moved, keeps its key and the revision first sent', async ({
  page,
}) => {
  await openBrief(page)
  const room = row(page, 'Book the room')
  await page.evaluate(() => window.fixture?.dropNextTaskWrite())
  await room.getByRole('button', { name: 'Done' }).click()
  await expect(room).toContainText('Not confirmed. Try again.')
  const dropped = (await served(page)).find((s) => s.startsWith('task-dropped:')) ?? ''
  expect(dropped).toMatch(
    new RegExp(`^task-dropped:POST ${TASKS}/${taskId(1)}/done \\{"expectedRevision":1\\} key=.+$`),
  )
  const key = dropped.split(' key=')[1]
  // Marco takes it meanwhile, and the feed moves: the row is now at revision 2.
  await page.evaluate(([id, marco]) => window.fixture?.bumpTask(id, marco, true), [taskId(1), MARCO] as const)
  await expect(room).toContainText('For Marco')
  await room.getByRole('button', { name: 'Try again' }).click()
  await expect(room).toContainText(STALE)
  expect(await lastRequest(page)).toBe(`POST ${TASKS}/${taskId(1)}/done {"expectedRevision":1}`)
  expect((await served(page)).filter((s) => s.startsWith('task-key:')).at(-1)).toBe(`task-key:${key}`)
  await expect(room).not.toContainText('Done by you.')
})

test('served tasks · R-C5-03: an off-page task opened by #todo- is read again as the feed moves, and after a stale action; once unreadable it is no longer shown', async ({
  page,
}) => {
  const named = await openOffPage(page, taskId(2))
  await expect(named.getByRole('link', { name: 'v1' })).toBeVisible()
  const one = `${TASKS}/${taskId(2)}`
  const readsOf = async () => (await reads(page)).filter((r) => r === one).length
  const first = await readsOf()
  // Its origin is no longer this reader's to follow; the feed moves.
  await page.evaluate((id) => window.fixture?.withdrawTaskOrigin(id), taskId(2))
  await expect(named).toContainText('The passage it came from isn’t available to you')
  await expect(named.getByRole('link')).toHaveCount(0)
  expect(await readsOf()).toBeGreaterThan(first)
  // Changed meanwhile without the feed moving: its Done answers 409, and it is read again.
  await page.evaluate(([id, marco]) => window.fixture?.bumpTask(id, marco), [taskId(2), MARCO] as const)
  await named.getByRole('button', { name: 'Done' }).click()
  await expect(named).toContainText('For Marco')
  // No longer readable: the task is not shown from what was read before.
  await page.evaluate((id) => window.fixture?.hideTask(id), taskId(2))
  await expect(page.locator(`#todo-${taskId(2)}`)).toHaveCount(0)
  await expect(page.getByText('The task you opened isn’t available.')).toBeVisible()
})

test('served tasks · R-C5-04: an off-page task named, then no task named (the address cleared, or Back), with the brief open: no task is read without an id', async ({
  page,
}) => {
  await page.goto('/room.html?people=2&humantasks=many')
  await expect(page.locator('.room-stage')).toBeVisible()
  // Followed within the page: the address names an off-page task; the brief opens on it, read on its own.
  await page.evaluate((id) => {
    window.location.hash = `#todo-${id}`
  }, taskId(2))
  const named = page.locator(`#todo-${taskId(2)}`)
  await expect(named).toBeFocused()
  // No task named any more, the brief still open: by clearing the address, then by Back.
  await page.evaluate(() => {
    window.location.hash = ''
  })
  await expect(page.locator(`#todo-${taskId(2)}`)).toHaveCount(0)
  await page.goBack()
  await expect(named).toBeFocused()
  await page.goBack()
  await expect(page.locator(`#todo-${taskId(2)}`)).toHaveCount(0)
  // The feed moves meanwhile: still nothing is read without a task id.
  await page.evaluate(() => window.fixture?.withdrawTaskOrigin('00000000-0000-4000-8000-0000000c0003'))
  await expect(brief(page)).toBeVisible()
  await page.waitForTimeout(400)
  expect((await reads(page)).filter((r) => r === `${TASKS}/` || r.startsWith(`${TASKS}/?`))).toEqual([])
})

// 4321099448 / 4321099453 (FND-B98): a later page and an owner write each say they are on their way, and a later page
// that fails says only that more tasks couldn't be read, with a retry; the rows read stay. SYNTHETIC: the page's fetch
// holds or refuses those requests while a window flag says so; everything else is the fixture's A39.
interface Gate {
  holdNext?: boolean
  failNext?: boolean
  holdOwner?: boolean
  release?: () => void
  owners?: number
}
declare global {
  interface Window {
    b98?: Gate
  }
}
async function gated(page: Page) {
  await page.addInitScript((tasks) => {
    const gate: Gate = { owners: 0 }
    window.b98 = gate
    let waiting: (() => void)[] = []
    gate.release = () => {
      const now = waiting
      waiting = []
      for (const go of now) go()
    }
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- runs in the page: addInitScript sends this callback alone
    const methodOf = (input: RequestInfo | URL, init?: RequestInit) =>
      (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- runs in the page: addInitScript sends this callback alone
    const urlOf = (input: RequestInfo | URL) =>
      new URL(input instanceof Request ? input.url : String(input), location.href)
    const isNext = (method: string, url: URL) =>
      method === 'GET' && url.pathname === tasks && url.searchParams.has('cursor')
    const isOwner = (method: string, url: URL) =>
      method === 'PUT' && url.pathname.startsWith(`${tasks}/`) && url.pathname.endsWith('/owner')
    const held = (next: boolean, owner: boolean) => (next && gate.holdNext) || (owner && gate.holdOwner)
    const wrap =
      (f: typeof fetch): typeof fetch =>
      async (input, init) => {
        const url = urlOf(input)
        const method = methodOf(input, init)
        const next = isNext(method, url)
        const owner = isOwner(method, url)
        if (owner) gate.owners = (gate.owners ?? 0) + 1
        if (held(next, owner)) await new Promise<void>((go) => waiting.push(go))
        if (next && gate.failNext)
          return Response.json({ code: 'unavailable', message: 'Synthetic: unavailable' }, { status: 503 })
        return f(input, init)
      }
    let current = wrap(window.fetch.bind(window))
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      get: () => current,
      set: (f: typeof fetch) => (current = wrap(f)),
    })
  }, TASKS)
}

interface WorkspaceReads {
  holdProject?: boolean
  failProject?: boolean
  deniedTask?: string
  missingTask?: string
  unavailableTask?: string
  projectReads: number
  pendingProject: number
  failedReads: { denied: number; unavailable: number }
  emptyTaskReads: number
  release?: () => void
}

declare global {
  interface Window {
    workspaceReads?: WorkspaceReads
    releaseWorkspaceTask?: () => void
  }
}

const gatedWorkspace = (page: Page) =>
  page.addInitScript((tasks) => {
    const gate: WorkspaceReads = {
      unavailableTask: new URLSearchParams(location.search).get('unavailableTask') ?? '',
      projectReads: 0,
      pendingProject: 0,
      failedReads: { denied: 0, unavailable: 0 },
      emptyTaskReads: 0,
    }
    window.workspaceReads = gate
    const waiting: (() => void)[] = []
    gate.release = () => {
      gate.pendingProject = 0
      for (const go of waiting.splice(0)) go()
    }
    const projectList = async (read: () => Promise<Response>) => {
      gate.projectReads += 1
      const previous = await read()
      if (gate.holdProject) {
        gate.pendingProject += 1
        await new Promise<void>((go) => waiting.push(go))
      }
      return gate.failProject
        ? Response.json({ code: 'unavailable', message: 'List unavailable', retry: 'safe_read' }, { status: 503 })
        : previous
    }
    const directFailure = (path: string) => {
      const faults = [
        [gate.deniedTask, 403, 'forbidden'],
        [gate.missingTask, 422, 'not_found'],
        [gate.unavailableTask, 503, 'unavailable'],
      ] as const
      const fault = faults.find(([id]) => id && path === `${tasks}/${id}`)
      if (!fault) return null
      const [id, status, code] = fault
      gate.failedReads.denied += Number(status !== 503)
      gate.failedReads.unavailable += Number(status === 503)
      return Response.json(
        { code, message: code, requestId: id, retry: status === 503 ? 'safe_read' : 'never' },
        { status },
      )
    }
    const wrap =
      (f: typeof fetch): typeof fetch =>
      async (input, init) => {
        const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
        const url = new URL(input instanceof Request ? input.url : String(input), location.href)
        if (method !== 'GET') return f(input, init)
        if (url.pathname === `${tasks}/`) gate.emptyTaskReads += 1
        if (url.pathname === tasks && !url.searchParams.has('cursor')) return projectList(() => f(input, init))
        return directFailure(url.pathname) ?? f(input, init)
      }
    let current = wrap(window.fetch.bind(window))
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      get: () => current,
      set: (f: typeof fetch) => (current = wrap(f)),
    })
  }, TASKS)

const workspaceHumanRows = (page: Page) => page.locator('.workspace-task-card[data-kind="human"]')
const openedItemUnavailable = (page: Page) => page.getByText('The item you opened isn’t available.', { exact: true })
const assignedTasksReadError = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'Assigned tasks couldn’t be read.' })
const projectReadCount = (page: Page) => page.evaluate(() => window.workspaceReads?.projectReads ?? 0)
const pendingProjectReads = (page: Page) => page.evaluate(() => window.workspaceReads?.pendingProject ?? 0)

const workspaceSheet = (page: Page) => page.getByRole('dialog', { name: 'Book the room' })
const roomTask = (page: Page) => workspaceHumanRows(page).filter({ hasText: 'Book the room' })
const retryOpenedItem = (page: Page) =>
  page
    .getByRole('status')
    .filter({ hasText: 'The item you opened isn’t available.' })
    .getByRole('button', { name: 'Try again' })
const unavailableTaskReads = (page: Page) => page.evaluate(() => window.workspaceReads?.failedReads.unavailable ?? 0)

test('workspace tasks · a newer direct read supplies the shown owner and write revision while the list stalls and fails', async ({
  page,
}) => {
  await gatedWorkspace(page)
  await page.goto('/room.html?place=work&people=2&humantasks=seed')
  await roomTask(page).click()
  const task = workspaceSheet(page)
  await expect(task).toContainText('For nobody yet')
  await page.evaluate(
    ([id, owner]) => {
      if (window.workspaceReads) window.workspaceReads.holdProject = true
      window.fixture?.bumpTask(id, owner, true)
    },
    [taskId(1), MARCO] as const,
  )
  await expect.poll(() => pendingProjectReads(page)).toBeGreaterThan(0)
  await expect(roomTask(page)).toContainText('Unassigned')
  await expect(task).toContainText('For Marco')
  await task.getByRole('button', { name: 'Claim' }).click()
  await expect(task).toContainText('For you')
  expect(await lastRequest(page)).toBe(`PUT ${TASKS}/${taskId(1)}/owner {"ownerId":"${ME}","expectedRevision":2}`)
  await page.evaluate(() => {
    const gate = window.workspaceReads
    if (!gate) return
    gate.failProject = true
    gate.holdProject = false
    gate.release?.()
  })
  await expect(assignedTasksReadError(page)).toBeVisible()
  await task.getByRole('button', { name: 'Done' }).click()
  await expect(task).toContainText('Done by you.')
  expect(await lastRequest(page)).toBe(`POST ${TASKS}/${taskId(1)}/done {"expectedRevision":3}`)
})

async function holdWorkspaceTask(page: Page, task: string) {
  await page.evaluate((path) => {
    const fetch = window.fetch
    window.fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href)
      const response = await fetch(input, init)
      if (url.pathname === path && response.ok) {
        window.fetch = fetch
        await new Promise<void>((release) => (window.releaseWorkspaceTask = release))
      }
      return response
    }
  }, `${TASKS}/${task}`)
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  test(`workspace tasks · a failed direct link is visible before scrolling at ${viewport.width}px`, async ({
    page,
  }, info) => {
    const id = taskId(1)
    await page.setViewportSize(viewport)
    await gatedWorkspace(page)
    await page.goto(`/room.html?place=work&people=2&humantasks=many&unavailableTask=${id}#todo-${id}`)
    await expect(workspaceHumanRows(page)).toHaveCount(50)
    await expect(roomTask(page)).toHaveCount(0)

    const retry = page
      .getByRole('status')
      .filter({ hasText: 'The task you opened couldn’t be read.' })
      .getByRole('button', { name: 'Try again' })
    await expect(retry).toBeVisible()
    await expect(retry).not.toBeFocused()
    const heading = await page.getByRole('heading', { name: 'Tasks', exact: true }).boundingBox()
    const button = await retry.boundingBox()
    await page.screenshot({ path: info.outputPath('initial-viewport.png'), animations: 'disabled' })
    await info.attach('initial-viewport-bounds', {
      body: JSON.stringify({ viewport, heading, button }),
      contentType: 'application/json',
    })
    expect(heading).not.toBeNull()
    expect(button).not.toBeNull()
    expect(button?.y).toBeGreaterThanOrEqual(heading?.y ?? 0)
    expect((button?.y ?? 0) + (button?.height ?? 0)).toBeLessThanOrEqual(viewport.height)
    await expect(retry).toBeInViewport({ ratio: 1 })
  })
}

test('workspace tasks · an off-page link retries its first failed read while the list and the feed are held', async ({
  page,
}) => {
  const id = taskId(1)
  await gatedWorkspace(page)
  await page.goto('/room.html?place=work&people=2&humantasks=many')
  await expect(workspaceHumanRows(page).filter({ hasText: 'Later task 60' })).toBeVisible()
  await page.evaluate(
    ([projectId, task]) => {
      const gate = window.workspaceReads
      if (!gate) return
      gate.holdProject = true
      gate.unavailableTask = task
      window.fixture?.holdFeed(true)
      window.fixture?.refetch(['tasks', 'project', projectId])
      location.hash = `todo-${task}`
    },
    [PROJECT, id] as const,
  )
  await expect.poll(() => pendingProjectReads(page)).toBe(1)
  await expect.poll(() => unavailableTaskReads(page)).toBeGreaterThan(0)
  const exactReads = async () => (await reads(page)).filter((path) => path === `${TASKS}/${id}`).length
  expect(await exactReads()).toBe(0)
  await expect(workspaceSheet(page)).toHaveCount(0)

  const retryStatus = page.getByRole('status').filter({ hasText: /the task you opened/i })
  const retry = retryStatus.getByRole('button', { name: 'Try again' })
  await expect(retryStatus).toContainText('The task you opened couldn’t be read.')
  await expect(retry).toBeEnabled()
  const listReads = await projectReadCount(page)
  const failedReads = await unavailableTaskReads(page)
  await page.evaluate(() => {
    if (window.workspaceReads) delete window.workspaceReads.unavailableTask
  })
  await holdWorkspaceTask(page, id)

  await retry.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => Boolean(window.releaseWorkspaceTask))).toBe(true)
  await expect(retryStatus).toContainText('Reading the task you opened…')
  await expect(retry).toBeFocused()
  await expect(retry).toBeDisabled()
  await page.keyboard.press('Enter')
  await page.evaluate(() => window.releaseWorkspaceTask?.())

  const sheet = workspaceSheet(page)
  await expect(sheet).toBeFocused()
  await expect(sheet).toContainText('For nobody yet')
  await expect(sheet.getByRole('button', { name: 'Claim', exact: true })).toBeVisible()
  await expect(roomTask(page)).toHaveCount(0)
  await expect(retryStatus).toHaveCount(0)
  expect(await exactReads()).toBe(1)
  expect(await unavailableTaskReads(page)).toBe(failedReads)
  expect(await projectReadCount(page)).toBe(listReads)
  expect(await pendingProjectReads(page)).toBe(1)
  expect(await requests(page)).toEqual([])
})

test('workspace tasks · a delayed older direct read cannot roll back a newer listed revision', async ({ page }) => {
  await page.goto('/room.html?place=work&people=2&humantasks=seed')
  await expect(roomTask(page)).toBeVisible()
  await holdWorkspaceTask(page, taskId(1))
  await roomTask(page).click()
  await expect.poll(() => page.evaluate(() => Boolean(window.releaseWorkspaceTask))).toBe(true)
  await page.evaluate(
    ([projectId, id, owner]) => {
      window.fixture?.bumpTask(id, owner)
      window.fixture?.refetch(['tasks', 'project', projectId])
    },
    [PROJECT, taskId(1), MARCO] as const,
  )
  const task = workspaceSheet(page)
  await expect(task).toContainText('For Marco')
  await page.evaluate(() => {
    window.releaseWorkspaceTask?.()
    return new Promise<void>((drawn) => requestAnimationFrame(() => requestAnimationFrame(() => drawn())))
  })
  await expect(task).toContainText('For Marco')
  await task.getByRole('button', { name: 'Done' }).click()
  await expect(task).toContainText('Done by you.')
  expect(await lastRequest(page)).toBe(`POST ${TASKS}/${taskId(1)}/done {"expectedRevision":2}`)
})

test('workspace tasks · an equal-revision direct redaction survives a later 503 while the list stalls', async ({
  page,
}) => {
  await gatedWorkspace(page)
  await page.goto('/room.html?place=work&people=2&humantasks=seed')
  await workspaceHumanRows(page).filter({ hasText: 'Check the March figure' }).click()
  const task = page.getByRole('dialog', { name: 'Check the March figure' })
  await expect(task.getByRole('link', { name: 'v1' })).toBeVisible()
  await page.evaluate((id) => {
    if (window.workspaceReads) window.workspaceReads.holdProject = true
    window.fixture?.withdrawTaskOrigin(id)
  }, taskId(2))
  await expect.poll(() => pendingProjectReads(page)).toBeGreaterThan(0)
  await expect(task).toContainText('The passage it came from isn’t available to you')
  await expect(task.getByRole('link', { name: 'v1' })).toHaveCount(0)
  await page.evaluate(
    ([projectId, id]) => {
      if (window.workspaceReads) window.workspaceReads.unavailableTask = id
      window.fixture?.refetch(['tasks', 'workspace-one', projectId, id])
    },
    [PROJECT, taskId(2)] as const,
  )
  await expect.poll(() => unavailableTaskReads(page)).toBeGreaterThan(0)
  await page.evaluate(
    () => new Promise<void>((drawn) => requestAnimationFrame(() => requestAnimationFrame(() => drawn()))),
  )
  await expect(task).toContainText('The passage it came from isn’t available to you')
  await expect(task.getByRole('link', { name: 'v1' })).toHaveCount(0)
})

test('workspace tasks · a missing selected task stays unavailable through an older list and a later detail 503', async ({
  page,
}) => {
  await gatedWorkspace(page)
  await page.goto('/room.html?place=work&people=2&humantasks=seed')
  await roomTask(page).click()
  await expect(workspaceSheet(page).getByRole('button', { name: 'Done' })).toBeVisible()
  await expect.poll(() => reads(page)).toContain(`${TASKS}/${taskId(1)}`)
  await page.evaluate((projectId) => {
    if (window.workspaceReads) window.workspaceReads.holdProject = true
    window.fixture?.holdFeed(true)
    window.fixture?.refetch(['tasks', 'project', projectId])
  }, PROJECT)
  await expect.poll(() => pendingProjectReads(page)).toBe(1)
  await page.evaluate(
    ([projectId, id]) => {
      window.fixture?.hideTask(id)
      window.fixture?.refetch(['tasks', 'workspace-one', projectId, id])
    },
    [PROJECT, taskId(1)] as const,
  )
  await expect(retryOpenedItem(page)).toBeVisible()
  await expect(workspaceSheet(page)).toHaveCount(0)
  await expect(roomTask(page)).toHaveCount(0)
  await expect(workspaceHumanRows(page)).toHaveCount(3)
  await page.evaluate(() => window.workspaceReads?.release?.())
  await expect(roomTask(page)).toHaveCount(0)
  await page.evaluate(
    ([projectId, id, other, owner]) => {
      if (window.workspaceReads) {
        window.workspaceReads.holdProject = false
        window.workspaceReads.unavailableTask = id
      }
      window.fixture?.bumpTask(other, owner)
      window.fixture?.refetch(['tasks', 'project', projectId])
    },
    [PROJECT, taskId(1), taskId(2), MARCO] as const,
  )
  await expect(workspaceHumanRows(page).filter({ hasText: 'Check the March figure' })).toContainText('Marco')
  await retryOpenedItem(page).click()
  await expect.poll(() => unavailableTaskReads(page)).toBeGreaterThan(0)
  await expect(retryOpenedItem(page)).toBeVisible()
  await expect(workspaceSheet(page)).toHaveCount(0)
  await expect(roomTask(page)).toHaveCount(0)
})

for (const source of ['direct detail', 'project list'] as const) {
  test(`workspace tasks · the fresh allowed ${source} can restore an item after a terminal missing read`, async ({
    page,
  }) => {
    await gatedWorkspace(page)
    await page.goto('/room.html?place=work&people=2&humantasks=seed')
    await expect(roomTask(page)).toBeVisible()
    await page.evaluate((id) => {
      if (window.workspaceReads) window.workspaceReads.missingTask = id
    }, taskId(1))
    await roomTask(page).click()
    await expect(retryOpenedItem(page)).toBeVisible()
    await expect(roomTask(page)).toHaveCount(0)
    const projectReads = await projectReadCount(page)
    const denials = await page.evaluate(() => window.workspaceReads?.failedReads.denied)
    if (source === 'direct detail') {
      await page.evaluate(() => {
        if (window.workspaceReads) delete window.workspaceReads.missingTask
      })
      await retryOpenedItem(page).click()
    } else {
      await page.evaluate((id) => window.fixture?.refetch(['tasks', 'project', id]), PROJECT)
    }
    await expect(workspaceSheet(page).getByRole('button', { name: 'Done' })).toBeVisible()
    if (source === 'direct detail') expect(await projectReadCount(page)).toBe(projectReads)
    else expect(await page.evaluate(() => window.workspaceReads?.failedReads.denied)).toBe(denials)
  })
}

test('workspace tasks · a denied direct link fences an older list read and only a fresh list retry restores the rows', async ({
  page,
}, info) => {
  await gatedWorkspace(page)
  await page.goto('/room.html?place=work&people=2&humantasks=seed')
  const tasks = workspaceHumanRows(page)
  await expect(tasks).toHaveCount(4)
  await page.evaluate((projectId) => {
    if (window.workspaceReads) window.workspaceReads.holdProject = true
    window.fixture?.holdFeed(true)
    window.fixture?.refetch(['tasks', 'project', projectId])
  }, PROJECT)
  await expect.poll(() => pendingProjectReads(page)).toBe(1)
  await page.evaluate((id) => {
    if (window.workspaceReads) window.workspaceReads.deniedTask = id
    location.hash = `todo-${id}`
  }, taskId(90))
  await expect(openedItemUnavailable(page)).toBeVisible()
  await expect(retryOpenedItem(page)).toHaveCount(0)
  await expect(tasks).toHaveCount(0)
  await expect(page.getByText('Reading tasks…')).toBeVisible()
  await page.evaluate(() => window.workspaceReads?.release?.())
  const recovery = assignedTasksReadError(page)
  await expect(recovery).toBeVisible()
  await expect(page.getByText('Reading tasks…')).toHaveCount(0)
  await expect(tasks).toHaveCount(0)
  await info.attach('workspace-task-list-retry', {
    body: await page.screenshot({ animations: 'disabled' }),
    contentType: 'image/png',
  })
  const denied = await page.evaluate(() => window.workspaceReads?.failedReads.denied)
  await recovery.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Reading tasks…')).toBeVisible()
  await expect(tasks).toHaveCount(0)
  await expect.poll(() => pendingProjectReads(page)).toBe(1)
  await page.evaluate(() => window.workspaceReads?.release?.())
  await expect(tasks).toHaveCount(4)
  await expect(recovery).toHaveCount(0)
  await expect(openedItemUnavailable(page)).toBeVisible()
  expect(await page.evaluate(() => window.workspaceReads?.failedReads.denied)).toBe(denied)
  expect(await page.evaluate(() => window.workspaceReads?.emptyTaskReads)).toBe(0)
})

test('workspace tasks · a missing task in a readable project leaves its list in view', async ({ page }) => {
  await page.goto(`/room.html?place=work&people=2&humantasks=seed#todo-${taskId(90)}`)
  await expect(openedItemUnavailable(page)).toBeVisible()
  await expect(workspaceHumanRows(page)).toHaveCount(4)
  await expect(assignedTasksReadError(page)).toHaveCount(0)
  expect(await reads(page)).toContain(`${TASKS}/${taskId(90)}`)
})

test('served tasks · more tasks say they are coming; failing, only more tasks couldn’t be read, and Try again brings them (4321099448)', async ({
  page,
}) => {
  await gated(page)
  await page.goto('/room.html?people=2&humantasks=many')
  await expect(page.locator('.room-stage')).toBeVisible()
  await page.getByRole('button', { name: 'Brief', exact: true }).click()
  await expect(rows(page)).toHaveCount(50)
  await page.evaluate(() => {
    if (window.b98) window.b98.holdNext = true
  })
  await brief(page).getByRole('button', { name: 'More tasks' }).click()
  await expect(brief(page).getByRole('status').filter({ hasText: 'Loading more tasks' })).toBeVisible()
  // Still waiting after a few seconds: the Studio's slow-wait note (useSlow), the same words as elsewhere.
  await expect(brief(page).getByText('Taking longer than usual.')).toBeVisible({ timeout: 8000 })
  // Its read fails, and so does the one retry the read makes by itself.
  await page.evaluate(() => {
    if (!window.b98) return
    window.b98.failNext = true
    window.b98.holdNext = false
    window.b98.release?.()
  })
  await expect(brief(page).getByRole('alert')).toHaveText('Couldn’t read more tasks.', { timeout: 15_000 })
  await expect(rows(page)).toHaveCount(50)
  await page.evaluate(() => {
    if (window.b98) window.b98.failNext = false
  })
  await brief(page).getByRole('button', { name: 'Try again' }).click()
  await expect(rows(page)).toHaveCount(64)
  await expect(brief(page).getByRole('alert')).toHaveCount(0)
  await expect(brief(page).getByRole('button', { name: /More tasks|Try again/ })).toHaveCount(0)
})

test('served tasks · a Claim on its way says so in its row, sends once, and the row says the result when it lands (4321099453)', async ({
  page,
}) => {
  await gated(page)
  await openBrief(page)
  const room = row(page, 'Book the room')
  await page.evaluate(() => {
    if (window.b98) window.b98.holdOwner = true
  })
  await room.getByRole('button', { name: 'Claim' }).click()
  await expect(room.getByRole('status').filter({ hasText: 'Updating who it’s for…' })).toBeVisible()
  // A second press while it is on its way (Claim is aria-disabled, so pressed as a person can: forced) sends nothing.
  await room.getByRole('button', { name: 'Claim' }).click({ force: true })
  await expect(room.getByText('Taking longer than usual.')).toBeVisible({ timeout: 8000 })
  expect(await page.evaluate(() => window.b98?.owners)).toBe(1)
  await page.evaluate(() => {
    if (!window.b98) return
    window.b98.holdOwner = false
    window.b98.release?.()
  })
  await expect(room).toContainText('For you')
  await expect(room.getByText('Updating who it’s for…')).toHaveCount(0)
  expect(await page.evaluate(() => window.b98?.owners)).toBe(1)
})
