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
/**
 * What this tab asked the service to write since it opened, as `METHOD path`, the passes that show a version aside
 * (showing one mints its pass). Kept by the fixture across page loads, so what a page wrote just before it loaded again
 * is still seen.
 */
async function written(page: Page): Promise<string[]> {
  const raw: string = await page.evaluate(() =>
    JSON.stringify(Reflect.get(Object(Reflect.get(window, 'nextFixture')), 'written') ?? null),
  )
  const list: unknown = JSON.parse(raw)
  if (!Array.isArray(list)) throw new Error('the fixture keeps no list of writes')
  return list.map(String).filter((w) => !w.includes('preview-permits'))
}
/** What the Studio's fixture was asked: new versions under a key, and reads of the recorded session's version. */
async function studioLog(page: Page): Promise<{ asked: number; edits: number }> {
  const raw: string = await page.evaluate(() => {
    const log: unknown = Reflect.get(window, 'nextStudioFixture')
    const asked: unknown = typeof log === 'object' && log !== null ? Reflect.get(log, 'asked') : null
    const edits: unknown = typeof log === 'object' && log !== null ? Reflect.get(log, 'edits') : null
    return `${Array.isArray(asked) ? String(asked.length) : 'none'} ${String(edits)}`
  })
  const [asked = NaN, edits = NaN] = raw.split(' ').map(Number)
  if (Number.isNaN(asked + edits)) throw new Error(`the Studio fixture keeps no log: ${raw}`)
  return { asked, edits }
}
const line = (page: Page) => sophia(page).locator('[data-sophia-line]')
const caption = (page: Page) => live(page).locator('[data-caption]')
const light = (page: Page) => sophia(page).locator('.light')
const versions = (page: Page) => loop(page).getByRole('group', { name: 'Versions' })
/** She proposes her pin and the person confirms it: the comment her edit is made from. */
async function pinHers(page: Page): Promise<void> {
  await page.clock.fastForward(6_500)
  await proposal(page).getByRole('button', { name: 'Pin it' }).click()
  await expect(pins(page)).toHaveCount(1)
}
const micAsked = (page: Page) => page.evaluate(() => JSON.stringify(Reflect.get(window, 'micAsked') ?? []))

test('Sophia is on the Build stage at rest, saying what she is doing for the version on screen', async ({
  context,
}) => {
  const page = await open(context)
  await expect(line(page)).toHaveText('Sophia is here · B2 on screen')
  await expect(light(page)).toHaveAttribute('data-mode', 'rest')
  await versions(page).getByRole('button', { name: 'B1' }).click()
  await expect(line(page)).toHaveText('Sophia is here · B1 on screen')
})

test('the press shows cost, payer, budget, the pause on quiet and the cap before anything starts; «Not now» starts nothing', async ({
  context,
}) => {
  const page = await open(context)
  const before = await written(page)
  await pill(page).click()
  const terms = sophia(page).locator('[data-coop-terms]')
  await expect(terms).toContainText('Simulated')
  await expect(terms).toContainText('$0.09 a minute while live')
  await expect(terms).toContainText('The project’s owner, from the project’s live minutes')
  await expect(terms).toContainText('Up to 20 minutes, then it ends')
  await expect(terms).toContainText('Pauses after 45 s of quiet')
  await expect(terms).toContainText('180 minutes left under the project’s cap')
  // The keyboard is on the terms, not left on a button that is gone.
  await expect(terms.getByRole('heading')).toBeFocused()
  await expect(sophia(page)).toHaveAttribute('data-coop', 'asking')
  await terms.getByRole('button', { name: 'Not now' }).click()
  await expect(terms).toHaveCount(0)
  await expect(pill(page)).toBeFocused()
  // As if never asked: no session in any phase, and time passing brings none of what a session brings.
  await expect(sophia(page)).toHaveAttribute('data-coop', 'off')
  await page.clock.fastForward(30_000)
  await expect(sophia(page)).toHaveAttribute('data-coop', 'off')
  await expect(live(page)).toHaveCount(0)
  await expect(proposal(page)).toHaveCount(0)
  await expect(strip(page)).toHaveCount(0)
  expect(await written(page)).toEqual(before)
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 0 })
})

test('a session says it is simulated, shows what she says, the clock and the cost; no microphone is asked for and no call is joined', async ({
  context,
}) => {
  const page = await open(context)
  const before = await written(page)
  await start(page)
  await expect(live(page).locator('.vc-state')).toBeFocused()
  await expect(live(page)).toContainText('Simulated')
  await expect(live(page).locator('[data-mic]')).toContainText('microphone is not asked for')
  await page.clock.fastForward(1_500)
  await expect(caption(page)).toHaveText('I can see B2 and your comments. Tell me what you would change.')
  await expect(caption(page)).toHaveAttribute('aria-live', 'polite')
  await expect(live(page).locator('[data-clock]')).toContainText('of 20:00 · $0.01 so far')
  await expect(line(page)).toHaveText('Sophia is with you · B2 on screen')
  // Past every beat of the recording, the moment of her edit and of its version included: with nothing confirmed the
  // session has written nothing anywhere, asked for no version and read none, and asked for no microphone.
  await page.clock.fastForward(28_500)
  await expect(live(page).locator('[data-clock]')).toHaveText(/^0:3[0-5] of 20:00/)
  expect(await written(page)).toEqual(before)
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 0 })
  expect(await micAsked(page)).toBe('[]')
  // The room's dock still offers its own call: none was joined.
  await expect(page.getByRole('button', { name: 'Join the room' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Microphone' })).toHaveCount(0)
})

test('a pin she proposes is not a pin until confirmed, and a dismissal leaves none', async ({ context }) => {
  const page = await open(context)
  const before = await written(page)
  await start(page)
  await page.clock.fastForward(6_500)
  await expect(proposal(page)).toContainText('Make the note required')
  await expect(proposal(page)).toContainText('It is not pinned until you confirm')
  await expect(pins(page)).toHaveCount(0)
  await expect(loop(page).locator('.vt-mark')).toHaveCount(0)
  // Proposing saved nothing: no comment went to the service for it.
  expect(await written(page)).toEqual(before)
  await proposal(page).getByRole('button', { name: 'Dismiss' }).click()
  await expect(proposal(page)).toHaveCount(0)
  await expect(pins(page)).toHaveCount(0)
  expect(await written(page)).toEqual(before)
})

test('confirmed, her proposal is the person’s pin on that render; on another version it cannot be confirmed', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(6_500)
  await versions(page).getByRole('button', { name: 'B1' }).click()
  await expect(proposal(page)).toContainText('Go back to B2 to pin it')
  await expect(proposal(page).getByRole('button', { name: 'Pin it' })).toHaveAttribute('aria-disabled', 'true')
  await proposal(page).getByRole('button', { name: 'Pin it' }).click({ force: true })
  await expect(pins(page)).toHaveCount(0)
  await versions(page).getByRole('button', { name: 'B2' }).click()
  await proposal(page).getByRole('button', { name: 'Pin it' }).click()
  await expect(pins(page)).toHaveCount(1)
  await expect(pins(page).first()).toContainText('Make the note required')
  await expect(pins(page).first()).toContainText('Pinned to Note field')
  await expect(proposal(page)).toHaveCount(0)
})

test('where the render’s element map cannot be read, her proposal says that, not to go to another version', async ({
  context,
}) => {
  const page = await open(context, 'elements-fail')
  await start(page)
  await page.clock.fastForward(6_500)
  await expect(proposal(page)).toContainText('element map does not have that element now')
  await expect(proposal(page)).not.toContainText('Go back to')
  await expect(proposal(page).getByRole('button', { name: 'Pin it' })).toHaveAttribute('aria-disabled', 'true')
})

test('a version she makes in the background is offered, never shown by arriving; the approved one stays', async ({
  context,
}) => {
  const page = await open(context, 'approved-b1', 'You are viewing B1 · approved: B1')
  await start(page)
  await pinHers(page)
  const before = await written(page)
  await page.clock.fastForward(6_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'editing')
  await expect(strip(page)).toContainText('Sophia is editing · B3 on the way. B1 stays on screen.')
  await expect(line(page)).toHaveText('Sophia is making B3 from 1 comment')
  await expect(light(page)).toHaveAttribute('data-mode', 'work')
  await expect(caption(page)).toContainText('I am making a version with the note required')
  await page.clock.fastForward(12_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'ready')
  await expect(strip(page)).toContainText('Simulated')
  await expect(strip(page)).toContainText('B3 is ready. B1 is still the one on screen.')
  await expect(caption(page)).toContainText('B3 is ready when you want it')
  await expect(viewing(page)).toHaveText('You are viewing B1 · approved: B1')
  await expect(loop(page).locator('figure[data-version]')).toHaveCount(1)
  // Her edit asked for no version under a key and wrote nothing: its version was read, once.
  expect(await written(page)).toEqual(before)
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 1 })
  await strip(page).getByRole('button', { name: 'Compare' }).click()
  await expect(loop(page).locator('figure[data-version="B3"]')).toContainText('Compared')
  await expect(viewing(page)).toHaveText('You are viewing B1 · approved: B1')
  await expect(strip(page)).toHaveCount(0)
})

test('with no comment on the version on screen she starts no edit, and says so', async ({ context }) => {
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(13_000)
  await expect(caption(page)).toHaveText(
    'Pin a comment when you want a version made from it. I am not changing anything yet.',
  )
  await expect(strip(page)).toHaveCount(0)
  await expect(line(page)).toHaveText('Sophia is with you · B2 on screen')
  await page.clock.fastForward(13_000)
  await expect(strip(page)).toHaveCount(0)
  await expect(versions(page).getByRole('button')).toHaveCount(2)
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 0 })
})

test('where a version cannot be made, or cannot be read, the strip says which in words and nothing changes', async ({
  context,
  browser,
}) => {
  const page = await open(context, 'regen-off')
  await start(page)
  await pinHers(page)
  await page.clock.fastForward(19_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'unavailable')
  await expect(strip(page)).toContainText('Sophia could not make a version here: none is served')
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  await expect(versions(page).getByRole('button')).toHaveCount(2)
  await strip(page).getByRole('button', { name: 'Dismiss' }).click()
  await expect(strip(page)).toHaveCount(0)

  const other = await open(await browser.newContext(), 'edit-fail')
  await start(other)
  await pinHers(other)
  await other.clock.fastForward(19_000)
  await expect(strip(other)).toHaveAttribute('data-edit', 'failed')
  await expect(strip(other)).toContainText('could not be read. Nothing on your screen changed')
  await expect(viewing(other)).toHaveText('You are viewing B2 · approved: none')
  await other.context().close()
})

test('ended while she edits, the edit is said to have stopped and her light rests; started again, nothing is proposed or made twice', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await pinHers(page)
  await page.clock.fastForward(6_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'editing')
  await live(page).getByRole('button', { name: 'End' }).click()
  await expect(sophia(page).locator('[data-coop-ended]')).toHaveText(/The session ended at 0:1[2-5]\./)
  await expect(pill(page)).toBeFocused()
  await expect(strip(page)).toHaveAttribute('data-edit', 'stopped')
  await expect(strip(page)).toContainText('Sophia stopped editing when the session ended. No version was made')
  await expect(line(page)).toHaveText('Sophia is here · B2 on screen')
  await expect(light(page)).toHaveAttribute('data-mode', 'rest')
  await strip(page).getByRole('button', { name: 'Dismiss' }).click()
  await expect(strip(page)).toHaveCount(0)
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 0 })

  // The recording goes on from where it stopped: her proposal is not made again, and no second edit starts.
  await start(page)
  await expect(live(page).locator('[data-clock]')).toHaveText(/^0:0[0-3] of 20:00/)
  await page.clock.fastForward(20_000)
  await expect(live(page).locator('[data-clock]')).toHaveText(/^0:2[0-6] of 20:00/)
  await expect(proposal(page)).toHaveCount(0)
  await expect(strip(page)).toHaveCount(0)
  await expect(pins(page)).toHaveCount(1)
  await expect(versions(page).getByRole('button')).toHaveCount(2)
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 0 })
})

test('after 45 s of quiet it pauses itself, the clock stops, and Resume goes on from there', async ({ context }) => {
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(50_000)
  await expect(live(page)).toContainText('Live with Sophia')
  await page.clock.fastForward(20_000)
  // The last thing she said was at 12 s: 45 s of quiet later the clock stops there.
  await expect(live(page)).toContainText('Paused after 45 s of quiet')
  await expect(live(page).locator('[data-clock]')).toContainText('0:57 of 20:00 · $0.09 so far')
  await page.clock.fastForward(300_000)
  await expect(live(page).locator('[data-clock]')).toContainText('0:57 of 20:00 · $0.09 so far')
  await live(page).getByRole('button', { name: 'Resume' }).click()
  await page.clock.fastForward(18_000)
  await expect(live(page)).toContainText('Live with Sophia')
  await expect(caption(page)).toHaveText('Still here. Anything else on this version?')
})

test('the budget ends the session in words, and End keeps the pins and the versions', async ({ context }) => {
  const page = await open(context, 'coop-short')
  await pill(page).click()
  await expect(sophia(page).locator('[data-coop-terms]')).toContainText('Up to 30 seconds, then it ends')
  await sophia(page).getByRole('button', { name: 'Start' }).click()
  await pinHers(page)
  await page.clock.fastForward(40_000)
  await expect(sophia(page).locator('[data-coop-ended]')).toHaveText(
    'The session reached its 30 seconds and ended. Your pins and versions are kept.',
  )
  await expect(live(page)).toHaveCount(0)
  await expect(pill(page)).toBeFocused()
  await expect(pins(page)).toHaveCount(1)
  // Her version was already being read when the budget ran out: it lands, and is offered, not shown.
  await expect(versions(page).getByRole('button', { name: 'B3' })).toBeVisible()
  await expect(strip(page)).toHaveAttribute('data-edit', 'ready')
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')

  await start(page)
  await page.clock.fastForward(2_000)
  await live(page).getByRole('button', { name: 'End' }).click()
  await expect(sophia(page).locator('[data-coop-ended]')).toHaveText(/The session ended at 0:0[2-6]\./)
  await expect(pins(page)).toHaveCount(1)
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 1 })
})

test('where no session is served, or it cannot be read, there is no way in and the page says which', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await page.goto(loopAt(ON, 'coop-off'))
  await expect(sophia(page).locator('[data-coop-none]')).toHaveText('Working live with Sophia is not served here yet.')
  await expect(pill(page)).toHaveCount(0)
  await expect(line(page)).toHaveText('Sophia is here · B2 on screen')
  for (const unread of ['coop-fail', 'coop-lost']) {
    await page.goto(loopAt(ON, unread))
    await expect(sophia(page).locator('[data-coop-none]')).toContainText('could not be read. Nothing was started.')
    await expect(pill(page)).toHaveCount(0)
    await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  }
})

test('«Tell Sophia» sends nothing: the words open in the room’s chat as a draft that waits for a recipient', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await page.goto(loopAt(ON))
  await expect(viewing(page)).toBeVisible()
  const tell = loop(page).getByRole('region', { name: 'Tell Sophia' })
  const words = tell.getByRole('textbox', { name: 'Tell Sophia' })
  await expect(tell).toContainText('nothing is sent until you choose who receives them')
  await expect(tell).toContainText('do not travel with them yet')
  expect(await written(page)).toEqual([])
  await words.fill('Could the summary sit under the form on a phone?')
  await tell.getByRole('button', { name: 'Open in the room’s chat' }).click()
  await expect(page).toHaveURL(/panel=chat/)
  await expect(page.locator('#converse-draft')).toHaveValue('Could the summary sit under the form on a phone?')
  await expect(page.getByText('Choose who receives this recovered draft.')).toBeVisible()
  // The loop is still there beside the chat, and neither the page that left nor this one wrote anything to the service.
  await expect(viewing(page)).toBeVisible()
  expect(await written(page)).toEqual([])
  // A second draft is not written over the first: the words stay on Build, where they were typed, and it says why.
  await words.fill('And one more thing')
  await tell.getByRole('button', { name: 'Open in the room’s chat' }).click()
  await expect(tell.locator('[data-tell-note]')).toContainText('already holds a draft of yours')
  await expect(words).toHaveValue('And one more thing')
  await expect(page.locator('#converse-draft')).toHaveValue('Could the summary sit under the form on a phone?')
  expect(await written(page)).toEqual([])
})

test('«Tell Sophia» does not load the page again over a comment being written, a proposal waiting or a session under way', async ({
  context,
}) => {
  const page = await open(context)
  const tell = loop(page).getByRole('region', { name: 'Tell Sophia' })
  const words = tell.getByRole('textbox', { name: 'Tell Sophia' })
  const send = tell.getByRole('button', { name: 'Open in the room’s chat' })
  await words.fill('A thought about the summary')
  // A comment half written would be lost with the page.
  await loop(page).getByRole('button', { name: 'Pin a comment' }).click()
  await loop(page).getByRole('textbox', { name: 'Your comment' }).fill('Not pinned yet')
  await send.click()
  await expect(tell.locator('[data-tell-note]')).toContainText('not pinned yet')
  await expect(page).not.toHaveURL(/panel=chat/)
  await expect(loop(page).getByRole('textbox', { name: 'Your comment' })).toHaveValue('Not pinned yet')
  await loop(page).getByRole('button', { name: 'Cancel' }).click()
  // A session under way would end with it.
  await start(page)
  await send.click()
  await expect(tell.locator('[data-tell-note]')).toContainText('End the session first')
  await expect(live(page)).toBeVisible()
  // Her proposal waits for a yes or a no, and would be gone.
  await page.clock.fastForward(6_500)
  await live(page).getByRole('button', { name: 'End' }).click()
  await expect(proposal(page)).toBeVisible()
  await send.click()
  await expect(tell.locator('[data-tell-note]')).toContainText('proposed pin is waiting')
  await expect(page).not.toHaveURL(/panel=chat/)
  await expect(words).toHaveValue('A thought about the summary')
  // With nothing left to lose, the words go.
  await proposal(page).getByRole('button', { name: 'Dismiss' }).click()
  await send.click()
  await expect(page).toHaveURL(/panel=chat/)
  await expect(page.locator('#converse-draft')).toHaveValue('A thought about the summary')
})

test('in the room’s call, the card says so and gives the way back to its people; the chat is not opened over the call', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await page.goto(`${ON}/p/${PROJECT}/studio?loop=${SESSION}&work=lost&fx=`)
  await page.getByRole('button', { name: 'Join the room' }).first().click()
  await expect(page.getByRole('button', { name: 'Microphone' })).toBeVisible({ timeout: 10_000 })
  await page.getByRole('tab', { name: 'Build' }).click()
  await expect(sophia(page).locator('[data-in-call]')).toContainText('You are in a call')
  const tell = loop(page).getByRole('region', { name: 'Tell Sophia' })
  await tell.getByRole('textbox', { name: 'Tell Sophia' }).fill('A thought')
  await tell.getByRole('button', { name: 'Open in the room’s chat' }).click()
  await expect(tell.locator('[data-tell-note]')).toContainText('would end it')
  await expect(tell.getByRole('textbox', { name: 'Tell Sophia' })).toHaveValue('A thought')
  await expect(page).not.toHaveURL(/panel=chat/)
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
