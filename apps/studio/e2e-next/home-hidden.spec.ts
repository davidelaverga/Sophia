// While a screen is shared from a call in this browser, the pilot's Home is hidden with all that is the person's own on it (docs/plans/hide-while-sharing.md), says
// why, and is back by itself. The share is another tab's, told as that tab would tell it.
import { expect, test, type Page } from '@playwright/test'
import { home, ON, signedIn } from './support.ts'
import { MORNING } from './self-support.ts'

test.use(MORNING)

/** Another tab shares its screen from now on, until it is told that it stopped: it holds the lock, and says so on the channel. */
const shares = (page: Page) =>
  page.evaluate(async (lock) => {
    const [channel, tab] = [new BroadcastChannel('sophia.screen.v1'), 'another-tab']
    // A channel only reaches this same origin, and takes no target.
    // oxlint-disable-next-line unicorn/require-post-message-target-origin
    const says = (sharing: boolean) => channel.postMessage({ tab, sharing })
    const stopped = new Promise<void>((stops) => {
      window.addEventListener('stops', () => stops())
    })
    await new Promise<void>((held) => {
      void navigator.locks.request(`${lock}${tab}`, () => {
        held()
        return stopped
      })
    })
    says(true)
    void stopped.then(() => says(false))
  }, 'sophia.screen.v1.')
const stops = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('stops')))
const NOTE = 'Moving to the new flat in January'

test('Home is hidden while a screen is shared, says why, offers nothing that would open it, and is back by itself', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await page.goto(`${ON}/?work=lost&demo=1&people=6&clean=1&scene=1&fx=map,map=many,map=at-11,self=tonight`)
  await expect(home(page).locator('.hb-notes')).toContainText(NOTE, { timeout: 20_000 })
  const other = await context.newPage()
  await other.goto(`${ON}/favicon.svg`)
  await shares(other)
  await expect(home(page).getByRole('heading', { name: 'Hidden while you share your screen' })).toBeVisible()
  await expect(page.getByText(NOTE)).toHaveCount(0)
  await expect(home(page).getByRole('button', { name: 'Open Personal to unlock it' })).toHaveCount(0)
  await expect(page.getByText('Personal is locked')).toHaveCount(0)
  // Nor is she there to be talked with: what one says to her is one's own too.
  await page.keyboard.type('hello')
  await expect(page.getByRole('region', { name: 'Talking with Sophia' })).toHaveCount(0)
  await stops(other)
  await expect(home(page).locator('.hb-notes')).toContainText(NOTE, { timeout: 15_000 })
})
