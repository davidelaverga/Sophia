// Sophia on the pilot's Build stage and working live with her (VP-08, the cooperation candidate), in the signed-in app
// on its fixture page. SIMULATED throughout: the session is a recording (fixtures/next-studio-data.ts) stepped by the
// page's clock, no voice model runs, no microphone is asked for and no call is joined.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { OFF, ON, PROJECT, signedIn } from './support.ts'

const SESSION = '00000000-0000-4000-8000-0000000008a0'
const loopAt = (app: string, fx = '') => `${app}/p/${PROJECT}/studio?lens=build&loop=${SESSION}&work=lost&fx=${fx}`
const loop = (page: Page) => page.getByRole('region', { name: 'Build: versions and comments' })
const sophia = (page: Page) => loop(page).getByRole('region', { name: 'Sophia', exact: true })
const viewing = (page: Page) => loop(page).locator('[data-viewing]')
const pill = (page: Page) => sophia(page).getByRole('button', { name: 'Work live with Sophia' })
const live = (page: Page) => sophia(page).locator('[data-coop-live]')
const proposal = (page: Page) => loop(page).locator('[data-proposal]')
const pins = (page: Page) => loop(page).locator('.vt-pin')
const strip = (page: Page) => loop(page).locator('[data-edit]')

/** The page with its clock in the test's hands, and every microphone request it makes counted. */
async function open(context: BrowserContext, fx = '', first = 'You are viewing B2 · approved: none'): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.addInitScript(() => {
    const asked: string[] = []
    Reflect.set(window, 'micAsked', asked)
    const media = navigator.mediaDevices
    const real = media.getUserMedia.bind(media)
    media.getUserMedia = (constraints) => {
      asked.push(JSON.stringify(constraints ?? {}))
      return real(constraints)
    }
  })
  await page.clock.install()
  await page.goto(loopAt(ON, fx))
  await expect(viewing(page)).toHaveText(first)
  await expect(pill(page)).toBeVisible()
  return page
}

async function start(page: Page): Promise<void> {
  await pill(page).click()
  await sophia(page).getByRole('button', { name: 'Start' }).click()
  await expect(live(page)).toBeVisible()
}

/** Every request the app made through `fetch`, as the app fixture lists them. */
async function requests(page: Page): Promise<{ method: string; url: string }[]> {
  const raw: string = await page.evaluate(() =>
    JSON.stringify(Reflect.get(Object(Reflect.get(window, 'nextFixture')), 'requests') ?? []),
  )
  const list: unknown = JSON.parse(raw)
  return Array.isArray(list)
    ? list.map((r: unknown) => ({
        method: String(Reflect.get(Object(r), 'method')),
        url: String(Reflect.get(Object(r), 'url')),
      }))
    : []
}
/** What the page asked the service to write, the passes that show a version aside: showing one mints its pass. */
const writes = async (page: Page) =>
  (await requests(page)).filter((r) => r.method !== 'GET' && !r.url.includes('preview-permits')).length
const micAsked = (page: Page) => page.evaluate(() => JSON.stringify(Reflect.get(window, 'micAsked') ?? []))

test('Sophia is on the Build stage at rest, saying what she is doing for the version on screen', async ({
  context,
}) => {
  const page = await open(context)
  await expect(sophia(page).locator('[data-sophia-line]')).toHaveText('Sophia is here · B2 on screen')
  await expect(sophia(page).locator('.light')).toHaveAttribute('data-mode', 'rest')
  await loop(page).getByRole('group', { name: 'Versions' }).getByRole('button', { name: 'B1' }).click()
  await expect(sophia(page).locator('[data-sophia-line]')).toHaveText('Sophia is here · B1 on screen')
})

test('the press shows cost, payer, budget, the pause on quiet and the cap before anything starts; «Not now» starts nothing', async ({
  context,
}) => {
  const page = await open(context)
  await pill(page).click()
  const terms = sophia(page).locator('[data-coop-terms]')
  await expect(terms).toContainText('Simulated')
  await expect(terms).toContainText('$0.09 a minute while live')
  await expect(terms).toContainText('The project’s owner, from the project’s live minutes')
  await expect(terms).toContainText('Up to 20 minutes, then it ends')
  await expect(terms).toContainText('Pauses after 45 s of quiet')
  await expect(terms).toContainText('180 minutes left under the project’s cap')
  await expect(live(page)).toHaveCount(0)
  await page.clock.fastForward(30_000)
  await expect(live(page)).toHaveCount(0)
  await terms.getByRole('button', { name: 'Not now' }).click()
  await expect(terms).toHaveCount(0)
  await expect(pill(page)).toBeVisible()
  await page.clock.fastForward(30_000)
  await expect(live(page)).toHaveCount(0)
  await expect(proposal(page)).toHaveCount(0)
})

test('a session says it is simulated, shows what she says, the clock and the cost; no microphone is asked for and no call is joined', async ({
  context,
}) => {
  const page = await open(context)
  const before = await writes(page)
  await start(page)
  await expect(live(page)).toContainText('Simulated')
  await expect(live(page).locator('[data-mic]')).toContainText('microphone is not asked for')
  await page.clock.fastForward(1_500)
  await expect(live(page).locator('[data-caption]')).toHaveText(
    'I can see B2 and your comments. Tell me what you would change.',
  )
  await expect(live(page).locator('[data-clock]')).toContainText('of 20:00 · $0.01 so far')
  await expect(sophia(page).locator('[data-sophia-line]')).toHaveText('Sophia is with you · B2 on screen')
  expect(await micAsked(page)).toBe('[]')
  // Entering the session wrote nothing anywhere, and the room's dock still offers its own call: none was joined.
  expect(await writes(page)).toBe(before)
  await expect(page.getByRole('button', { name: 'Join the room' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Microphone' })).toHaveCount(0)
})

test('a pin she proposes is not a pin until confirmed, and a dismissal leaves none', async ({ context }) => {
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(6_500)
  await expect(proposal(page)).toContainText('Make the note required')
  await expect(proposal(page)).toContainText('It is not pinned until you confirm')
  await expect(pins(page)).toHaveCount(0)
  await expect(loop(page).locator('.vt-mark')).toHaveCount(0)
  await page.reload()
  await expect(viewing(page)).toBeVisible()
  await expect(pins(page)).toHaveCount(0)

  await start(page)
  await page.clock.fastForward(6_500)
  await proposal(page).getByRole('button', { name: 'Dismiss' }).click()
  await expect(proposal(page)).toHaveCount(0)
  await expect(pins(page)).toHaveCount(0)
})

test('confirmed, her proposal is the person’s pin on that render; on another version it cannot be confirmed', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(6_500)
  await loop(page).getByRole('group', { name: 'Versions' }).getByRole('button', { name: 'B1' }).click()
  await expect(proposal(page)).toContainText('Go back to B2 to pin it')
  await expect(proposal(page).getByRole('button', { name: 'Pin it' })).toHaveAttribute('aria-disabled', 'true')
  await proposal(page).getByRole('button', { name: 'Pin it' }).click({ force: true })
  await expect(pins(page)).toHaveCount(0)
  await loop(page).getByRole('group', { name: 'Versions' }).getByRole('button', { name: 'B2' }).click()
  await proposal(page).getByRole('button', { name: 'Pin it' }).click()
  await expect(pins(page)).toHaveCount(1)
  await expect(pins(page).first()).toContainText('Make the note required')
  await expect(pins(page).first()).toContainText('Pinned to Note field')
  await expect(proposal(page)).toHaveCount(0)
})

test('a version she makes in the background is offered, never shown by arriving; the approved one stays', async ({
  context,
}) => {
  const page = await open(context, 'approved-b1', 'You are viewing B1 · approved: B1')
  await start(page)
  await page.clock.fastForward(12_500)
  await expect(strip(page)).toHaveAttribute('data-edit', 'editing')
  await expect(strip(page)).toContainText('Sophia is editing · B3 on the way. B1 stays on screen.')
  await expect(sophia(page).locator('[data-sophia-line]')).toHaveText('Sophia is making B3')
  await expect(sophia(page).locator('.light')).toHaveAttribute('data-mode', 'work')
  await page.clock.fastForward(12_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'ready')
  await expect(strip(page)).toContainText('Simulated')
  await expect(strip(page)).toContainText('B3 is ready. B1 is still the one on screen.')
  await expect(viewing(page)).toHaveText('You are viewing B1 · approved: B1')
  await expect(loop(page).locator('figure[data-version]')).toHaveCount(1)
  await strip(page).getByRole('button', { name: 'Compare' }).click()
  await expect(loop(page).locator('figure[data-version="B3"]')).toContainText('Compared')
  await expect(viewing(page)).toHaveText('You are viewing B1 · approved: B1')
  await expect(strip(page)).toHaveCount(0)
})

test('where a version cannot be made, the strip says so in words and nothing changes', async ({ context }) => {
  const page = await open(context, 'regen-off')
  await start(page)
  await page.clock.fastForward(25_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'unavailable')
  await expect(strip(page)).toContainText('Sophia could not make a version here')
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  await expect(loop(page).getByRole('group', { name: 'Versions' }).getByRole('button')).toHaveCount(2)
})

test('after 45 s of quiet it pauses itself, the clock stops, and Resume goes on from there', async ({ context }) => {
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(60_000)
  await expect(live(page)).toContainText('Live with Sophia')
  await page.clock.fastForward(20_000)
  await expect(live(page)).toContainText('Paused after 45 s of quiet')
  await expect(live(page).locator('[data-clock]')).toContainText('1:09 of 20:00 · $0.11 so far')
  await page.clock.fastForward(300_000)
  await expect(live(page).locator('[data-clock]')).toContainText('1:09 of 20:00 · $0.11 so far')
  await live(page).getByRole('button', { name: 'Resume' }).click()
  await page.clock.fastForward(6_000)
  await expect(live(page)).toContainText('Live with Sophia')
  await expect(live(page).locator('[data-caption]')).toHaveText('Still here. Anything else on this version?')
})

test('the budget ends the session in words, and End keeps the pins and the versions', async ({ context }) => {
  const page = await open(context, 'coop-short')
  await pill(page).click()
  await expect(sophia(page).locator('[data-coop-terms]')).toContainText('Up to 30 seconds, then it ends')
  await sophia(page).getByRole('button', { name: 'Start' }).click()
  await page.clock.fastForward(6_500)
  await proposal(page).getByRole('button', { name: 'Pin it' }).click()
  await expect(pins(page)).toHaveCount(1)
  await page.clock.fastForward(40_000)
  await expect(sophia(page).locator('[data-coop-ended]')).toHaveText(
    'The session reached its 30 seconds and ended. Your pins and versions are kept.',
  )
  await expect(live(page)).toHaveCount(0)
  await expect(pins(page)).toHaveCount(1)
  await expect(loop(page).getByRole('group', { name: 'Versions' }).getByRole('button', { name: 'B3' })).toBeVisible()

  await start(page)
  await page.clock.fastForward(2_000)
  await live(page).getByRole('button', { name: 'End' }).click()
  await expect(sophia(page).locator('[data-coop-ended]')).toContainText('The session ended at 0:0')
  await expect(pins(page)).toHaveCount(1)
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
})

test('where no session is served, or it cannot be read, there is no way in and the page says which', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await page.goto(loopAt(ON, 'coop-off'))
  await expect(sophia(page).locator('[data-coop-none]')).toHaveText('Working live with Sophia is not served here yet.')
  await expect(pill(page)).toHaveCount(0)
  await expect(sophia(page).locator('[data-sophia-line]')).toHaveText('Sophia is here · B2 on screen')
  await page.goto(loopAt(ON, 'coop-fail'))
  await expect(sophia(page).locator('[data-coop-none]')).toContainText('could not be read. Nothing was started.')
  await expect(pill(page)).toHaveCount(0)
})

test('«Tell Sophia» sends nothing: the words open in the room’s chat as a draft that waits for a recipient', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await page.goto(loopAt(ON))
  await expect(viewing(page)).toBeVisible()
  const tell = loop(page).getByRole('region', { name: 'Tell Sophia' })
  await expect(tell).toContainText('nothing is sent until you choose who receives them')
  await expect(tell).toContainText('do not travel with them yet')
  expect(await writes(page)).toBe(0)
  await tell.getByRole('textbox', { name: 'Tell Sophia' }).fill('Could the summary sit under the form on a phone?')
  await tell.getByRole('button', { name: 'Open in the room’s chat' }).click()
  await expect(page).toHaveURL(/panel=chat/)
  await expect(page.locator('#converse-draft')).toHaveValue('Could the summary sit under the form on a phone?')
  await expect(page.getByText('Choose who receives this recovered draft.')).toBeVisible()
  // The loop is still there beside the chat, and the move wrote nothing to the service.
  await expect(viewing(page)).toBeVisible()
  expect(await writes(page)).toBe(0)
  // A second draft is not written over the first: the words stay on Build, and it says why.
  await tell.getByRole('textbox', { name: 'Tell Sophia' }).fill('And one more thing')
  await tell.getByRole('button', { name: 'Open in the room’s chat' }).click()
  await expect(tell.locator('[data-tell-note]')).toContainText('already holds a draft of yours')
  await expect(page.locator('#converse-draft')).toHaveValue('Could the summary sit under the form on a phone?')
})

test('in the room’s call, the card says so and gives the way back to its people; the chat is not opened over the call', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await page.goto(`${ON}/p/${PROJECT}/studio?loop=${SESSION}&work=lost&fx=`)
  await page.getByRole('button', { name: 'Join the room' }).first().click()
  await expect(page.getByRole('button', { name: 'Microphone' })).toBeVisible({ timeout: 10_000 })
  await page.getByRole('tab', { name: 'Build' }).click()
  await expect(sophia(page).locator('[data-in-call]')).toContainText('You are in the room’s call')
  const tell = loop(page).getByRole('region', { name: 'Tell Sophia' })
  await tell.getByRole('textbox', { name: 'Tell Sophia' }).fill('A thought')
  await tell.getByRole('button', { name: 'Open in the room’s chat' }).click()
  await expect(tell.locator('[data-tell-note]')).toContainText('would end it')
  await expect(page.getByRole('button', { name: 'Microphone' })).toBeVisible()
  await sophia(page).getByRole('button', { name: 'Back to the room' }).click()
  await expect(loop(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Microphone' })).toBeVisible()
})

test('@phone the live panel is usable at 390 px: nothing runs past the edge and its controls can be pressed', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(6_500)
  for (const part of [live(page), proposal(page)]) {
    const box = await part.boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true)
  }
  await live(page).getByRole('button', { name: 'Pause' }).click()
  await expect(live(page)).toContainText('Paused')
  await proposal(page).getByRole('button', { name: 'Dismiss' }).click()
  await expect(proposal(page)).toHaveCount(0)
  await context.close()
})

test('with the pilot off there is no Sophia card, no way into a session and no «Tell Sophia»', async ({ context }) => {
  for (const [app, prefer] of [
    [OFF, true],
    [ON, false],
  ] as const) {
    const page = await signedIn(context, app, undefined, prefer)
    await page.goto(loopAt(app))
    await expect(page.getByRole('button', { name: 'Join the room' }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Work live with Sophia' })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Tell Sophia' })).toHaveCount(0)
    expect((await requests(page)).filter((r) => r.url.includes('/cooperation'))).toEqual([])
    await page.close()
  }
})
