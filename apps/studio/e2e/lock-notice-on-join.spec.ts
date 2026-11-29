import { expect, test, type Page } from '@playwright/test'

// Joining a room shuts the personal padlock (lock.ts), and since lock-notice-on-join.md the toast says so, once: only
// when this join found it open. `padlock=call` makes the room fixture's calls shut it, as SignedIn's do (useLock).
const ROOM = '/room.html?people=2&padlock=call'
const SAID = 'Your personal space locked, so nothing private shows if you share your screen.'

const join = (page: Page) =>
  page.getByRole('navigation', { name: 'Room controls' }).getByRole('button', { name: /^Join the room/ })
const leave = (page: Page) => page.getByRole('button', { name: 'Leave the room' })
const toast = (page: Page) => page.getByRole('status').filter({ has: page.locator('.toast-time') })
const stored = (page: Page) => page.evaluate(() => localStorage.getItem(window.fixture?.padlockKey() ?? ''))

test('lock notice · a join that shuts an open padlock says so', async ({ page }) => {
  await page.goto(ROOM)
  expect(await stored(page), 'open before the join').toBeNull()
  await join(page).click()
  await expect(leave(page)).toBeVisible()
  await expect(toast(page)).toHaveText(SAID)
  expect(await stored(page)).toBe('room')
})

test('lock notice · a padlock already shut by the person: the join says nothing', async ({ page }) => {
  await page.goto(ROOM)
  await page.evaluate(() => localStorage.setItem(window.fixture?.padlockKey() ?? '', 'you'))
  await join(page).click()
  await expect(leave(page)).toBeVisible()
  // Fixed wait kept: negative check: the lock is written on the call's start, and a notice that isn't shown has no marker
  await page.waitForTimeout(1000)
  await expect(toast(page)).not.toContainText(SAID)
  expect(await stored(page), 'the person’s own lock stays theirs').toBe('you')
})
