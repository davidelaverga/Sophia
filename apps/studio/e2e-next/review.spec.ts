// What the independent review of VP-06 found, as browser checks on the same fixture page as home.spec.ts: the spec builder
// is total, Home waits for both reads, the account menu stays reachable, a call is not ended by "Back to today's Home",
// Home reads again, opening a reply marks it seen, and the private words never reach a project. Simulated: fictional
// people, the fixture project, a synthetic sign-in.
import { expect, test, type Page } from '@playwright/test'
import { home, listed, MARA, ON, openHome, PROJECT, sealed, signedIn } from './support.ts'

let left: string[] = []
test.beforeEach(async ({ context }) => {
  left = await sealed(context)
})
test.afterEach(() => {
  expect(left).toEqual([])
})

const cards = (page: Page) => home(page).locator('.vs-card')
const slots = (page: Page) =>
  home(page)
    .locator('.vs-slot')
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-slot') ?? ''))
const account = (page: Page) => home(page).getByRole('button', { name: 'Account' })

async function open(context: Parameters<typeof signedIn>[0], fx = '', extra = '') {
  const page = await signedIn(context, ON)
  await openHome(page, ON, fx, extra)
  await expect(home(page)).toBeVisible()
  return page
}

const tokenKept = (page: Page) => page.evaluate(() => Object.keys(localStorage).some((k) => /^sb-.*-token$/.test(k)))

test.describe('the spec builder is total (A)', () => {
  test('a mention titled with a web address is still a card, and the others stand', async ({ context }) => {
    const page = await open(context, 'url')
    await expect(cards(page)).toHaveCount(5)
    const card = cards(page).filter({ hasText: 'a link to figma.com' })
    await expect(card).toHaveCount(1)
    await expect(card).not.toContainText('https://')
    for (const title of ['Ship the retry', 'Claude Code asks', 'Marco Pereira', 'launch date'])
      await expect(cards(page).filter({ hasText: title })).toHaveCount(1)
    // Nothing fell back to the plain list, so nothing says so.
    await expect(home(page).locator('[data-problems]')).toHaveCount(0)
    await expect(home(page).locator('[data-surface="cards"]')).toHaveCount(1)
  })
})

test.describe('Home waits for both reads (B)', () => {
  test('needs read first, projects later: no card is dropped as "not known", the cards come once both have answered', async ({
    context,
  }) => {
    const page = await open(context, 'projects-late')
    await expect(home(page).getByText('Reading what needs you')).toBeVisible()
    await expect(cards(page)).toHaveCount(0)
    await expect(home(page).getByText(/not shown because/)).toHaveCount(0)
    await expect(cards(page)).toHaveCount(5, { timeout: 8000 })
    await expect(home(page).getByText(/not shown because/)).toHaveCount(0)
    await expect(cards(page).filter({ hasText: 'Ship the retry' }).locator('.vs-scope')).toContainText(
      'Fixture project',
    )
  })

  test('a failed projects read is a failed read with Try again, and the composer says so instead of hanging', async ({
    context,
  }) => {
    const page = await open(context, 'projects-fail')
    await expect(home(page).locator('[data-notice="failed"]')).toBeVisible({ timeout: 10_000 })
    await expect(home(page).getByText(/not shown because/)).toHaveCount(0)
    await expect(home(page).getByRole('button', { name: 'Try again' }).first()).toBeVisible()
    const held = home(page).locator('[data-composer="held-failed"]')
    await expect(held).toContainText('Couldn’t get ready to send')
    await expect(held.getByRole('button', { name: 'Try again' })).toBeVisible()
    await expect(home(page).getByText('Getting ready to send…')).toHaveCount(0)
  })
})

test.describe('the account menu on the pilot Home (C)', () => {
  test('Your data from a project opens its sheet at once, not later', async ({ context }) => {
    const page = await signedIn(context, ON)
    await page.goto(`${ON}/p/${PROJECT}/studio?work=lost&fx=`)
    await page.getByRole('button', { name: 'Account' }).click()
    await page.getByRole('menuitem', { name: 'Your personal data' }).click()
    await expect(page.getByRole('dialog', { name: /Your data/i })).toBeVisible({ timeout: 3000 })
    await expect(page.locator('[data-next]')).toHaveCount(0)
    // Closed, Places stays (today's Home); the pilot is back with the next load.
    await page.keyboard.press('Escape')
    await expect(page.locator('[data-next]')).toHaveCount(0)
  })

  test('the pilot Home carries the account menu: Your data and privacy open at home', async ({ context }) => {
    const page = await open(context)
    await account(page).click()
    await page.getByRole('menuitem', { name: 'Your personal data' }).click()
    await expect(page.getByRole('dialog', { name: /Your data/i })).toBeVisible({ timeout: 3000 })
  })

  test('sign out from the pilot Home signs this device out', async ({ context }) => {
    const page = await open(context)
    expect(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('sb-')))).toBe(true)
    await account(page).click()
    await page.getByRole('menuitem', { name: 'Sign out', exact: true }).click()
    await expect(home(page)).toHaveCount(0)
    await expect.poll(() => tokenKept(page)).toBe(false)
  })

  test('Lock now shows the locked notice, and no needs request is made while it is locked', async ({ context }) => {
    const page = await open(context)
    await page.clock.install()
    await home(page).getByRole('button', { name: 'Lock now' }).click()
    await expect(home(page).locator('[data-notice="locked"]')).toBeVisible()
    await expect(cards(page)).toHaveCount(0)
    const before = (await listed(page)).requests.filter((r) => r.url.includes('/me/needs')).length
    expect(before).toBeGreaterThan(0)
    await page.clock.fastForward(70_000)
    const after = (await listed(page)).requests.filter((r) => r.url.includes('/me/needs')).length
    expect(after).toBe(before)
    // The account menu is still there on the locked Home.
    await expect(account(page)).toBeVisible()
    await expect(home(page).getByRole('button', { name: 'Open Personal to unlock it' })).toBeVisible()
  })

  test('a Home that loads already locked asks for no needs at all', async ({ context }) => {
    const page = await signedIn(context, ON)
    await page.evaluate((id) => localStorage.setItem(`sophia.personal.lock.v1.${id}`, 'you'), MARA.id)
    await openHome(page)
    await expect(home(page).locator('[data-notice="locked"]')).toBeVisible()
    await page.waitForTimeout(500)
    expect((await listed(page)).requests.filter((r) => r.url.includes('/me/needs'))).toEqual([])
  })
})

test.describe('a shared screen on the pilot Home', () => {
  test('a screen shared from a call hides Home, offers no unlock, and gives it back when the share stops', async ({
    context,
  }) => {
    const page = await open(context)
    await expect(cards(page).first()).toBeVisible()
    // What another tab of this browser says on the channel when its call's screen share goes on or off.
    const share = (sharing: boolean) =>
      page.evaluate((on) => {
        // oxlint-disable-next-line unicorn/require-post-message-target-origin -- a BroadcastChannel has no origin
        new BroadcastChannel('sophia.screen.v1').postMessage({ tab: 'other', sharing: on })
      }, sharing)
    await share(true)
    const hidden = home(page).locator('[data-notice="hidden"]')
    await expect(hidden).toContainText('Hidden while you share your screen')
    await expect(hidden.getByRole('button')).toHaveCount(0)
    await expect(cards(page)).toHaveCount(0)
    await share(false)
    await expect(hidden).toHaveCount(0)
    await expect(cards(page).first()).toBeVisible()
  })
})

test.describe('a live call (D)', () => {
  test('"Back to today’s Home" is plain words while a call is live, and the way back to the room stays', async ({
    context,
  }) => {
    const page = await signedIn(context, ON)
    await page.goto(`${ON}/p/${PROJECT}/studio?work=lost&fx=`)
    await page.getByRole('button', { name: 'Join the room' }).first().click()
    await expect(page.getByRole('button', { name: 'Microphone' })).toBeVisible({ timeout: 10_000 })
    // Home, inside the app (a page load would end the call): the pilot's, with the call still going.
    await page.getByRole('button', { name: 'Home', exact: true }).click()
    await expect(home(page)).toBeVisible()
    await expect(home(page).getByText('In a call · Fixture project')).toBeVisible()
    await expect(home(page).getByText('Leave the call to go back to today’s Home')).toBeVisible()
    await expect(home(page).getByRole('button', { name: 'Back to today’s Home' })).toHaveCount(0)
    // Nothing reloaded: the call is where it was, and the way back to the room is one press.
    await home(page).getByRole('button', { name: 'Back to the room' }).click()
    await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}`))
    await expect(page.getByRole('button', { name: 'Microphone' })).toBeVisible()
  })
})

test.describe('Home reads again (G)', () => {
  test('an arrival shows after the next read, marked new, and the cards that were there keep their places', async ({
    context,
  }) => {
    const page = await signedIn(context, ON)
    await page.clock.install()
    await openHome(page, ON, 'arrive')
    await expect(cards(page)).toHaveCount(5)
    const order = await slots(page)
    const reads = (await listed(page)).reads.length
    await page.clock.fastForward(21_000)
    await expect.poll(async () => (await listed(page)).reads.length).toBeGreaterThan(reads)
    await expect(home(page).getByText('A late arrival for the review').first()).toBeVisible()
    await expect(home(page).locator('.vh-live')).toContainText('1 new thing arrived.')
    const after = await slots(page)
    expect(after.slice(0, 4)).toEqual(order.slice(0, 4))
    expect(after[4]).toContain('mention:late')
    // No flash of loading: the cards never went away while it read.
    await expect(home(page).getByText('Reading what needs you')).toHaveCount(0)
  })

  test('an item that passes its deadline while Home is open moves out of the main focus', async ({ context }) => {
    const page = await signedIn(context, ON)
    await page.clock.install()
    await openHome(page, ON, 'ticking')
    await expect(cards(page).filter({ hasText: 'Ship the retry' })).toHaveCount(1)
    await page.clock.fastForward(150_000)
    await expect(cards(page).filter({ hasText: 'Ship the retry' })).toHaveCount(0)
    await expect(home(page).locator('[data-expired]')).toHaveCount(1)
  })
})

test.describe('opening a reply is its seen mark (H)', () => {
  test('Read on the reply goes to Personal and marks it seen', async ({ context }) => {
    const page = await open(context)
    // The reply card shows only Mark seen; Read is in its larger view.
    await cards(page).filter({ hasText: 'launch date' }).getByRole('button', { name: 'Open' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Read', exact: true }).click()
    await expect(page).toHaveURL(/\/personal/)
    await expect.poll(async () => (await listed(page)).seen).toEqual(['reply:t9'])
  })
})

test.describe('the first load with `?next=off` (M)', () => {
  test('shows today’s Home at once, asks for no pilot module, and keeps the person’s choice', async ({ context }) => {
    await context.addInitScript(() => localStorage.setItem('sophia.next', 'on'))
    const page = await signedIn(context, ON)
    const asked: string[] = []
    page.on('request', (r) => asked.push(r.url()))
    await openHome(page, ON, '', '&next=off')
    await expect(page.locator('[data-place-view="home"]')).toBeVisible()
    await expect(page.locator('[data-next]')).toHaveCount(0)
    expect(asked.filter((u) => /\/src\/next\//.test(u))).toEqual([])
    expect(await page.evaluate(() => localStorage.getItem('sophia.next'))).toBe('on')
  })
})

test.describe('I-5: what is private stays out of every project (M)', () => {
  const PRIVATE = 'PRIVATE-MARKER-7f3a'
  const PROJECT_WORD = 'PROJECT-MARKER-91c2'

  test('the private marker is on its own card only; no project request or card carries it, and the composer’s send names no project', async ({
    context,
  }) => {
    const page = await signedIn(context, ON)
    await openHome(page, ON, 'markers')
    await expect(cards(page)).toHaveCount(5)
    const reply = cards(page).filter({ hasText: PRIVATE })
    await expect(reply).toHaveCount(1)
    await expect(reply.locator('.vs-scope')).toContainText('private to you')
    const projectCard = cards(page).filter({ hasText: PROJECT_WORD })
    await expect(projectCard).toHaveCount(1)
    await expect(projectCard.locator('.vs-scope')).toContainText('Fixture project')
    // No project card holds the private words, and the private card names no project.
    for (const text of await cards(page).filter({ hasNotText: 'private to you' }).allInnerTexts())
      expect(text).not.toContain(PRIVATE)
    await expect(reply).not.toContainText('Fixture project')
    // The private send: the words and nothing else; no project id or title in its address or body.
    const words = 'a private note'
    await page.getByRole('textbox', { name: 'Message Sophia' }).fill(words)
    await page.getByRole('textbox', { name: 'Message Sophia' }).press('Enter')
    await expect(home(page).getByText(/^Sent\./)).toBeVisible()
    const send = (await listed(page)).sent
    expect(send.map((s) => s.body)).toEqual([JSON.stringify({ text: words })])
    expect(send[0]?.path).not.toContain(PROJECT)
    // Go into the project through its card: what is asked of project routes never carries the private marker.
    await projectCard.getByRole('button', { name: 'Decide', exact: true }).click()
    await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}`))
    await page.waitForTimeout(500)
    const seen = (await listed(page)).requests
    const toProject = seen.filter((r) => r.url.includes(PROJECT))
    expect(toProject.length).toBeGreaterThan(0)
    for (const r of toProject) expect(`${r.url} ${r.body}`).not.toContain(PRIVATE)
    const privateSend = seen.filter((r) => r.url.includes('/api/v1/personal/turns'))
    for (const r of privateSend) expect(`${r.url} ${r.body}`).not.toMatch(new RegExp(`${PROJECT}|Fixture project`))
  })
})
