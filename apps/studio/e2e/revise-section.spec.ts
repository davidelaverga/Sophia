import { expect, test, type Page } from '@playwright/test'
import type { DesignEditReceipt } from '@sophia/contracts'
import { identity } from '../fixtures/data.ts'
import { accountOf } from '../src/app/auth-callback.ts'
import { taskFenceKey } from '../src/features/artifacts/task-detail-read.ts'

// The reader's real Studio components over the fixture API. Qualified funding and acknowledgements are synthetic.
const REPORT = '00000000-0000-4000-8000-0000000000b1'
const V1 = '00000000-0000-4000-8000-0000000000d1'
const V2 = '00000000-0000-4000-8000-0000000000d2'
const PROJECT = '00000000-0000-4000-8000-0000000000aa'
const DESIGN_SECTION = 'A labelled fixture designed page'
const CHANGE =
  'Finch B2: Only the chief engineer may submit a non-blank explanation. Shore assignment must wait for it.'
const revisionStore = (page: Page) =>
  page.evaluate(() =>
    Object.entries(sessionStorage).filter(
      ([key]) => key.startsWith('sophia.drafts.v1:') && key.includes('report-revision'),
    ),
  )

const pane = (page: Page) => page.locator('.report-pane')
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Revise with Sophia' })
const revise = (page: Page) => pane(page).getByRole('button', { name: 'Revise with Sophia…' })
const instruction = (page: Page) => sheet(page).getByLabel('What to change')
const ask = (page: Page) => sheet(page).getByRole('button', { name: 'Ask Sophia' })
const attempts = (page: Page, marker = 'html-edit-attempt:') =>
  page.evaluate((prefix) => (window.fixture?.served ?? []).filter((line) => line.startsWith(prefix)), marker)

async function viewDesign(page: Page, params = '', place: 'work' | 'knowledge' = 'work') {
  await page.goto(`/room.html?place=${place}&designed=on&report=${REPORT}&version=${V1}&format=html${params}`)
  await expect(page.frameLocator('iframe.report-html-frame').getByText(DESIGN_SECTION)).toBeVisible()
}

async function draftDesign(page: Page) {
  await revise(page).click()
  await sheet(page).getByRole('checkbox', { name: DESIGN_SECTION }).check()
  await instruction(page).fill(CHANGE)
}

async function readerVersion(page: Page, id: string | null, format = 'html') {
  await page.evaluate(
    ({ reportId, versionId, shownFormat }) => {
      const url = new URL(location.href)
      if (versionId === null) {
        for (const key of ['report', 'version', 'format']) url.searchParams.delete(key)
      } else {
        url.searchParams.set('report', reportId)
        url.searchParams.set('version', versionId)
        url.searchParams.set('format', shownFormat)
      }
      window.history.pushState(null, '', url)
      window.dispatchEvent(new PopStateEvent('popstate'))
    },
    { reportId: REPORT, versionId: id, shownFormat: format },
  )
}

/** Test both the keyboard path and an actual form submission against the handler's gate. */
async function tryUnavailable(page: Page) {
  await expect(ask(page)).toHaveAttribute('aria-disabled', 'true')
  await ask(page).focus()
  await page.keyboard.press('Enter')
  await sheet(page)
    .locator('form')
    .evaluate((form: HTMLFormElement) => form.requestSubmit())
  expect(await attempts(page)).toHaveLength(0)
}

test.beforeEach(async ({ baseURL, page }) => {
  await page.route(
    (url) => url.origin !== baseURL,
    (route) => route.abort(),
  )
})

test('current designed report · funding is unverified and Discard draft clears text and section', async ({ page }) => {
  await viewDesign(page)
  await draftDesign(page)
  await expect(sheet(page).getByRole('heading', { name: 'Fixture report' })).toBeVisible()
  await expect(sheet(page).getByText('Version 1', { exact: true })).toBeVisible()
  const funding = sheet(page).getByLabel('Revision funding')
  await expect(funding.getByText('Unverified', { exact: true })).toHaveCount(3)
  await expect(sheet(page).getByText(/Sending is unavailable until/)).toBeVisible()
  await tryUnavailable(page)
  await sheet(page).getByRole('button', { name: 'Discard draft' }).click()
  await expect(revise(page)).toBeFocused()
  await revise(page).click()
  await expect(instruction(page)).toHaveValue('')
  await expect(sheet(page).getByRole('checkbox', { name: DESIGN_SECTION })).not.toBeChecked()
  await page.reload()
  await revise(page).click()
  await expect(instruction(page)).toHaveValue('')
  expect(await revisionStore(page)).toHaveLength(0)
})

test('older designed report · retains its own draft across pane teardown and versions', async ({ page }) => {
  await viewDesign(page, '&versions=2&revise=qualified')
  await draftDesign(page)
  await expect(sheet(page).getByText(/only the current designed version/)).toBeVisible()
  await tryUnavailable(page)
  await page.keyboard.press('Escape')
  await expect(revise(page)).toBeFocused()
  await pane(page).getByRole('button', { name: 'Close', exact: true }).click()
  await expect(pane(page)).toHaveCount(0)
  await readerVersion(page, V2, 'markdown')
  await revise(page).click()
  await expect(sheet(page).getByText('Version 2', { exact: true })).toBeVisible()
  await expect(instruction(page)).toHaveValue('')
  await page.keyboard.press('Escape')
  await readerVersion(page, V1)
  await revise(page).click()
  await expect(sheet(page).getByText('Version 1', { exact: true })).toBeVisible()
  await expect(instruction(page)).toHaveValue(CHANGE)
  await expect(sheet(page).getByRole('checkbox', { name: DESIGN_SECTION })).toBeChecked()
  await page.evaluate(() => window.fixture?.away())
  await expect(sheet(page)).toHaveCount(0)
  await page.evaluate(() => window.fixture?.back())
  await readerVersion(page, V1)
  await revise(page).click()
  await expect(instruction(page)).toHaveValue(CHANGE)
})

for (const viewport of ['desktop', '@phone']) {
  test(`older PDF ${viewport} · follows its history, preserves its format on reload and drafts against checked report sections`, async ({
    page,
  }) => {
    await page.goto(`/room.html?place=knowledge&report=${REPORT}&versions=2&format=pdf&revision-pdf=1`)
    await pane(page)
      .getByRole('tab', { name: /^History/ })
      .click()
    await pane(page)
      .locator('.report-version')
      .filter({ hasText: 'v1' })
      .getByRole('button', { name: 'Show this version' })
      .click()
    await pane(page)
      .getByRole('tab', { name: /Sources/ })
      .click()
    await expect(pane(page).getByText('A labelled fixture page', { exact: true })).toBeVisible()
    await pane(page).getByRole('tab', { name: 'Document' }).click()
    await expect(pane(page).getByRole('toolbar', { name: 'PDF' })).toBeVisible()
    await expect(pane(page).locator('.pdf-page canvas')).toBeVisible()
    const retained = page.url()
    await page.reload()
    await expect(pane(page).locator('.report-meta')).toContainText('PDF · v1')
    await expect(pane(page).locator('.pdf-page canvas')).toBeVisible()
    await revise(page).focus()
    await page.keyboard.press('Enter')
    await expect(sheet(page)).toBeFocused()
    await expect(sheet(page).getByText('Version 1', { exact: true })).toBeVisible()
    const conclusion = sheet(page).getByRole('checkbox', { name: 'Conclusion' })
    await conclusion.focus()
    await page.keyboard.press('Space')
    await expect(conclusion).toBeChecked()
    await instruction(page).fill(CHANGE)
    await expect(
      sheet(page).getByText(/Sending requires the current designed HTML version and a qualified resource/),
    ).toBeVisible()
    await tryUnavailable(page)
    expect(await sheet(page).evaluate((panel) => panel.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize()?.width ?? 0,
    )
    await page.keyboard.press('Escape')
    await expect(revise(page)).toBeFocused()
    await expect(page).toHaveURL(retained)
    await expect(pane(page).locator('.pdf-page canvas')).toBeVisible()
    await page.reload()
    await expect(pane(page).locator('.report-meta')).toContainText('PDF · v1')
    await revise(page).click()
    await expect(instruction(page)).toHaveValue(CHANGE)
    await expect(conclusion).toBeChecked()
    await tryUnavailable(page)
  })
}

test('version without section headings gives a reason and offers no checkboxes', async ({ page }) => {
  await page.goto(`/room.html?place=knowledge&report=${REPORT}&versions=3`)
  await revise(page).click()
  await expect(sheet(page).getByText('This version has no named sections to select.')).toBeVisible()
  await expect(sheet(page).getByRole('checkbox')).toHaveCount(0)
  await expect(ask(page)).toHaveAttribute('aria-disabled', 'true')
})

test('a viewer has no revision action', async ({ page }) => {
  await viewDesign(page, '&role=viewer&revise=qualified')
  await expect.poll(async () => page.evaluate(() => (window.fixture?.served ?? []).includes('versions:1'))).toBe(true)
  await expect(revise(page)).toHaveCount(0)
})

test('report authorization lost during drafting removes the sheet and its words', async ({ page }) => {
  await viewDesign(page)
  await draftDesign(page)
  await page.evaluate(() => {
    window.fixture?.failVersions('not_found')
    window.fixture?.reviseLive()
  })
  await expect(pane(page).getByText('This report isn’t available to you.')).toBeVisible()
  await expect(sheet(page)).toHaveCount(0)
  await expect(revise(page)).toHaveCount(0)
  expect(await revisionStore(page)).toHaveLength(0)
  expect(await attempts(page)).toHaveLength(0)
})

test('synthetic qualified revision · a definite refusal leaves a usable draft', async ({ page }) => {
  await viewDesign(page, '&revise=qualified')
  await page.evaluate(() => window.fixture?.failEdit())
  await draftDesign(page)
  await expect(sheet(page).getByText('Fixture research grant')).toBeVisible()
  await ask(page).click()
  await expect(sheet(page).getByRole('alert')).toHaveText('A design of this page is under way')
  await expect(instruction(page)).toBeEditable()
  await expect(instruction(page)).toHaveValue(CHANGE)
})

test('synthetic delayed admission · Close leaves it running and the late receipt stays with its original version', async ({
  page,
}) => {
  await viewDesign(page, '&revise=qualified')
  await page.evaluate(() => window.fixture?.holdEdit(true))
  await draftDesign(page)
  await ask(page).click()
  await expect(instruction(page)).toHaveAttribute('readonly', '')
  await expect(sheet(page).getByRole('checkbox', { name: DESIGN_SECTION })).toBeDisabled()
  await expect(sheet(page).getByRole('status')).toContainText('Taking longer than usual', { timeout: 9000 })
  await expect(sheet(page).getByRole('button', { name: 'Stop work' })).toHaveCount(0)
  await sheet(page).locator('.rename-acts').getByRole('button', { name: 'Close', exact: true }).click()
  await expect(revise(page)).toBeFocused()
  await expect(pane(page).locator('.report-revise').getByRole('status')).toContainText('Waiting for Sophia')
  await pane(page).getByRole('button', { name: 'Close', exact: true }).click()
  await expect(pane(page)).toHaveCount(0)
  await page.evaluate(() => window.fixture?.reviseLive())
  await readerVersion(page, V2, 'markdown')
  await revise(page).click()
  await expect(sheet(page).getByText('Version 2', { exact: true })).toBeVisible()
  await expect(instruction(page)).toHaveValue('')
  await page.evaluate(() => window.fixture?.holdEdit(false))
  await expect(sheet(page).getByRole('status')).toBeEmpty()
  await page.keyboard.press('Escape')
  await readerVersion(page, V1)
  await expect(pane(page).locator('.report-revise').getByRole('status')).toHaveText(
    'Sophia accepted the revision request.',
  )
  await revise(page).click()
  await expect(instruction(page)).toHaveValue(CHANGE)
  expect(await attempts(page)).toHaveLength(1)
  expect((await attempts(page))[0]).toContain(`:${V1}:s1:${CHANGE}`)
})

test('synthetic lost acknowledgement · reload reconciles under the original key, body and version', async ({
  page,
}) => {
  await viewDesign(page, '&revise=qualified')
  await page.evaluate(() => window.fixture?.loseEditReply())
  await draftDesign(page)
  await ask(page).click()
  await expect(sheet(page).getByRole('status')).toContainText('could not be confirmed')
  const [first] = await attempts(page)
  const receipts = await page.evaluate(() => window.fixture?.revisionReceipts() ?? [])
  expect(receipts).toHaveLength(1)
  await page.reload()
  await page.evaluate((recorded) => window.fixture?.seedRevisionReceipts(recorded), receipts)
  await revise(page).click()
  await expect(instruction(page)).toHaveValue(CHANGE)
  await expect(ask(page)).toHaveCount(0)
  expect(await attempts(page)).toEqual([])
  await sheet(page).getByRole('button', { name: 'Reconcile request' }).click()
  await expect(sheet(page).getByRole('status')).toHaveText('Sophia accepted the revision request.')
  const [second] = await attempts(page)
  expect(first).toContain(`:${V1}:s1:${CHANGE}`)
  expect(second).toBe(first)
  expect(await attempts(page, 'html-edit:')).toHaveLength(0)
  expect(JSON.stringify(await revisionStore(page))).not.toContain(CHANGE)
  await page.reload()
  await revise(page).click()
  await expect(sheet(page).getByRole('status')).toHaveText('Sophia accepted the revision request.')
  await expect(ask(page)).toHaveCount(0)
})

test('synthetic lost acknowledgement · a newer version leaves reconciliation blocked on its old target', async ({
  page,
}) => {
  await viewDesign(page, '&revise=qualified')
  await page.evaluate(() => window.fixture?.loseEditReply())
  await draftDesign(page)
  await ask(page).click()
  await expect(sheet(page).getByRole('status')).toContainText('could not be confirmed')
  await page.evaluate(() => window.fixture?.reviseLive())
  await expect(sheet(page).getByText(/only the current designed version/)).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Reconcile request' })).toHaveAttribute('aria-disabled', 'true')
  await sheet(page)
    .locator('form')
    .evaluate((form: HTMLFormElement) => form.requestSubmit())
  expect(await attempts(page)).toHaveLength(1)
})

test('closed reader · losing the editor role purges the saved revision before rejoining as editor', async ({
  page,
}) => {
  await viewDesign(page)
  await draftDesign(page)
  expect(await revisionStore(page)).toHaveLength(1)
  await page.keyboard.press('Escape')
  await pane(page).getByRole('button', { name: 'Close', exact: true }).click()
  await expect(pane(page)).toHaveCount(0)
  await page.evaluate(() => window.fixture?.roleByAdmin('viewer'))
  await expect.poll(() => revisionStore(page)).toHaveLength(0)
  await page.evaluate(() => window.fixture?.roleByAdmin('editor'))
  await readerVersion(page, V1)
  await revise(page).click()
  await expect(instruction(page)).toHaveValue('')
  await expect(sheet(page).getByRole('checkbox', { name: DESIGN_SECTION })).not.toBeChecked()
})

test('storage refuses a pending write · no request is sent and the page holds the typed words', async ({ page }) => {
  await viewDesign(page, '&revise=qualified')
  await draftDesign(page)
  await page.evaluate(() => {
    const set: unknown = Reflect.get(Storage.prototype, 'setItem')
    Storage.prototype.setItem = function (key, value) {
      if (key.includes('report-revision')) throw new DOMException('Fixture quota', 'QuotaExceededError')
      if (typeof set === 'function') Reflect.apply(set, this, [key, value])
    }
  })
  await ask(page).click()
  await expect(sheet(page).getByRole('alert')).toContainText('couldn’t update its saved revision')
  await expect(instruction(page)).toHaveValue(CHANGE)
  await tryUnavailable(page)
})

test('storage refuses reading a held request after reload · no fresh request is offered', async ({ page }) => {
  await viewDesign(page, '&revise=qualified')
  await page.evaluate(() => window.fixture?.loseEditReply())
  await draftDesign(page)
  await ask(page).click()
  await expect(sheet(page).getByRole('status')).toContainText('could not be confirmed')
  await page.addInitScript(() => {
    const get: unknown = Reflect.get(Storage.prototype, 'getItem')
    Storage.prototype.getItem = function (key) {
      if (key.includes('report-revision')) throw new DOMException('Fixture denial', 'SecurityError')
      const found: unknown = typeof get === 'function' ? Reflect.apply(get, this, [key]) : null
      return typeof found === 'string' ? found : null
    }
  })
  await page.reload()
  await revise(page).click()
  await expect(sheet(page).getByRole('alert')).toContainText('couldn’t read its saved revision')
  await expect(instruction(page)).toHaveValue('')
  await sheet(page).getByRole('checkbox', { name: DESIGN_SECTION }).check()
  await instruction(page).fill('A new request that cannot be sent')
  await tryUnavailable(page)
})

test('synthetic late receipt · a revoked editor’s saved request and words stay purged', async ({ page }) => {
  await viewDesign(page, '&revise=qualified')
  await page.evaluate(() => window.fixture?.holdEdit(true))
  await draftDesign(page)
  await ask(page).click()
  await expect(sheet(page).getByRole('status')).toContainText('Waiting for Sophia')
  expect(await revisionStore(page)).toHaveLength(1)
  await page.evaluate(() => window.fixture?.roleByAdmin('viewer'))
  await expect(sheet(page)).toHaveCount(0)
  await expect.poll(() => revisionStore(page)).toHaveLength(0)
  await page.evaluate(() => window.fixture?.holdEdit(false))
  await page.evaluate(() => window.fixture?.roleByAdmin('editor'))
  await revise(page).click()
  await expect(instruction(page)).toHaveValue('')
  await expect(sheet(page).getByRole('status')).toBeEmpty()
  expect(await revisionStore(page)).toHaveLength(0)
  expect(await attempts(page)).toHaveLength(1)
})

const retentionElapsed = (page: Page) => page.clock.setFixedTime(new Date(Date.now() + 25 * 60 * 60 * 1000))

test('synthetic aged revision · a genuine unconfirmed request retains its exact reference and cannot send', async ({
  page,
}) => {
  await viewDesign(page, '&revise=qualified')
  await page.evaluate(() => window.fixture?.loseEditReply())
  await draftDesign(page)
  await ask(page).click()
  await expect(sheet(page).getByRole('status')).toContainText('could not be confirmed')
  const [recorded] = await page.evaluate(() => window.fixture?.revisionReceipts() ?? [])
  expect(recorded).toBeDefined()
  const key = recorded?.[0] ?? ''
  await retentionElapsed(page)
  await page.reload()
  await revise(page).click()
  await expect(sheet(page).getByRole('status')).toContainText('Sending stays on hold.')
  const reference = sheet(page).getByLabel('Revision reference')
  await expect(reference).toContainText(key)
  await expect(reference).toContainText(V1)
  await expect(instruction(page)).toHaveCount(0)
  await expect(sheet(page).getByRole('button', { name: /Ask Sophia|Reconcile request/ })).toHaveCount(0)
  await sheet(page)
    .locator('form')
    .evaluate((form: HTMLFormElement) => form.requestSubmit())
  expect(await attempts(page)).toEqual([])
  const stored = JSON.stringify(await revisionStore(page))
  expect(stored).toContain(key)
  expect(stored).not.toContain(CHANGE)
  await page.evaluate(() => window.fixture?.roleByAdmin('viewer'))
  await expect(sheet(page)).toHaveCount(0)
  await expect.poll(() => revisionStore(page)).toHaveLength(0)
})

test('synthetic aged revision · a confirmed task reference checks its current outcome separately from the durable receipt', async ({
  page,
}) => {
  await viewDesign(page, '&revise=qualified')
  await draftDesign(page)
  await ask(page).click()
  await expect(sheet(page).getByRole('status')).toHaveText('Sophia accepted the revision request.')
  const receipts = await page.evaluate(() => window.fixture?.revisionReceipts() ?? [])
  expect(receipts).toHaveLength(1)
  const taskId = receipts[0]?.[1].taskId ?? ''
  await retentionElapsed(page)
  await page.reload()
  await page.evaluate(
    (recorded) => window.fixture?.seedRevisionReceipts(recorded),
    receipts.map<[string, DesignEditReceipt]>(([key, receipt]) => [key, { ...receipt, state: 'failed' }]),
  )
  await revise(page).click()
  await expect(sheet(page).getByRole('status')).toHaveText('Sophia accepted the revision request.')
  await expect(sheet(page).getByLabel('Revision task')).toContainText(taskId)
  await sheet(page).getByRole('button', { name: 'Check task status' }).click()
  await expect(sheet(page).getByRole('status', { name: 'Checked task status' })).toHaveText(
    'The revision request failed.',
  )
  expect(await attempts(page, 'revision-task:')).toEqual([`revision-task:${taskId}`])
  expect(await attempts(page)).toEqual([])
  await expect(sheet(page)).not.toContainText('Fixture task text')
  await page.evaluate(
    ([recorded, wrongVersion]) =>
      window.fixture?.seedRevisionReceipts(
        recorded.map<[string, DesignEditReceipt]>(([key, receipt]) => [
          key,
          { ...receipt, versionId: wrongVersion, state: 'published' },
        ]),
      ),
    [receipts, V2] as const,
  )
  await sheet(page).getByRole('button', { name: 'Check task status' }).click()
  await expect(sheet(page).getByRole('alert')).toHaveText('Couldn’t verify the task status from this report.')
  await expect(sheet(page).getByRole('status', { name: 'Checked task status' })).toHaveCount(0)
  await page.reload()
  await revise(page).click()
  await expect(sheet(page).getByRole('status')).toHaveText('Sophia accepted the revision request.')
  await expect(sheet(page).getByLabel('Revision task')).toContainText(taskId)
  await expect(sheet(page).getByRole('button', { name: /Ask Sophia|Reconcile request/ })).toHaveCount(0)
})

const checkedTask = (page: Page) => sheet(page).getByRole('status', { name: 'Checked task status' })
const taskStatusButton = (page: Page) => sheet(page).getByRole('button', { name: 'Check task status' })

function taskFence(page: Page, taskId: string) {
  return page.evaluate(
    (key) => {
      const value: unknown = window.fixture?.fenceOf(key)
      if (typeof value !== 'object' || value === null || !('allowedFrom' in value) || !('refusedAt' in value))
        return null
      return typeof value.allowedFrom === 'number' && typeof value.refusedAt === 'number'
        ? { allowedFrom: value.allowedFrom, refusedAt: value.refusedAt }
        : null
    },
    taskFenceKey({ account: accountOf(identity), projectId: PROJECT, taskId }),
  )
}

async function checkTemporaryTaskFailure(page: Page, taskId: string) {
  const before = await taskFence(page, taskId)
  const count = (await attempts(page, `revision-task:${taskId}`)).length
  await page.evaluate(() => window.fixture?.failRevisionTask('unavailable'))
  await taskStatusButton(page).click()
  await expect(taskStatusButton(page)).toBeEnabled()
  await expect.poll(() => attempts(page, `revision-task:${taskId}`)).toHaveLength(count + 1)
  await expect(sheet(page).getByRole('alert')).toHaveText('Task status is unavailable to you.')
  await expect(checkedTask(page)).toHaveCount(0)
  expect(await taskFence(page, taskId)).toEqual(before)
}

test('synthetic revision task status · an independent refusal withholds the checked state and an older reply after reopening', async ({
  page,
}) => {
  await viewDesign(page, '&revise=qualified')
  await draftDesign(page)
  await ask(page).click()
  await expect(sheet(page).getByRole('status')).toHaveText('Sophia accepted the revision request.')
  const receipts = await page.evaluate(() => window.fixture?.revisionReceipts() ?? [])
  expect(receipts).toHaveLength(1)
  const [key, receipt] = receipts[0] ?? []
  const taskId = receipt?.taskId ?? ''
  const readCount = (p: Page) => attempts(p, `revision-task:${taskId}`)
  const forced = (state: DesignEditReceipt['state']) =>
    receipts.map<[string, DesignEditReceipt]>(([id, value]) => [id, { ...value, state }])
  await page.evaluate((recorded) => window.fixture?.seedRevisionReceipts(recorded), forced('failed'))
  await taskStatusButton(page).click()
  await expect(checkedTask(page)).toHaveText('The revision request failed.')
  const original = JSON.stringify(await revisionStore(page))
  expect(original).toContain(key)
  expect(original).toContain(taskId)
  expect(original).toContain('designing')
  expect(original).not.toContain('failed')

  await page.evaluate(() => window.fixture?.failRevisionTask('forbidden'))
  expect(await page.evaluate((id) => window.fixture?.probeRevisionTask(id), taskId)).toBe(false)
  await expect(sheet(page).getByRole('alert')).toHaveText('Task status is unavailable to you.')
  await expect(checkedTask(page)).toHaveCount(0)

  await page.evaluate((recorded) => {
    window.fixture?.seedRevisionReceipts(recorded)
    window.fixture?.failRevisionTask(false)
    window.fixture?.holdRevisionTask(true)
  }, forced('published'))
  await taskStatusButton(page).click()
  await expect.poll(() => readCount(page)).toHaveLength(3)
  await page.keyboard.press('Escape')
  await expect(sheet(page)).toHaveCount(0)
  await revise(page).click()
  await page.evaluate(() => window.fixture?.failRevisionTask('forbidden'))
  await taskStatusButton(page).click()
  await expect.poll(() => readCount(page)).toHaveLength(4)
  await expect(sheet(page).getByRole('alert')).toHaveText('Task status is unavailable to you.')
  const refused = await taskFence(page, taskId)
  expect(refused?.refusedAt).toBeGreaterThan(refused?.allowedFrom ?? 0)
  await page.evaluate(() => window.fixture?.holdRevisionTask(false))
  // Wait for the older authorized response to reach ownedTaskRead, then check it did not lift or bypass the refusal.
  await expect.poll(async () => (await taskFence(page, taskId))?.allowedFrom).toBeGreaterThan(refused?.allowedFrom ?? 0)
  const late = await taskFence(page, taskId)
  expect(late?.refusedAt).toBeGreaterThan(late?.allowedFrom ?? 0)
  await expect(checkedTask(page)).toHaveCount(0)
  await expect(sheet(page).getByRole('status')).toHaveText('Sophia accepted the revision request.')
  expect(JSON.stringify(await revisionStore(page))).toBe(original)

  await checkTemporaryTaskFailure(page, taskId)

  await page.evaluate(() => window.fixture?.failRevisionTask(false))
  await taskStatusButton(page).click()
  await expect(checkedTask(page)).toHaveText('The revision was published.')
  await expect(sheet(page).getByRole('alert')).toHaveCount(0)
  expect(JSON.stringify(await revisionStore(page))).toBe(original)
})

test('synthetic confirmed revision receipt mounts without a React render-phase update', async ({ page }) => {
  const renderErrors: string[] = []
  const pageErrors: string[] = []
  page.on('console', (message) => {
    if (/Cannot update a component .* while rendering a different component/.test(message.text())) {
      renderErrors.push(message.text())
    }
  })
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await viewDesign(page, '&revise=qualified', 'knowledge')
  await draftDesign(page)
  await ask(page).click()
  await expect(sheet(page).getByRole('status')).toHaveText('Sophia accepted the revision request.')
  await expect(taskStatusButton(page)).toBeVisible()
  await page.reload()
  await revise(page).click()
  await expect(sheet(page).getByRole('status')).toHaveText('Sophia accepted the revision request.')
  await expect(taskStatusButton(page)).toBeVisible()
  expect(renderErrors).toEqual([])
  expect(pageErrors).toEqual([])
})
