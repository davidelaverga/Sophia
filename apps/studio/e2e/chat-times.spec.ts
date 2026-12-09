import { expect, test, type Page } from '@playwright/test'

// When each message in the room's chat was said (docs/plans/chat-times.md): a day line between days, the time by each
// author, and links in the typed turns with Sophia. Every message here is synthetic.

const leave = (page: Page) => page.getByRole('button', { name: 'Leave the room' })
const chatToggle = (page: Page) => page.getByRole('button', { name: /^Chat/ }).first()
const discussion = (page: Page) => page.getByRole('list', { name: 'Recent discussion' })

async function enter(page: Page, query: string) {
  await page.goto(`/room.html?call=on&${query}`)
  await expect(leave(page)).toBeVisible()
  await chatToggle(page).click()
}

test.beforeEach(async ({ page }) => {
  await page.route(
    (url) => url.origin !== 'http://127.0.0.1:5199',
    (route) => route.abort(),
  )
})

test('times · the discussion over two days says Yesterday, then Today, and the time by each author', async ({
  page,
}) => {
  await enter(page, 'people=2&discussion=days')
  await expect(discussion(page).locator('.chat-day')).toHaveText(['Yesterday', 'Today'])
  const times = discussion(page).locator('time.contribution-at')
  await expect(times).toHaveCount(4)
  await expect(times.first()).toHaveText(/^\d{2}:\d{2}$/)
  await expect(times.first()).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/)
})

test('times · after a discussion that ended yesterday, the turns with Sophia open on Today', async ({ page }) => {
  await enter(page, 'discussion=yesterday&exchange=open')
  await expect(discussion(page).locator('.chat-day')).toHaveText(['Yesterday'])
  await page.locator('#converse-draft').fill('Where were we?')
  await page.locator('#converse-draft').press('Enter')
  // The turn stands among the discussion now, in time (chat-one-timeline.md): «Today» opens it, after yesterday's.
  await expect(discussion(page).locator('.chat-day')).toHaveText(['Yesterday', 'Today'])
  await expect(discussion(page).locator('.call-line').first().locator('.chat-day')).toHaveText('Today')
})

test('times · the room’s messages and the turns with Sophia stand in one order, the time they were said (chat-one-timeline.md)', async ({
  page,
}) => {
  await enter(page, 'people=2&exchange=open')
  const bar = page.locator('#converse-draft')
  await bar.fill('First, to Sophia')
  await bar.press('Enter')
  await expect(discussion(page).locator('.call-line')).toContainText(['First, to Sophia'])
  await page.getByRole('button', { name: /Change recipient to the room/ }).click()
  await bar.fill('Then, to the room')
  await bar.press('Enter')
  await expect(discussion(page).locator('.contribution').filter({ hasText: 'Then, to the room' })).toBeVisible()
  // Said later, drawn later: the room's message comes after the turn, not above it.
  const order = await discussion(page)
    .locator(':scope > li')
    .evaluateAll((lines) => lines.map((li) => li.textContent))
  const turn = order.findIndex((t) => t.includes('First, to Sophia'))
  const message = order.findIndex((t) => t.includes('Then, to the room'))
  expect(turn).toBeGreaterThanOrEqual(0)
  expect(message).toBeGreaterThan(turn)
})

test('times · a turn with Sophia stays the same line when a room message lands after it (Codex P2 on #585)', async ({
  page,
}) => {
  await enter(page, 'people=2&exchange=open')
  const bar = page.locator('#converse-draft')
  await bar.fill('Kept, to Sophia')
  await bar.press('Enter')
  const line = discussion(page).locator('.call-line').filter({ hasText: 'Kept, to Sophia' })
  await expect(line).toBeVisible()
  // Marked on the element itself: a line drawn anew would come back without it.
  await line.evaluate((li) => li.setAttribute('data-probe', 'kept'))
  await page.getByRole('button', { name: /Change recipient to the room/ }).click()
  await bar.fill('A message after it')
  await bar.press('Enter')
  await expect(discussion(page).locator('.contribution').filter({ hasText: 'A message after it' })).toBeVisible()
  await expect(line).toHaveAttribute('data-probe', 'kept')
})

test('times · a typed turn with Sophia says when, and its link opens in a new tab with no opener', async ({ page }) => {
  await enter(page, 'exchange=open')
  const bar = page.locator('#converse-draft')
  await bar.fill('The notes are at https://example.org/notes')
  await bar.press('Enter')
  const mine = discussion(page).locator('.chat-message.user').last()
  await expect(mine.locator('time')).toHaveText(/^\d{2}:\d{2}$/)
  // When it was sent, by the clock: not its place among the chat's arrivals (Codex P1 on #360).
  const sent = Date.parse((await mine.locator('time').getAttribute('datetime')) ?? '')
  expect(Math.abs(sent - (await page.evaluate(() => Date.now())))).toBeLessThan(5 * 60_000)
  const link = mine.getByRole('link', { name: 'https://example.org/notes' })
  await expect(link).toHaveAttribute('target', '_blank')
  await expect(link).toHaveAttribute('rel', /noopener/)
})
