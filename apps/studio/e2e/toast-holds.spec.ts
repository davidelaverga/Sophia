// The toast's eight seconds wait while it is pointed at (docs/plans/toast-holds.md). The page's clock is Playwright's,
// so its time is counted, not slept: `fastForward` jumps it, as a room page run frame by frame through 30 s outlasts
// the test's own time in CI. The notice is the one this page raises: the person steps down to Viewer, as an admin
// once another member is one (member-roles.md). A join says nothing since hide-while-sharing.md. Its toast is taken
// off the page as it goes, so «gone» is no toast at all.
import { expect, test, type Page } from '@playwright/test'
import { DRAWN, drawn } from './drawn.ts'

const SAID = / is now a viewer\.$/u

const toast = (page: Page) => page.getByRole('status').filter({ has: page.locator('.toast-time') })

const said = async (page: Page) => {
  await page.clock.install()
  await page.goto('/room.html?demo=1')
  await drawn(page, DRAWN.room)
  await page.getByRole('button', { name: 'Invite' }).first().click()
  const tab = page.getByRole('tab', { name: 'Members' })
  if ((await tab.getAttribute('aria-selected')) !== 'true') await tab.click()
  const list = page.getByRole('list', { name: 'In this project' })
  const marco = list.getByRole('combobox', { name: 'Role of Marco' })
  await marco.selectOption('admin')
  await expect(marco).toHaveValue('admin')
  await list.getByRole('combobox', { name: 'Your role' }).selectOption('viewer')
  await expect(toast(page)).toHaveText(SAID)
}

test('toast holds · left alone, it goes when its eight seconds are over', async ({ page }) => {
  await said(page)
  await expect(toast(page)).not.toHaveAttribute('data-held')
  await page.clock.fastForward(8000)
  await expect(toast(page)).toHaveCount(0)
})

test('toast holds · pointed at, its time and its line wait; left, it runs out what it had', async ({ page }) => {
  await said(page)
  await toast(page).hover()
  await expect(toast(page)).toHaveAttribute('data-held', '')
  await page.clock.fastForward(30_000)
  await expect(toast(page)).toHaveAttribute('data-held', '')
  await expect(toast(page)).toHaveText(SAID)
  const line = toast(page).locator('.toast-time')
  expect(await line.evaluate((t) => getComputedStyle(t).animationPlayState)).toBe('paused')

  await page.mouse.move(0, 0)
  await expect(toast(page)).not.toHaveAttribute('data-held')
  expect(await line.evaluate((t) => getComputedStyle(t).animationPlayState)).toBe('running')
  await page.clock.fastForward(8000)
  await expect(toast(page)).toHaveCount(0)
})
