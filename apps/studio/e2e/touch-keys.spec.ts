// Keys are said where there is a keyboard to press them on (docs/plans/touch-keys.md). A phone drops the key beside a
// command, beside the account menu's row and in a task sheet's foot, and keeps the rows and the plan's words.
import { expect, test, type Page } from '@playwright/test'
import { DRAWN, drawn } from './drawn.ts'

const ROOM = '/room.html?demo=1'
const TASKS = '/work.html?viewer=davide&settle=confirmed'

/** The foot of a task's sheet: its plan, then its keys. */
const foot = async (page: Page) => {
  await page.goto(TASKS)
  await page.locator('[data-task="work-2"]').click()
  const sheet = page.getByRole('dialog', { name: 'Review the report pane' })
  await expect(sheet).toBeVisible()
  return sheet.locator('.task-sheet-plan')
}

/** The palette's rows, open on the room's page. */
const commands = async (page: Page) => {
  await page.goto(ROOM)
  await drawn(page, DRAWN.room)
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: 'Commands' })
  await expect(palette).toBeVisible()
  return palette.getByRole('option')
}

/** The account menu's row that opens the index of keys. */
const indexRow = async (page: Page) => {
  await page.goto(ROOM)
  await drawn(page, DRAWN.room)
  await page.getByRole('button', { name: 'Account' }).click()
  return page.getByRole('menuitem', { name: /Keyboard shortcuts/ })
}

test('touch keys · with a keyboard, the foot, the commands and the menu’s row say their keys', async ({ page }) => {
  const plan = await foot(page)
  await expect(plan.locator('kbd').first()).toBeVisible()

  const rows = await commands(page)
  await expect(rows.locator('kbd').first()).toBeVisible()

  const row = await indexRow(page)
  await expect(row.locator('.menu-key')).toBeVisible()
})

test('@phone · touch keys · no key is said; the plan’s words, the commands and the menu’s row stay', async ({
  page,
}) => {
  const plan = await foot(page)
  await expect.poll(() => plan.innerText()).toMatch(/^Plan r\d+ · accepted$/)
  // The keys are there for a keyboard that comes: not shown, not gone.
  expect(await plan.locator('kbd').count()).toBeGreaterThan(0)
  for (const key of await plan.locator('kbd').all()) await expect(key).toBeHidden()

  const rows = await commands(page)
  await expect(rows.first()).toBeVisible()
  expect(await rows.locator('kbd').count()).toBeGreaterThan(0)
  for (const key of await rows.locator('kbd').all()) await expect(key).toBeHidden()

  const row = await indexRow(page)
  await expect(row).toBeVisible()
  await expect(row.locator('.menu-key')).toBeHidden()
})
