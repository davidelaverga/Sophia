import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { identity } from '../fixtures/data.ts'
import { DESIGN_TASK, TASK } from '../fixtures/report-data.ts'
import { accountOf } from '../src/app/auth-callback.ts'
import { taskFenceKey } from '../src/features/artifacts/task-detail-read.ts'

const PROJECT = '00000000-0000-4000-8000-0000000000aa'
const ROOT = `/api/v1/projects/${PROJECT}`
const REFUSED = 'This task isn’t available to you.'
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Task unavailable' })
const filters = (page: Page) => page.getByRole('group', { name: 'Task filters' })
const unavailable = (page: Page) => page.getByRole('list', { name: 'Unavailable tasks' })
const byTask = (page: Page, id: string) => page.locator(`.workspace-task-card[data-task="${id}"]`)

function watchNativeWorkspace({ id, title }: { id: string; title: string }) {
  const found = () =>
    !!document.querySelector(`.workspace-task-card[data-task="${id}"]`) ||
    [...document.querySelectorAll('.workspace-task-sheet h2')].some((head) => head.textContent.trim() === title)
  window.nativeTaskExposed = found()
  new MutationObserver(() => {
    if (found()) window.nativeTaskExposed = true
  }).observe(document, { childList: true, subtree: true, characterData: true })
}

async function screenshot(page: Page, name: string) {
  const dir = process.env.SOPHIA_TASKS_EVIDENCE
  if (dir) await page.screenshot({ path: join(dir, name), animations: 'disabled' })
}

test('native refusal · design leaves no title, status or copy in Workspace, including when reloaded', async ({
  page,
}) => {
  await page.goto('/room.html?place=work&designcard=on&designed=on&designfail=forbidden')
  await byTask(page, DESIGN_TASK).click()
  await expect(sheet(page).getByText(REFUSED)).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Copy link' })).toHaveCount(0)
  await expect(sheet(page)).not.toContainText('HTML page design')
  await expect(byTask(page, DESIGN_TASK)).toHaveCount(0)
  await screenshot(page, 'native-refusal-detail.png')
  await page.keyboard.press('Escape')
  await expect(unavailable(page).getByText(REFUSED)).toBeVisible()
  await expect(unavailable(page)).not.toContainText(/HTML page design|Active|Sophia/)
  await screenshot(page, 'native-refusal-list.png')
  await page.getByRole('searchbox', { name: 'Search tasks' }).fill('HTML page design')
  await expect(filters(page).getByRole('button', { name: 'All 0' })).toBeVisible()
  await expect(unavailable(page)).toHaveCount(0)
  await page.addInitScript(watchNativeWorkspace, { id: DESIGN_TASK, title: 'HTML page design' })
  await page.evaluate(
    (id) => history.replaceState(null, '', `/room.html?place=work&designcard=on&designed=on#task-${id}`),
    DESIGN_TASK,
  )
  await page.reload()
  await expect(sheet(page).getByText(REFUSED)).toBeVisible()
  await expect(byTask(page, DESIGN_TASK)).toHaveCount(0)
  expect(await page.evaluate(() => window.nativeTaskExposed)).toBe(false)
  expect(
    await page.evaluate(() => (window.fixture?.served ?? []).filter((line) => line.startsWith('design:'))),
  ).toEqual([])
  await sheet(page).getByRole('button', { name: 'Try again' }).click()
  const restored = page.getByRole('dialog', { name: 'HTML page design' })
  await expect(restored.getByText('HTML page design · from report v1')).toBeVisible()
  await expect(restored.getByRole('button', { name: 'Copy link' })).toBeVisible()
})

interface HeldTask {
  pending: boolean
  released: boolean
  unavailable: number
  release?: () => void
}

declare global {
  interface Window {
    olderNativeTask?: HeldTask
    nativeTaskExposed?: boolean
    heldNativeDenial?: () => void
  }
}

async function holdDenial(page: Page) {
  await page.evaluate((path) => {
    const fetch = window.fetch
    window.fetch = async (input, init) => {
      const response = await fetch(input, init)
      const url = new URL(input instanceof Request ? input.url : String(input), location.href)
      if (url.pathname === path && response.status === 403)
        await new Promise<void>((release) => (window.heldNativeDenial = release))
      return response
    }
  }, `${ROOT}/native-tasks/${TASK}`)
}

for (const timing of ['in Studio', 'after leaving Studio'] as const) {
  test(`native refusal · Made by Sophia ${timing} fences the addressed Tasks reload`, async ({ page }) => {
    await page.goto('/room.html?call=on&people=2&floor=1&sophia=listening')
    await expect(page.getByRole('button', { name: 'Leave the room' })).toBeVisible()
    if (timing === 'after leaving Studio') await holdDenial(page)
    await page.evaluate(() => {
      window.fixture?.refuseTask()
      window.fixture?.notice()
    })
    const made = page.getByRole('group', { name: 'Made by Sophia' })
    await expect(made).toBeVisible()
    if (timing === 'in Studio') {
      await expect(made.getByText(REFUSED)).toBeVisible()
    } else {
      await expect.poll(() => page.evaluate(() => !!window.heldNativeDenial)).toBe(true)
      await page.getByRole('link', { name: 'Knowledge' }).click()
      await expect(page.getByRole('heading', { name: 'Knowledge', exact: true })).toBeVisible()
      await expect(made).toHaveCount(0)
      await page.evaluate(() => window.heldNativeDenial?.())
      const cacheKey = taskFenceKey({ account: accountOf(identity), projectId: PROJECT, taskId: TASK })
      await expect
        .poll(() => page.evaluate((key) => window.fixture?.fenceOf(key), cacheKey))
        .toMatchObject({
          refusedAt: expect.any(Number),
          allowedFrom: 0,
        })
    }
    await expect(filters(page)).toHaveCount(0)
    await page.addInitScript(watchNativeWorkspace, { id: TASK, title: 'Research report' })
    await page.evaluate((id) => history.replaceState(null, '', `/room.html?place=work#task-${id}`), TASK)
    await page.reload()
    await expect(sheet(page).getByText(REFUSED)).toBeVisible()
    await expect(byTask(page, TASK)).toHaveCount(0)
    expect(await page.evaluate(() => window.nativeTaskExposed)).toBe(false)
    expect(
      await page.evaluate(() => (window.fixture?.served ?? []).filter((line) => line.startsWith('task:'))),
    ).toEqual([])
    await sheet(page).getByRole('button', { name: 'Try again' }).click()
    await expect(
      page.getByRole('dialog', { name: 'Research report' }).getByRole('button', {
        name: 'Open fixture-report-v1.md, Markdown',
      }),
    ).toBeVisible()
  })
}

async function holdOlderRead(page: Page) {
  await page.evaluate((path) => {
    const fetch = window.fetch
    const hold: HeldTask = { pending: false, released: false, unavailable: 0 }
    window.olderNativeTask = hold
    window.fetch = async (input, init) => {
      const response = await fetch(input, init)
      const url = new URL(input instanceof Request ? input.url : String(input), location.href)
      if (url.pathname !== path) return response
      if (response.status === 503) hold.unavailable += 1
      if (!response.ok || hold.pending) return response
      hold.pending = true
      await new Promise<void>((release) => (hold.release = release))
      hold.released = true
      return response
    }
    window.fixture?.refetch(['native-task'])
  }, `${ROOT}/native-tasks/${TASK}`)
  await expect.poll(() => page.evaluate(() => window.olderNativeTask?.pending)).toBe(true)
}

test('native refusal · completed research stays fenced after an older successful read and a later 503', async ({
  page,
}) => {
  await page.goto('/room.html?place=work')
  await filters(page).getByRole('button', { name: 'Complete 1' }).click()
  await byTask(page, TASK).click()
  const detail = page.getByRole('dialog', { name: 'Research report' })
  const markdown = detail.getByRole('button', { name: 'Open fixture-report-v1.md, Markdown' })
  await expect(markdown).toBeVisible()
  await holdOlderRead(page)
  await page.evaluate(() => {
    window.fixture?.refuseTask()
    window.fixture?.refetch(['native-task'])
  })
  await expect(sheet(page).getByText(REFUSED)).toBeVisible()
  await page.evaluate(watchNativeWorkspace, { id: TASK, title: 'Research report' })
  await page.evaluate(() => window.olderNativeTask?.release?.())
  await expect.poll(() => page.evaluate(() => window.olderNativeTask?.released)).toBe(true)
  await page.evaluate(() => new Promise((present) => requestAnimationFrame(() => requestAnimationFrame(present))))
  await expect(detail).toHaveCount(0)
  await expect(byTask(page, TASK)).toHaveCount(0)
  expect(await page.evaluate(() => window.nativeTaskExposed)).toBe(false)
  await page.keyboard.press('Escape')
  await expect(filters(page).getByRole('button', { name: 'Complete 0' })).toBeVisible()
  await expect(unavailable(page)).toHaveCount(0)
  await filters(page).getByRole('button', { name: 'All 0' }).click()
  const retry = unavailable(page).getByRole('button', { name: 'Try again' })
  await page.evaluate(() => {
    window.fixture?.refuseTask(false)
    window.fixture?.failTask(true)
  })
  await retry.click()
  await expect(retry).not.toHaveAttribute('aria-disabled')
  await expect(byTask(page, TASK)).toHaveCount(0)
  await expect(unavailable(page).getByText(REFUSED)).toBeVisible()
  await page.evaluate(() => window.fixture?.failTask(false))
  await retry.click()
  await expect(byTask(page, TASK)).toContainText('Complete')
  await byTask(page, TASK).click()
  await expect(markdown).toBeVisible()
  const failures = await page.evaluate(() => window.olderNativeTask?.unavailable ?? 0)
  await page.evaluate(() => {
    window.fixture?.failTask()
    window.fixture?.refetch(['native-task'])
  })
  await expect.poll(() => page.evaluate(() => window.olderNativeTask?.unavailable ?? 0)).toBeGreaterThan(failures)
  await expect(detail).toContainText('Report ready')
  await expect(markdown).toBeVisible()
  await expect(sheet(page)).toHaveCount(0)
})

async function historicalBrief(page: Page) {
  await page.addInitScript(
    ({ root, id }) => {
      const brief = (task: unknown) =>
        typeof task === 'object' && task !== null && 'id' in task && task.id === id
          ? { ...task, kind: 'draft_brief' }
          : task
      let fetch = window.fetch
      Object.defineProperty(window, 'fetch', {
        configurable: true,
        set: (delegate: typeof fetch) => (fetch = delegate),
        get: () => async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = new URL(input instanceof Request ? input.url : String(input), location.href)
          const response = await fetch(input, init)
          if (!response.ok || ![`${root}/snapshot`, `${root}/native-tasks/${id}`].includes(url.pathname))
            return response
          const data: unknown = await response.json()
          if (typeof data !== 'object' || data === null) return Response.json(data)
          if (url.pathname === `${root}/snapshot`) {
            if ('work' in data && Array.isArray(data.work))
              return Response.json({ ...data, work: data.work.map(brief) })
          }
          if ('task' in data) return Response.json({ ...data, task: brief(data.task) })
          return Response.json(data)
        },
      })
    },
    { root: ROOT, id: TASK },
  )
}

test('native refusal · an archived implementation brief follows its own refusal before expansion', async ({ page }) => {
  await historicalBrief(page)
  await page.goto('/room.html?place=work')
  await expect(byTask(page, TASK)).toContainText('Implementation brief')
  await page.evaluate(() => window.fixture?.refuseTask())
  await byTask(page, TASK).click()
  await expect(sheet(page).getByText(REFUSED)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Read the brief' })).toHaveCount(0)
  await expect(byTask(page, TASK)).toHaveCount(0)
  await page.evaluate(() => window.fixture?.refuseTask(false))
  await sheet(page).getByRole('button', { name: 'Try again' }).click()
  const brief = page.getByRole('dialog', { name: 'Implementation brief' })
  await brief.getByRole('button', { name: 'Read the brief' }).click()
  await expect(brief.getByRole('article', { name: 'Drafted brief' })).toBeVisible()
})
