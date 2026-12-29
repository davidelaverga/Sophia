// What is pressed says how it goes, and why it didn't, and what to do (docs/plans/always-known.md). Simulated: every account and word is made up.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { ON, PROJECT, signedIn } from './support.ts'

const FX = '?work=lost&demo=1&clean=1&scene=1&fx=map,map=many,map=here,self,self=table,map=at-11'
const TASK = `${ON}/p/${PROJECT}/work${FX}`
const foot = (page: Page) => page.locator('.goes-said')
const choice = (page: Page) => page.getByRole('button', { name: 'Send it by itself' }).first()

/** How the page's server is from now on, to whatever changes something: as it was, gone, slow, or not to be reached. */
type Server = 'well' | 'gone' | 'slow' | 'offline'
async function server(page: Page, is: Server): Promise<void> {
  await page.evaluate((now) => {
    const w = window as unknown as { serverIs?: string; asked?: string[] } // oxlint-disable-line typescript/no-unsafe-type-assertion
    if (w.serverIs === undefined) {
      const real = window.fetch
      w.asked = []
      window.fetch = (input, init) => {
        const writes = init?.method !== undefined && init.method !== 'GET'
        if (w.serverIs === 'offline') return Promise.reject(new TypeError('Failed to fetch'))
        if (!writes || w.serverIs === 'well') return real(input, init)
        w.asked?.push(init.method ?? '')
        if (w.serverIs === 'gone') return Promise.resolve(new Response(null, { status: 503 }))
        return new Promise((goes) => setTimeout(goes, 5200)).then(() => real(input, init))
      }
      Object.defineProperty(navigator, 'onLine', { get: () => w.serverIs !== 'offline', configurable: true })
    }
    w.serverIs = now
    window.dispatchEvent(new Event(now === 'offline' ? 'offline' : 'online'))
  }, is)
}
async function onTask(context: BrowserContext): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.goto(TASK)
  await page.getByRole('button', { name: /^Task: Hand the checklist/ }).click()
  await expect(choice(page)).toBeVisible()
  return page
}

test('with no connection it waits, says so, and goes by itself as soon as there is one', async ({ context }) => {
  const page = await onTask(context)
  await server(page, 'offline')
  await expect(foot(page)).toHaveText(
    'You’re offline. You can go on reading; what you press goes as soon as you’re back.',
  )
  await choice(page).click()
  await expect(choice(page)).toHaveAttribute('data-goes', 'waits')
  await expect(foot(page)).toHaveText('You’re offline. What you pressed goes as soon as you’re back.')
  await server(page, 'well')
  await expect(foot(page)).toHaveText('You’re back online.')
  await expect(page.getByText('Your answer is saved.').first()).toBeVisible()
  // It was said, and goes back in.
  await expect(foot(page)).toBeEmpty({ timeout: 8000 })
})

test('what isn’t answered says why, and that it can be pressed again', async ({ context }) => {
  const page = await onTask(context)
  await server(page, 'gone')
  await choice(page).click()
  await expect(page.getByText('We couldn’t confirm your answer was saved. Press it again: it’s safe.')).toBeVisible()
  await server(page, 'well')
  await choice(page).click()
  await expect(page.getByText('Your answer is saved.').first()).toBeVisible()
})

test('what takes long says that it goes on, and then that it went through', async ({ context }) => {
  const page = await onTask(context)
  await server(page, 'slow')
  await choice(page).click()
  await expect(choice(page)).toHaveAttribute('data-goes', 'works')
  await expect(foot(page)).toContainText('This is taking longer than usual.', { timeout: 6000 })
  await expect(foot(page)).toHaveText('It went through.', { timeout: 6000 })
})
