// The pilot's Home where something of it goes wrong: its board can't be fetched, or nobody hears whether a task was saved; and
// a sheet of the places over it, which leaves it where it was. Simulated.
import { expect, test, type Page } from '@playwright/test'
import { home, listed, ON, signedIn } from './support.ts'
import { MORNING } from './self-support.ts'

test.use(MORNING)

const HOME = `${ON}/?work=lost&clean=1&scene=1&fx=map,map=many,map=at-11`
const TASK = 'Send Ana the two contracts'
const EVERYONE = 'Done. Everyone in the project sees it.'

const board = (page: Page) => home(page).locator('.hb-piece').first()

test.describe('with Home’s board out of reach', () => {
  test('Home is there as cards, whole, and the board is back as the page is loaded again', async ({ context }) => {
    let out = true
    await context.route('**/features/home/HomeBoard.tsx*', (route) => (out ? route.abort() : route.continue()))
    const page = await signedIn(context, ON)
    await page.goto(`${HOME},knows`)
    await expect(home(page).locator('[data-field] .vs-stays').first()).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('textbox', { name: 'Message Sophia' })).toBeVisible()
    await expect(home(page).getByText('Noor invited you to “Brand refresh”')).toBeVisible()
    await expect(board(page)).toHaveCount(0)
    out = false
    await page.reload()
    await expect(board(page)).toBeVisible()
  })
})

const row = (page: Page) => home(page).getByRole('listitem').filter({ hasText: TASK })
const ring = (page: Page) => row(page).getByRole('button', { name: `Mark “${TASK}” as done` })
const marks = async (page: Page) =>
  (await listed(page)).requests.filter(({ method, url }) => method === 'POST' && url.endsWith('/done'))
/** Marked, and told once it can't be taken back any more. */
async function marked(page: Page, how: string) {
  await page.goto(`${HOME},knows,${how}`)
  await ring(page).click({ timeout: 20_000 })
  await expect(row(page).getByRole('button', { name: 'Undo' })).toBeVisible()
  await expect.poll(async () => (await marks(page)).length, { timeout: 12_000 }).toBe(1)
}

test.describe('a task marked as done, when it goes wrong', () => {
  test('its answer is lost: what the service has is read, and it is said as it is', async ({ context }) => {
    const page = await signedIn(context, ON)
    await marked(page, 'done=lost')
    await expect(row(page)).toContainText(EVERYONE)
    await expect(ring(page)).toHaveAttribute('aria-pressed', 'true')
    expect(await marks(page)).toHaveLength(1)
  })

  test('nor can it be read: it says so, and trying again is the same asking, never another', async ({ context }) => {
    const page = await signedIn(context, ON)
    await marked(page, 'done=blind')
    await expect(row(page)).toContainText('We couldn’t confirm it was saved.')
    await expect(ring(page)).toHaveAttribute('aria-pressed', 'false')
    await row(page).getByRole('button', { name: 'Try again' }).click()
    await expect(row(page)).toContainText(EVERYONE)
    await expect(ring(page)).toBeFocused()
    const [first, again, ...more] = await marks(page)
    expect(more).toEqual([])
    expect(again).toEqual(first)
    expect(first.key).toBeTruthy()
  })

  test('it is refused: it says it wasn’t saved, and trying again is a new asking', async ({ context }) => {
    const page = await signedIn(context, ON)
    await marked(page, 'done=refuse')
    await expect(row(page)).toContainText('It wasn’t saved.')
    await row(page).getByRole('button', { name: 'Try again' }).click()
    await expect(row(page).getByRole('button', { name: 'Undo' })).toBeVisible()
    await expect(row(page)).toContainText(EVERYONE, { timeout: 12_000 })
    const [first, again] = await marks(page)
    expect(again.key).toBeTruthy()
    expect(again.key).not.toBe(first.key)
  })
})

test.describe('a sheet asked for from the pilot’s Home', () => {
  for (const [item, title] of [
    ['Your personal data', 'Your data'],
    ['How privacy works', 'How privacy works'],
  ] as const) {
    test(`${item}: Home stays under it, and is there as it closes`, async ({ context }) => {
      const page = await signedIn(context, ON)
      await page.goto(HOME)
      await expect(board(page)).toBeVisible({ timeout: 20_000 })
      const same = await board(page).elementHandle()
      const account = page.getByRole('button', { name: 'Account', exact: true })
      await account.click()
      await page.getByRole('menuitem', { name: item }).click()
      await expect(page.getByRole('dialog', { name: title })).toBeVisible()
      await expect(page.locator('.c-home')).toHaveCount(0)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)
      await expect(account).toBeFocused()
      expect(await same.evaluate((piece) => piece.isConnected)).toBe(true)
    })
  }
})
