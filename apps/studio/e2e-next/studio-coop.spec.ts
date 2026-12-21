// Sophia on the pilot's Build stage and working live with her (VP-08, the cooperation candidate), in the signed-in app
// on its fixture page. SIMULATED throughout: the session is a recording (fixtures/next-studio-data.ts) stepped by the
// page's clock, no voice model runs, no microphone is asked for and no call is joined. While a session is live the
// stage is in focus: the design alone, Sophia at its foot with the last turn, her work as one small element.
import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { OFF, ON, PROJECT, signedIn } from './support.ts'

const SESSION = '00000000-0000-4000-8000-0000000008a0'
const loopAt = (app: string, fx = '') => `${app}/p/${PROJECT}/studio?lens=build&loop=${SESSION}&work=lost&fx=${fx}`
const loop = (page: Page) => page.getByRole('region', { name: 'Build: versions and comments' })
const sophia = (page: Page) => loop(page).getByRole('region', { name: 'Sophia', exact: true })
const viewing = (page: Page) => loop(page).locator('[data-viewing]')
const pill = (page: Page) => sophia(page).getByRole('button', { name: 'Work live with Sophia' })
/** Sophia while a session is live: the bar at the foot of the stage. */
const live = (page: Page) => loop(page).locator('[data-coop-live]')
/** The column beside the stage: it stands back while a session is live. */
const side = (page: Page) => loop(page).locator('.vt-side')
const frame = (page: Page) => loop(page).locator('figure[data-version]').last()
const turn = (page: Page) => live(page).locator('[data-turn]')
const voice = (page: Page) => live(page).locator('[data-voice]')
const step = (page: Page) => strip(page).locator('[data-step]')
const pending = (page: Page) => loop(page).locator('[data-pin-pending]')
const talkCard = (page: Page) => loop(page).getByRole('region', { name: 'Conversation', exact: true })
const activityCard = (page: Page) => loop(page).getByRole('region', { name: 'Sophia’s activity' })
/** The column the cards open in: on a phone, the sheet they scroll in. */
const sheetOf = (page: Page) => loop(page).locator('.vl-side')
const showTalk = (page: Page) => live(page).getByRole('button', { name: 'Show the conversation' })
/** Her small element is the button that opens the whole of her activity: its name says her state now. */
const showActivity = (page: Page) => loop(page).getByRole('button', { name: /^Sophia’s activity: .+\. Show all$/ })
/** A time of the session, «0:12»: her activity shows none. */
const A_TIME = /\d+:\d\d/
/** No price is this page's to name: not a figure, not a currency, not who pays. */
const PRICE = /[$€£]|a minute|per minute|pays|so far/
const proposal = (page: Page) => loop(page).locator('[data-proposal]')
const pins = (page: Page) => loop(page).locator('.vt-pin')
const strip = (page: Page) => loop(page).locator('[data-edit]')

/**
 * Counts, on the page, every way it could reach for a microphone or for sound: asking for one, asking whether it may,
 * listing the devices, and making a recorder, a recogniser or an audio context.
 */
function countMic(): void {
  const asked: string[] = []
  Reflect.set(window, 'micAsked', asked)
  const media = navigator.mediaDevices
  const real = media.getUserMedia.bind(media)
  media.getUserMedia = (constraints) => {
    asked.push(`getUserMedia ${JSON.stringify(constraints ?? {})}`)
    return real(constraints)
  }
  const devices = media.enumerateDevices.bind(media)
  media.enumerateDevices = () => {
    asked.push('enumerateDevices')
    return devices()
  }
  const may = navigator.permissions.query.bind(navigator.permissions)
  navigator.permissions.query = (what) => {
    if (what.name === 'microphone') asked.push('permissions microphone')
    return may(what)
  }
  for (const name of ['MediaRecorder', 'SpeechRecognition', 'webkitSpeechRecognition', 'AudioContext']) {
    const made: unknown = Reflect.get(window, name)
    if (typeof made !== 'function') continue
    const counted = new Proxy(made, {
      construct(target, args: unknown[], as) {
        asked.push(name)
        const built: unknown = Reflect.construct(target, args, as)
        if (typeof built !== 'object' || built === null) throw new TypeError(`${name} made nothing`)
        return built
      },
    })
    Reflect.set(window, name, counted)
  }
}

/** The page with its clock in the test's hands, and every reach for a microphone counted. */
async function open(context: BrowserContext, fx = '', first = 'You are viewing B2 · approved: none'): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.addInitScript(countMic)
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

/**
 * Watches the live bar from now on, on the page: every turn added to what is read out of the talk (each addition is
 * one thing read), and every turn drawn fading out over the next.
 */
async function listen(page: Page): Promise<void> {
  await live(page).evaluate((bar) => {
    const heard: string[] = []
    const faded: string[] = []
    Reflect.set(window, 'coopHeard', heard)
    Reflect.set(window, 'coopFaded', faded)
    const seen = (node: Node) => {
      if (!(node instanceof Element)) return
      if (node.parentElement?.matches('[data-heard]')) heard.push(node.textContent)
      const gone = node.matches('[data-gone]') ? node : node.querySelector('[data-gone]')
      if (gone) faded.push(gone.textContent)
    }
    const watch = new MutationObserver((records) => {
      for (const record of records) {
        // A word changed inside what is read would be read again: it counts as a reading too.
        if (record.type === 'characterData') heard.push(`changed: ${String(record.target.textContent)}`)
        record.addedNodes.forEach(seen)
      }
    })
    watch.observe(bar, { childList: true, subtree: true })
    const read = bar.querySelector('[data-heard]')
    if (read) watch.observe(read, { characterData: true, subtree: true })
  })
}
async function listed(page: Page, key: 'coopHeard' | 'coopFaded'): Promise<string[]> {
  const raw: string = await page.evaluate((k) => JSON.stringify(Reflect.get(window, k) ?? null), key)
  const list: unknown = JSON.parse(raw)
  if (!Array.isArray(list)) throw new Error('nothing is watching the live bar')
  return list.map(String)
}
/** What was read out of the talk since `listen`, in order, one entry for each reading. */
const heard = (page: Page) => listed(page, 'coopHeard')
/** The turns that were drawn fading out since `listen`. */
const faded = (page: Page) => listed(page, 'coopFaded')
/** What is read out of the talk: a list beside the turn, not drawn. */
const readOut = (page: Page) => live(page).locator('[data-heard]')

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
/** A box on the page, which must be there. */
async function box(part: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const found = await part.boundingBox()
  if (!found) throw new Error('nothing is drawn there')
  return found
}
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

test('the press says only that live mode uses credit faster, with no price, before anything starts; «Not now» starts nothing', async ({
  context,
}) => {
  const page = await open(context)
  const before = await written(page)
  await pill(page).click()
  const terms = sophia(page).locator('[data-coop-terms]')
  await expect(terms).toContainText('Simulated')
  await expect(terms.locator('[data-coop-credit]')).toHaveText(
    'Live mode uses credit faster. A page with the details is coming.',
  )
  // No price is this page's to name: not a figure, not a currency, not who pays.
  await expect(sophia(page)).not.toContainText(/[$€£]|a minute|pays/)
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

test('Start puts the design in focus: the column stands back, the frame is alone and centred, and Sophia is at the foot of the stage over the dock', async ({
  context,
}) => {
  const page = await open(context)
  await expect(side(page)).toBeVisible()
  const before = await box(frame(page))
  await start(page)
  await expect(side(page)).toBeHidden()
  await expect(loop(page).getByRole('heading', { name: 'Brief' })).toBeHidden()
  await expect(loop(page).getByRole('region', { name: 'Tell Sophia' })).toBeHidden()
  // The frame keeps its name and checksum, and the bar its line: what is on screen is still said.
  await expect(frame(page)).toHaveAttribute('data-version', 'B2')
  await expect(frame(page).locator('figcaption')).toContainText('Viewing')
  await expect(frame(page).locator('figcaption')).toContainText('checksum')
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  await expect(async () => {
    const [whole, design, bar, dock] = await Promise.all([
      box(loop(page)),
      box(frame(page)),
      box(live(page)),
      box(page.locator('.dock').first()),
    ])
    // Alone and centred in the loop's width. By voice her light is the bar's focus with her words under it, so the
    // bar is taller than a single line was: at this height the design keeps over nine tenths of the width it had
    // beside the column (662 of 720 px here; it had all of it while the bar was one line), and nothing of hers lies
    // on it.
    expect(Math.abs(design.x + design.width / 2 - (whole.x + whole.width / 2))).toBeLessThan(2)
    expect(design.width).toBeGreaterThanOrEqual(before.width * 0.91)
    expect((await box(live(page).locator('.vl-voice'))).y).toBeGreaterThanOrEqual(design.y + design.height)
    // Sophia under the design, centred, and clear of the room's dock.
    expect(bar.y).toBeGreaterThanOrEqual(design.y + design.height)
    expect(Math.abs(bar.x + bar.width / 2 - (whole.x + whole.width / 2))).toBeLessThan(2)
    expect(bar.y + bar.height).toBeLessThan(dock.y)
  }).toPass()
  // Her light is on the stage, with the session beside it: simulated, the time alone, Pause and End.
  await expect(live(page).locator('.light')).toBeVisible()
  await expect(live(page).locator('[data-clock]')).toHaveText(/^0:0\d$/)
  await expect(live(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(live(page).getByRole('button', { name: 'End' })).toBeVisible()
})

test('of the talk the stage shows exactly one turn, hers or the person’s, and a new one takes its place; each turn is read out once, whole', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await listen(page)
  await expect(turn(page)).toHaveCount(1)
  await expect(turn(page)).toHaveText('Sophia is listening.')
  await expect(voice(page)).toHaveAttribute('data-voice', 'listen')
  await page.clock.fastForward(1_500)
  await expect(turn(page)).toHaveAttribute('data-who', 'sophia')
  await expect(turn(page)).toContainText('I can see B2 and your comments. Tell me what you would change.')
  await expect(voice(page)).toHaveAttribute('data-voice', 'speak')
  // What the person says in the recording is a turn too, and says it is simulated.
  await page.clock.fastForward(2_500)
  await expect(turn(page)).toHaveCount(1)
  await expect(turn(page)).toHaveAttribute('data-who', 'you')
  await expect(turn(page)).toContainText('You · simulated')
  await expect(turn(page)).toContainText('The note should be required before anyone can send.')
  await expect(turn(page)).not.toContainText('I can see B2')
  await expect(voice(page)).toHaveAttribute('data-voice', 'think')
  await page.clock.fastForward(2_500)
  await expect(turn(page)).toHaveCount(1)
  await expect(turn(page)).toHaveAttribute('data-who', 'sophia')
  await expect(turn(page)).toContainText('You said the note should be required. Pin it here?')
  await expect(turn(page)).not.toContainText('before anyone can send')
  // Each was read out once as it came, whole and in order; the turn drawn is not itself read, and no clock is.
  await expect(readOut(page)).toHaveAttribute('aria-live', 'polite')
  await expect(readOut(page)).toHaveAttribute('aria-relevant', 'additions')
  expect(await heard(page)).toEqual([
    'Sophia: I can see B2 and your comments. Tell me what you would change.',
    'You · simulated: The note should be required before anyone can send.',
    'Sophia: You said the note should be required. Pin it here?',
  ])
  expect(await caption(page).getAttribute('aria-live')).toBeNull()
  await expect(readOut(page).locator('[data-clock]')).toHaveCount(0)
  // Time passing with nothing said reads nothing.
  await page.clock.fastForward(3_000)
  expect(await heard(page)).toHaveLength(3)
})

test('the expand control opens the whole conversation as a card beside the design; closing it, or Esc, returns to the last turn and never ends the session', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(6_500)
  const alone = await box(frame(page))
  await expect(showTalk(page)).toHaveAttribute('aria-expanded', 'false')
  await showTalk(page).click()
  await expect(talkCard(page)).toBeVisible()
  await expect(talkCard(page).getByRole('heading', { name: 'Conversation' })).toBeFocused()
  await expect(talkCard(page)).toContainText('Simulated')
  await expect(talkCard(page).locator('.vl-said-turn')).toHaveCount(3)
  await expect(talkCard(page)).toContainText('I can see B2 and your comments. Tell me what you would change.')
  await expect(talkCard(page)).toContainText('The note should be required before anyone can send.')
  await expect(talkCard(page)).toContainText('You said the note should be required. Pin it here?')
  await expect(talkCard(page)).toContainText('microphone is not asked for')
  // The talk is in the card now: the stage does not show a turn of it twice, and her proposal stands with it.
  await expect(turn(page)).toHaveCount(0)
  await expect(proposal(page)).toHaveCount(1)
  await expect(talkCard(page).locator('[data-proposal]')).toBeVisible()
  await expect(async () => {
    const [design, card] = await Promise.all([box(frame(page)), box(talkCard(page))])
    // Beside the design, where the column was: the frame makes room and nothing lies over it.
    expect(card.x).toBeGreaterThanOrEqual(design.x + design.width)
    expect(design.x).toBeLessThan(alone.x)
  }).toPass()
  // A new turn joins the card.
  await page.clock.fastForward(6_500)
  await expect(talkCard(page).locator('.vl-said-turn')).toHaveCount(4)
  // Esc closes the card and nothing else: the session is still live, and the keyboard is back on what opened it.
  await page.keyboard.press('Escape')
  await expect(talkCard(page)).toHaveCount(0)
  await expect(live(page)).toBeVisible()
  await expect(live(page)).toContainText('Live with Sophia')
  await expect(showTalk(page)).toBeFocused()
  await expect(turn(page)).toHaveCount(1)
  await expect(turn(page)).toContainText('Pin a comment when you want a version made from it')
  // And by its own control.
  await showTalk(page).click()
  await talkCard(page).getByRole('button', { name: 'Show only the last turn' }).click()
  await expect(talkCard(page)).toHaveCount(0)
  await expect(showTalk(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(live(page)).toBeVisible()
})

test('a session says it is simulated, shows what she says and the time, and no price; no microphone is asked for and no call is joined', async ({
  context,
}) => {
  const page = await open(context)
  const before = await written(page)
  await start(page)
  await expect(live(page).locator('.vc-state')).toBeFocused()
  await expect(live(page).locator('.vc-state')).toHaveText('Live with Sophia')
  await expect(live(page)).toContainText('Simulated')
  await expect(live(page).locator('[data-mic]')).toHaveText('Microphone not used')
  await page.clock.fastForward(1_500)
  await expect(caption(page)).toContainText('I can see B2 and your comments. Tell me what you would change.')
  await expect(readOut(page)).toHaveAttribute('role', 'log')
  // The time alone: no budget counted down, no price beside it.
  await expect(live(page).locator('[data-clock]')).toHaveText(/^0:0\d$/)
  await expect(loop(page)).not.toContainText(PRICE)
  // Past every beat of the recording, the moment of her edit and of its version included: with nothing confirmed the
  // session has written nothing anywhere, asked for no version and read none, and asked for no microphone.
  await page.clock.fastForward(28_500)
  await expect(live(page).locator('[data-clock]')).toHaveText(/^0:3[0-5]$/)
  expect(await written(page)).toEqual(before)
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 0 })
  expect(await micAsked(page)).toBe('[]')
  // The room's dock still offers its own call: none was joined.
  await expect(page.getByRole('button', { name: 'Join the room' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Microphone' })).toHaveCount(0)
})

test('a pin she proposes is drawn dashed where it would go and is not a pin until confirmed; a dismissal leaves none', async ({
  context,
}) => {
  const page = await open(context)
  const before = await written(page)
  await start(page)
  await page.clock.fastForward(6_500)
  // Her last turn, with the yes and the no attached to it.
  await expect(turn(page)).toContainText('You said the note should be required. Pin it here?')
  await expect(live(page).locator('[data-proposal]')).toBeVisible()
  await expect(proposal(page)).toContainText('Make the note required')
  await expect(proposal(page)).toContainText('Note field')
  await expect(proposal(page)).toContainText('Not pinned yet')
  // On the frame: a pending marker at the element, with the number the pin would have. It is not a pin.
  await expect(pending(page)).toHaveCount(1)
  await expect(pending(page)).toBeVisible()
  await expect(pending(page)).toHaveAttribute('data-pin-pending', '1')
  await expect(async () => {
    const [mark, design] = await Promise.all([box(pending(page)), box(frame(page))])
    expect(mark.x).toBeGreaterThan(design.x)
    expect(mark.y).toBeGreaterThan(design.y)
    expect(mark.x + mark.width).toBeLessThan(design.x + design.width)
    expect(mark.y + mark.height).toBeLessThan(design.y + design.height)
  }).toPass()
  await expect(pins(page)).toHaveCount(0)
  await expect(loop(page).locator('.vt-mark')).toHaveCount(0)
  // Proposing saved nothing: no comment went to the service for it.
  expect(await written(page)).toEqual(before)
  await proposal(page).getByRole('button', { name: 'Dismiss' }).click()
  await expect(proposal(page)).toHaveCount(0)
  await expect(pending(page)).toHaveCount(0)
  await expect(pins(page)).toHaveCount(0)
  await expect(loop(page).locator('.vt-mark')).toHaveCount(0)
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
  // On a render it was not made about, no pending marker is drawn.
  await expect(pending(page)).toHaveCount(0)
  await expect(proposal(page).getByRole('button', { name: 'Pin it' })).toHaveAttribute('aria-disabled', 'true')
  await proposal(page).getByRole('button', { name: 'Pin it' }).click({ force: true })
  await expect(pins(page)).toHaveCount(0)
  await versions(page).getByRole('button', { name: 'B2' }).click()
  await expect(pending(page)).toHaveCount(1)
  await proposal(page).getByRole('button', { name: 'Pin it' }).click()
  await expect(pins(page)).toHaveCount(1)
  await expect(pins(page).first()).toContainText('Make the note required')
  await expect(pins(page).first()).toContainText('Pinned to Note field')
  await expect(proposal(page)).toHaveCount(0)
  // The dashed marker gave way to the pin's own.
  await expect(pending(page)).toHaveCount(0)
  await expect(loop(page).locator('.vt-mark[data-pin="1"]')).toBeVisible()
})

test('where the render’s element map cannot be read, her proposal says that, not to go to another version', async ({
  context,
}) => {
  const page = await open(context, 'elements-fail')
  await start(page)
  await page.clock.fastForward(6_500)
  await expect(proposal(page)).toContainText('element map does not have that element now')
  await expect(proposal(page)).not.toContainText('Go back to')
  await expect(pending(page)).toHaveCount(0)
  await expect(proposal(page).getByRole('button', { name: 'Pin it' })).toHaveAttribute('aria-disabled', 'true')
})

/** Her element, closed: one button named by her state, a sign in front of the words, no time, and no card open. */
async function closedOn(page: Page, words: string, kind: string): Promise<void> {
  await expect(step(page)).toHaveText(words)
  await expect(showActivity(page)).toHaveAccessibleName(`Sophia’s activity: ${words}. Show all`)
  await expect(showActivity(page)).toHaveAttribute('aria-expanded', 'false')
  await expect(showActivity(page).locator('.vl-mark')).toHaveAttribute('data-kind', kind)
  await expect(showActivity(page).locator('.vl-mark svg')).toBeVisible()
  await expect(strip(page)).not.toContainText(A_TIME)
  await expect(activityCard(page)).toHaveCount(0)
}

test('while she edits, one small element on the frame shows only her state now, in words with its sign and no time, each step in the place of the last; her version is offered beside it and never shown by arriving', async ({
  browser,
}) => {
  // On a desktop its place is the frame's top edge: a smaller window gives it a row of its own over the frame.
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await open(context, 'approved-b1', 'You are viewing B1 · approved: B1')
  await start(page)
  await pinHers(page)
  const before = await written(page)
  await page.clock.fastForward(6_500)
  await expect(strip(page)).toHaveAttribute('data-edit', 'editing')
  // What is read out as her state changes is its words alone: not the button's name, the tag or what can be pressed.
  const read = strip(page).getByRole('status')
  await expect(read).toHaveCount(1)
  await expect(read).toHaveText('Reading your comment on the note')
  expect(await strip(page).getAttribute('role')).toBeNull()
  await expect(strip(page)).toContainText('Simulated')
  await expect(step(page)).toHaveCount(1)
  await closedOn(page, 'Reading your comment on the note', 'reading')
  await expect(showActivity(page).locator('svg')).toHaveCount(2)
  await expect(voice(page)).toHaveAttribute('data-voice', 'work')
  await expect(caption(page)).toContainText('I am making a version with the note required')
  // Small, and on the frame's top edge: not a strip across the stage, and never over the version's page.
  await expect(async () => {
    const [chip, design, view] = await Promise.all([
      box(strip(page)),
      box(frame(page)),
      box(frame(page).locator('.vt-view')),
    ])
    expect(chip.width).toBeLessThan(design.width * 0.6)
    expect(Math.abs(chip.y - design.y)).toBeLessThan(24)
    expect(chip.y + chip.height).toBeLessThanOrEqual(view.y)
    expect(Math.abs(chip.x + chip.width / 2 - (design.x + design.width / 2))).toBeLessThan(2)
  }).toPass()
  await page.clock.fastForward(3_500)
  await expect(step(page)).toHaveCount(1)
  await closedOn(page, 'Making the note required', 'editing')
  await expect(strip(page)).not.toContainText('Reading your comment')
  await page.clock.fastForward(4_000)
  await closedOn(page, 'Checking the form still sends', 'checking')
  await expect(strip(page)).not.toContainText('Making the note required')
  await page.clock.fastForward(4_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'ready')
  await expect(strip(page)).toContainText('Simulated')
  // Still closed: her version is offered right there, beside the button and never inside it.
  await closedOn(page, 'B3 is ready', 'ready')
  await expect(strip(page).getByRole('button', { name: 'Compare' })).toBeVisible()
  await expect(strip(page).getByRole('button', { name: 'View B3' })).toBeVisible()
  await expect(showActivity(page).getByRole('button')).toHaveCount(0)
  await expect(strip(page).getByRole('button')).toHaveCount(3)
  await expect(read).toHaveText('B3 is ready')
  await expect(read.getByRole('button')).toHaveCount(0)
  await expect(caption(page)).toContainText('B3 is ready when you want it')
  // Offered, not shown: what is on screen and what is approved are what they were.
  await expect(viewing(page)).toHaveText('You are viewing B1 · approved: B1')
  await expect(loop(page).locator('figure[data-version]')).toHaveCount(1)
  await expect(frame(page)).toHaveAttribute('data-version', 'B1')
  // Her edit asked for no version under a key and wrote nothing: its version was read, once.
  expect(await written(page)).toEqual(before)
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 1 })
  await strip(page).getByRole('button', { name: 'Compare' }).click()
  await expect(loop(page).locator('figure[data-version="B3"]')).toContainText('Compared')
  await expect(viewing(page)).toHaveText('You are viewing B1 · approved: B1')
  await expect(strip(page)).toHaveCount(0)
  await context.close()
})

/** Her activity as a line of marks, two steps in: what she finished is ticked, the step she is on is the marked one,
 * and no row has a time. */
async function marked(page: Page): Promise<void> {
  const rows = activityCard(page).locator('.vl-row')
  await expect(rows.nth(0)).toHaveAttribute('data-state', 'done')
  await expect(rows.nth(1)).toHaveAttribute('data-state', 'now')
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'step')
  await expect(activityCard(page).locator('[aria-current]')).toHaveCount(1)
  await expect(rows.nth(1).locator('.vl-mark')).toHaveAttribute('data-kind', 'editing')
  await expect(rows.locator('.vl-mark svg')).toHaveCount(2)
  await expect(activityCard(page)).not.toContainText(A_TIME)
  await expect(async () => {
    const [done, now] = await Promise.all([box(rows.nth(0).locator('.vl-mark')), box(rows.nth(1).locator('.vl-mark'))])
    expect(Math.abs(done.x - now.x)).toBeLessThan(1)
    expect(now.y).toBeGreaterThan(done.y + done.height)
  }).toPass()
}

test('her element expands to a card with everything she did, in order and with no times, the step she is on marked; collapsed, it is the small element again', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await pinHers(page)
  await page.clock.fastForward(10_000)
  await expect(step(page)).toHaveText('Making the note required')
  await showActivity(page).click()
  await expect(activityCard(page)).toBeVisible()
  await expect(activityCard(page).getByRole('heading')).toBeFocused()
  await expect(activityCard(page)).toContainText('Simulated')
  // It became the card: there are not two of it.
  await expect(strip(page)).toHaveCount(0)
  const rows = activityCard(page).locator('.vl-row')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toHaveText('Done: Reading your comment on the note')
  await expect(rows.nth(1)).toHaveText('Now: Making the note required')
  await marked(page)
  await expect(activityCard(page)).toContainText('She is still working')
  await expect(async () => {
    const [design, card] = await Promise.all([box(frame(page)), box(activityCard(page))])
    expect(card.x).toBeGreaterThanOrEqual(design.x + design.width)
  }).toPass()
  // The card keeps up, and offers her version as the element would: by a press, never by itself.
  await page.clock.fastForward(8_500)
  await expect(rows).toHaveCount(4)
  await expect(rows.nth(2)).toHaveText('Done: Checking the form still sends')
  await expect(rows.nth(3)).toContainText('B3 is ready. B2 is still the one on screen.')
  await expect(rows.nth(3)).toHaveAttribute('data-state', 'end')
  await expect(rows.nth(3).locator('.vl-mark')).toHaveAttribute('data-kind', 'ready')
  await expect(activityCard(page).locator('[aria-current]')).toHaveCount(0)
  await expect(activityCard(page)).not.toContainText(A_TIME)
  // What can be done with it is in the last row, with what the edit came to.
  await expect(rows.nth(3).getByRole('button', { name: 'Compare' })).toBeVisible()
  await expect(rows.nth(3).getByRole('button', { name: 'View B3' })).toBeVisible()
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  // Both cards share the column: the conversation above, her activity under it.
  await showTalk(page).click()
  await expect(async () => {
    const [talk, did] = await Promise.all([box(talkCard(page)), box(activityCard(page))])
    expect(Math.abs(talk.x - did.x)).toBeLessThan(2)
    expect(did.y).toBeGreaterThanOrEqual(talk.y + talk.height)
  }).toPass()
  // Esc closes the one opened last, then the other; the session goes on.
  await page.keyboard.press('Escape')
  await expect(talkCard(page)).toHaveCount(0)
  await expect(activityCard(page)).toBeVisible()
  // The keyboard was in the conversation and went back to what opened it; it was not in her activity, so it stays.
  await expect(showTalk(page)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(activityCard(page)).toHaveCount(0)
  await expect(strip(page)).toHaveAttribute('data-edit', 'ready')
  await expect(showTalk(page)).toBeFocused()
  await expect(live(page)).toContainText('Live with Sophia')
  // Viewing it is the person's press, from the card too.
  await showActivity(page).click()
  await activityCard(page).getByRole('button', { name: 'View B3' }).click()
  await expect(viewing(page)).toHaveText('You are viewing B3 · approved: none')
  await expect(activityCard(page)).toHaveCount(0)
  await expect(strip(page)).toHaveCount(0)
  await expect(live(page).locator('.vc-state')).toBeFocused()
})

test('her activity is never open by itself: not as an edit starts, not as its version arrives, and a session that starts finds it closed', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await pinHers(page)
  await page.clock.fastForward(6_500)
  await expect(strip(page)).toHaveAttribute('data-edit', 'editing')
  await expect(activityCard(page)).toHaveCount(0)
  await expect(showActivity(page)).toHaveAttribute('aria-expanded', 'false')
  await page.clock.fastForward(3_500)
  await showActivity(page).click()
  await expect(activityCard(page)).toBeVisible()
  // Left open as the session ends, it is the person's card still; the next session starts with the small element.
  await live(page).getByRole('button', { name: 'End' }).click()
  await expect(activityCard(page)).toBeVisible()
  await expect(activityCard(page).locator('.vl-row').last()).toHaveAttribute('data-kind', 'stopped')
  await pill(page).click()
  await sophia(page).getByRole('button', { name: 'Start' }).click()
  await expect(live(page)).toBeVisible()
  await expect(activityCard(page)).toHaveCount(0)
  await expect(strip(page)).toHaveAttribute('data-edit', 'stopped')
  await expect(showActivity(page)).toHaveAttribute('aria-expanded', 'false')
  await expect(showActivity(page).locator('.vl-mark')).toHaveAttribute('data-kind', 'stopped')
})

test('with no comment on the version on screen she starts no edit, and says so', async ({ context }) => {
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(13_000)
  await expect(caption(page)).toContainText(
    'Pin a comment when you want a version made from it. I am not changing anything yet.',
  )
  await expect(strip(page)).toHaveCount(0)
  await expect(voice(page)).not.toHaveAttribute('data-voice', 'work')
  await page.clock.fastForward(13_000)
  await expect(strip(page)).toHaveCount(0)
  await expect(versions(page).getByRole('button')).toHaveCount(2)
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 0 })
})

test('where a version cannot be made, or cannot be read, her element says which in words and nothing changes', async ({
  context,
  browser,
}) => {
  const page = await open(context, 'regen-off')
  await start(page)
  await pinHers(page)
  await page.clock.fastForward(19_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'unavailable')
  await expect(strip(page)).toContainText('Simulated')
  await expect(strip(page)).toContainText('Sophia could not make a version here: none is served')
  await expect(showActivity(page).locator('.vl-mark')).toHaveAttribute('data-kind', 'unavailable')
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  await expect(versions(page).getByRole('button')).toHaveCount(2)
  // The whole of it says the same, after the steps she took.
  await showActivity(page).click()
  await expect(activityCard(page).locator('.vl-row').last()).toContainText(
    'Sophia could not make a version here: none is served',
  )
  await page.keyboard.press('Escape')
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

test('ended while she edits, the layout is as it was with the pins kept, the edit is said to have stopped and her light rests; started again, nothing is proposed or made twice', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await pinHers(page)
  await page.clock.fastForward(6_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'editing')
  await expect(side(page)).toBeHidden()
  await live(page).getByRole('button', { name: 'End' }).click()
  await expect(sophia(page).locator('[data-coop-ended]')).toHaveText(/The session ended at 0:1[2-5]\./)
  await expect(pill(page)).toBeFocused()
  // The stage is as it was before the session: the column is back, with the pin made in it and its marker.
  await expect(live(page)).toHaveCount(0)
  await expect(side(page)).toBeVisible()
  await expect(loop(page).getByRole('heading', { name: 'Brief' })).toBeVisible()
  await expect(loop(page).getByRole('region', { name: 'Tell Sophia' })).toBeVisible()
  await expect(pins(page)).toHaveCount(1)
  await expect(pins(page).first()).toBeVisible()
  await expect(loop(page).locator('.vt-mark[data-pin="1"]')).toBeVisible()
  await expect(versions(page).getByRole('button')).toHaveCount(2)
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  await expect(strip(page)).toHaveAttribute('data-edit', 'stopped')
  await expect(strip(page)).toContainText('Sophia stopped editing when the session ended. No version was made')
  await expect(line(page)).toHaveText('Sophia is here · B2 on screen')
  await expect(light(page)).toHaveAttribute('data-mode', 'rest')
  // What she had done is still one press away, in the column now.
  await showActivity(page).click()
  await expect(activityCard(page)).toContainText('Sophia stopped editing when the session ended')
  await expect(side(page).getByRole('region', { name: 'Sophia’s activity' })).toBeVisible()
  await activityCard(page).getByRole('button', { name: 'Show only the latest step' }).click()
  await expect(showActivity(page)).toBeFocused()
  await strip(page).getByRole('button', { name: 'Dismiss' }).click()
  await expect(strip(page)).toHaveCount(0)
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 0 })

  // The recording goes on from where it stopped: her proposal is not made again, and no second edit starts.
  await start(page)
  await expect(live(page).locator('[data-clock]')).toHaveText(/^0:0[0-3]$/)
  await expect(turn(page)).toHaveText('Sophia is listening.')
  await page.clock.fastForward(20_000)
  await expect(live(page).locator('[data-clock]')).toHaveText(/^0:2[0-6]$/)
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
  // The last thing she said was at 12 s: 45 s of quiet later the clock stops there. What she does is not said.
  await expect(live(page)).toContainText('Paused after 45 s of quiet')
  await expect(live(page).locator('[data-clock]')).toHaveText('0:57')
  await expect(voice(page)).toHaveAttribute('data-voice', 'rest')
  await page.clock.fastForward(300_000)
  await expect(live(page).locator('[data-clock]')).toHaveText('0:57')
  // Paused, the stage stays in focus with the last turn: only time stands still.
  await expect(side(page)).toBeHidden()
  await expect(turn(page)).toHaveCount(1)
  await live(page).getByRole('button', { name: 'Resume' }).click()
  await page.clock.fastForward(18_000)
  await expect(live(page)).toContainText('Live with Sophia')
  await expect(caption(page)).toContainText('Still here. Anything else on this version?')
})

test('the budget ends the session in words, and End keeps the pins and the versions', async ({ context }) => {
  const page = await open(context, 'coop-short')
  await pill(page).click()
  await sophia(page).getByRole('button', { name: 'Start' }).click()
  await pinHers(page)
  await page.clock.fastForward(40_000)
  await expect(sophia(page).locator('[data-coop-ended]')).toHaveText(
    'The session reached its 30 seconds and ended. Your pins and versions are kept.',
  )
  await expect(live(page)).toHaveCount(0)
  await expect(side(page)).toBeVisible()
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

test('«Tell Sophia» does not load the page again over a comment being written or a proposal waiting, and is not on the stage while a session is live', async ({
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
  // A session under way would end with it: while one is live the way to the chat is not on the stage at all.
  await start(page)
  await expect(tell).toBeHidden()
  await expect(live(page)).toBeVisible()
  // Her proposal waits for a yes or a no, and would be gone. Ended, it stands in her card, and the words typed
  // before the session are still there.
  await page.clock.fastForward(6_500)
  await live(page).getByRole('button', { name: 'End' }).click()
  await expect(sophia(page).locator('[data-proposal]')).toBeVisible()
  await expect(pending(page)).toHaveCount(1)
  await expect(words).toHaveValue('A thought about the summary')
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

test('no price is on the page in any state of a session: at rest, on the terms, live, with the cards open, and ended', async ({
  context,
}) => {
  const page = await open(context)
  const clean = async () => {
    await expect(loop(page)).not.toContainText(PRICE)
    await expect(loop(page)).not.toContainText(/\d\s?(USD|EUR|GBP|credits?)\b/i)
  }
  await clean()
  await pill(page).click()
  await expect(sophia(page).locator('[data-coop-credit]')).toHaveText(
    'Live mode uses credit faster. A page with the details is coming.',
  )
  await clean()
  await sophia(page).getByRole('button', { name: 'Start' }).click()
  await pinHers(page)
  await clean()
  await page.clock.fastForward(18_500)
  await expect(strip(page)).toHaveAttribute('data-edit', 'ready')
  await clean()
  await showTalk(page).click()
  await showActivity(page).click()
  await expect(activityCard(page)).toBeVisible()
  await clean()
  await live(page).getByRole('button', { name: 'Pause' }).click()
  await clean()
  await live(page).getByRole('button', { name: 'End' }).click()
  await expect(sophia(page).locator('[data-coop-ended]')).toBeVisible()
  await clean()
})

/** The animation an element, or one of its pseudo-elements, runs. */
const names = (part: Locator, pseudo: string | null = null) =>
  part.evaluate((el, which) => getComputedStyle(el, which).animationName, pseudo)

test('with reduced motion the stage changes by opacity alone, and no ring turns around her light', async ({
  browser,
}) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await open(context)
  await start(page)
  expect(await names(live(page))).toBe('vs-fade')
  expect(await names(loop(page).locator('.vt-stage'))).toBe('vs-fade')
  expect(await names(voice(page), '::before')).toBe('none')
  await pinHers(page)
  await page.clock.fastForward(7_000)
  expect(await names(strip(page))).toBe('vs-fade')
  expect(await names(voice(page), '::before')).toBe('none')
  await showActivity(page).click()
  expect(await names(activityCard(page))).toBe('vs-fade')
  await context.close()
})

/** The whole conversation on a phone: a sheet over the lower part of the stage, as wide as it, above her bar. */
async function talkSheet(page: Page): Promise<void> {
  await showTalk(page).click()
  await expect(talkCard(page).getByRole('heading', { name: 'Conversation' })).toBeFocused()
  await expect(async () => {
    const [sheet, bar, whole, corner] = await Promise.all([
      box(sheetOf(page)),
      box(live(page)),
      box(loop(page)),
      box(page.locator('.stage-corner').first()),
    ])
    expect(sheet.x).toBeGreaterThanOrEqual(0)
    expect(sheet.x + sheet.width).toBeLessThanOrEqual(390)
    expect(sheet.width).toBeGreaterThan(330)
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(bar.y)
    // Over the lower part: the version bar and its line stay in view above it.
    expect(sheet.y).toBeGreaterThan(whole.y + whole.height * 0.2)
    expect(sheet.y).toBeGreaterThanOrEqual((await box(viewing(page))).y + 20)
    expect(bar.y + bar.height).toBeLessThanOrEqual(corner.y)
  }).toPass()
  await expect(talkCard(page).locator('[data-proposal]')).toBeVisible()
  await talkCard(page).getByRole('button', { name: 'Pin it' }).click()
  await expect(pins(page)).toHaveCount(1)
  await talkCard(page).getByRole('button', { name: 'Show only the last turn' }).click()
  await expect(talkCard(page)).toHaveCount(0)
}

/** Her work on a phone, and its sheet. */
async function activitySheet(page: Page): Promise<void> {
  await page.clock.fastForward(7_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'editing')
  const chip = await box(strip(page))
  expect(chip.x >= 0 && chip.x + chip.width <= 390).toBe(true)
  await showActivity(page).click()
  await expect(activityCard(page)).toBeVisible()
  await expect(async () => {
    const [sheet, bar] = await Promise.all([box(sheetOf(page)), box(live(page))])
    expect(sheet.x >= 0 && sheet.x + sheet.width <= 390).toBe(true)
    expect(sheet.y + sheet.height).toBeLessThanOrEqual(bar.y)
  }).toPass()
  await page.keyboard.press('Escape')
  await expect(activityCard(page)).toHaveCount(0)
}

test('@phone at 390 px the live stage fits: nothing runs past the edge or onto the dock and the room’s corner, her controls can be pressed, and a card opens as a sheet over the lower stage', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await open(context)
  await start(page)
  await expect(side(page)).toBeHidden()
  await page.clock.fastForward(6_500)
  await expect(async () => {
    const [bar, design, dock, corner] = await Promise.all([
      box(live(page)),
      box(frame(page)),
      box(page.locator('.dock').first()),
      box(page.locator('.stage-corner').first()),
    ])
    for (const part of [bar, design, await box(proposal(page)), await box(live(page).locator('.vl-voice'))]) {
      expect(part.x).toBeGreaterThanOrEqual(0)
      expect(part.x + part.width).toBeLessThanOrEqual(390)
    }
    // Sophia ends above the room's corner and its dock: nothing of hers lies on either.
    expect(bar.y + bar.height).toBeLessThanOrEqual(Math.min(dock.y, corner.y))
  }).toPass()
  await expect(pending(page)).toBeVisible()
  await expect(live(page).locator('.light')).toBeVisible()
  await talkSheet(page)
  await activitySheet(page)
  // Her controls are pressed as a finger would: by the element under the point.
  await live(page).getByRole('button', { name: 'Pause' }).click()
  await expect(live(page)).toContainText('Paused')
  await live(page).getByRole('button', { name: 'Resume' }).click()
  await expect(live(page)).toContainText('Live with Sophia')
  await live(page).getByRole('button', { name: 'End' }).click()
  await expect(live(page)).toHaveCount(0)
  await expect(side(page)).toBeVisible()
  await expect(pins(page)).toHaveCount(1)
  await context.close()
})

// The two modes of a live session: by voice (her light the focus, her words coming in under it, no box) and by text
// (a box where her light was, her light small beside it as the way back). The session is the same in both.
const typeInstead = (page: Page) => live(page).getByRole('button', { name: 'Type instead' })
const toVoice = (page: Page) => live(page).getByRole('button', { name: 'Activate voice mode' })
const message = (page: Page) => live(page).getByRole('textbox', { name: 'Message Sophia' })
const orb = (page: Page) => live(page).locator('.vl-voice')
const saidWords = (page: Page) => turn(page).locator('[data-word][data-on="true"]')
const allWords = (page: Page) => turn(page).locator('[data-word]')
const gone = (page: Page) => live(page).locator('[data-gone]')
const FIRST_LINE = 'I can see B2 and your comments. Tell me what you would change.'
/** The page's clock stopped where it is: from here time passes only as the test runs it. */
async function hold(page: Page): Promise<void> {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 100)
}
const middle = (b: { x: number; width: number }): number => b.x + b.width / 2

/** How far past her light its widest ring reaches: the ring's own inset, at the largest size its animation gives it. */
const ringReach = (page: Page) =>
  orb(page).evaluate((el) => {
    const inset = -Number.parseFloat(getComputedStyle(el, '::before').top)
    const scales = el
      .getAnimations({ subtree: true })
      .flatMap((a) => (a.effect instanceof KeyframeEffect ? a.effect.getKeyframes() : []))
      .map((key) => /scale\(([\d.]+)\)/.exec(String(key.transform))?.[1])
      .flatMap((scale) => (scale ? [Number(scale)] : []))
    const most = Math.max(...scales)
    const half = el.getBoundingClientRect().width / 2
    return { rings: scales.length, reach: (half + inset) * most - half }
  })

test('a session starts by voice: her light is the bar’s centre and larger than anything beside it, whole inside the bar with its ring, her words are a centred block right under it, and there is no box to type in', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await expect(live(page)).toHaveAttribute('data-mode', 'voice')
  await expect(live(page).getByRole('textbox')).toHaveCount(0)
  await expect(orb(page)).toHaveAttribute('data-size', 'large')
  await expect(orb(page).locator('.light')).toBeVisible()
  // Her light with its ring at its widest is inside the bar, with air to spare above and at the sides.
  await expect(orb(page)).toHaveAttribute('data-voice', 'listen')
  await expect(async () => {
    const [bar, glow, ring] = await Promise.all([box(live(page)), box(orb(page)), ringReach(page)])
    expect(ring.rings).toBeGreaterThan(0)
    expect(ring.reach).toBeGreaterThan(4)
    expect(glow.y - ring.reach).toBeGreaterThanOrEqual(bar.y)
    expect(glow.y + glow.height + ring.reach).toBeLessThanOrEqual(bar.y + bar.height)
    expect(glow.x - ring.reach).toBeGreaterThan(bar.x)
  }).toPass()
  await page.clock.runFor(1_250)
  // Mid-stream: the block is as wide as the whole turn already, centred under her light, and stays where it is.
  await expect(turn(page)).toHaveAttribute('data-saying', 'true')
  const early = await box(turn(page))
  await expect(async () => {
    const [bar, glow, words, type] = await Promise.all([
      box(live(page)),
      box(orb(page)),
      box(turn(page)),
      box(typeInstead(page)),
    ])
    // The light is 56 px so that it and its ring fit in the bar without the bar taking more of the design's height.
    expect(glow.width).toBeGreaterThanOrEqual(56)
    expect(glow.width).toBeGreaterThan(type.width * 1.7)
    expect(Math.abs(middle(glow) - middle(bar))).toBeLessThan(2)
    expect(words.y).toBeGreaterThanOrEqual(glow.y + glow.height - 1)
    expect(words.y - (glow.y + glow.height)).toBeLessThan(12)
    expect(Math.abs(middle(words) - middle(glow))).toBeLessThan(3)
    expect(words.y + words.height).toBeLessThanOrEqual(bar.y + bar.height)
  }).toPass()
  await page.clock.runFor(2_000)
  await expect(turn(page)).toHaveAttribute('data-saying', 'false')
  await expect(turn(page)).toContainText(FIRST_LINE)
  const whole = await box(turn(page))
  expect(Math.abs(whole.x - early.x)).toBeLessThan(1)
  expect(Math.abs(whole.width - early.width)).toBeLessThan(1)
  // Beside her, quieter: the way to the whole talk, the way to type, that it is simulated, the time, Pause and End.
  await expect(showTalk(page)).toBeVisible()
  await expect(typeInstead(page)).toBeVisible()
  await expect(live(page).locator('.vt-tag')).toHaveText('Simulated')
  await expect(live(page).locator('[data-clock]')).toHaveText(/^0:0\d$/)
  await expect(live(page).getByRole('button', { name: 'Pause' })).toBeVisible()
  await expect(live(page).getByRole('button', { name: 'End' })).toBeVisible()
  // The way to type says what it is to the pointer and to the keyboard.
  await expect(live(page).locator('#vl-tip-type')).toBeHidden()
  await typeInstead(page).hover()
  await expect(live(page).locator('#vl-tip-type')).toBeVisible()
  await expect(live(page).locator('#vl-tip-type')).toHaveText('Type instead')
})

test('by voice her words come in on the session clock, the whole turn is read out once at its first word, and the turn before fades as the next takes its place', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await listen(page)
  await hold(page)
  await page.clock.runFor(1_400)
  // Mid-line: some of her words are seen and some are not yet, while the whole line is already the turn that is read.
  await expect(turn(page)).toHaveAttribute('data-who', 'sophia')
  await expect(turn(page)).toHaveAttribute('data-saying', 'true')
  await expect(allWords(page)).toHaveCount(13)
  const early = await saidWords(page).count()
  expect(early).toBeLessThan(13)
  await expect(caption(page)).toContainText(FIRST_LINE)
  expect(await heard(page)).toEqual([`Sophia: ${FIRST_LINE}`])
  await page.clock.runFor(500)
  const later = await saidWords(page).count()
  expect(later).toBeGreaterThan(early)
  expect(later).toBeLessThan(13)
  // Paused mid-line, the words stop where the clock stops.
  await live(page).getByRole('button', { name: 'Pause' }).click()
  await page.clock.runFor(2_000)
  expect(await saidWords(page).count()).toBeLessThan(13)
  await live(page).getByRole('button', { name: 'Resume' }).click()
  await page.clock.runFor(1_000)
  await expect(saidWords(page)).toHaveCount(13)
  await expect(turn(page)).toHaveAttribute('data-saying', 'false')
  await expect(turn(page)).toContainText(FIRST_LINE)
  // Said word by word, paused and resumed, it was read out once: nothing was read as its words came in.
  expect(await heard(page)).toEqual([`Sophia: ${FIRST_LINE}`])
  expect(await faded(page)).toEqual([])
  // What the person says in the recording takes its place, whole; the turn before was drawn fading, and is gone.
  await page.clock.runFor(1_250)
  await expect(turn(page)).toHaveAttribute('data-who', 'you')
  await expect(turn(page)).toHaveAttribute('data-saying', 'false')
  await expect(turn(page)).not.toContainText('I can see B2')
  expect(await faded(page)).toEqual([FIRST_LINE])
  await expect(gone(page)).toHaveCount(0)
  await expect(live(page).locator('.vl-turn')).toHaveCount(1)
  // Her next line streams in its turn, and at rest it is the only one there.
  await page.clock.runFor(2_500)
  await expect(turn(page)).toHaveAttribute('data-who', 'sophia')
  await expect(turn(page)).toHaveAttribute('data-saying', 'true')
  await expect(caption(page)).toContainText('You said the note should be required. Pin it here?')
  await page.clock.runFor(1_500)
  await expect(turn(page)).toHaveAttribute('data-saying', 'false')
  await expect(turn(page)).not.toContainText('before anyone can send')
  expect(await faded(page)).toEqual([FIRST_LINE, 'The note should be required before anyone can send.'])
  await expect(gone(page)).toHaveCount(0)
  await expect(live(page).locator('.vl-turn')).toHaveCount(1)
  expect(await heard(page)).toHaveLength(3)
  // The whole conversation is one press away, as a card beside the design.
  await showTalk(page).click()
  await expect(talkCard(page).locator('.vl-said-turn')).toHaveCount(3)
})

/** Her small light's tip in text mode: not there until the pointer is over it, or the keyboard is on it. */
async function voiceTip(page: Page): Promise<void> {
  const tip = live(page).locator('#vl-tip-voice')
  await expect(tip).toBeHidden()
  await toVoice(page).hover()
  await expect(tip).toBeVisible()
  await expect(tip).toHaveText('Click to activate voice mode')
  // It lies on nothing that matters: not her turn, not what she proposes, not the box or its note.
  const over = await box(tip)
  for (const part of [
    turn(page),
    proposal(page),
    message(page),
    live(page).locator('.vl-type-note'),
    live(page).locator('.vl-now'),
  ]) {
    const b = await box(part)
    const apart =
      over.x + over.width <= b.x || b.x + b.width <= over.x || over.y + over.height <= b.y || b.y + b.height <= over.y
    expect(apart).toBe(true)
  }
  await page.mouse.move(2, 2)
  await expect(tip).toBeHidden()
  await page.keyboard.press('Shift+Tab')
  await expect(toVoice(page)).toBeFocused()
  await expect(tip).toBeVisible()
  await expect(toVoice(page)).toHaveAttribute('aria-describedby', 'vl-tip-voice')
}

test('«Type instead» puts a focused box where her light was and her light small beside it, with its tip on hover and on keyboard focus; the light is the way back to voice, and the session never breaks', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await hold(page)
  await page.clock.runFor(7_000)
  const before = await live(page).locator('[data-clock]').innerText()
  await typeInstead(page).click()
  await expect(live(page)).toHaveAttribute('data-mode', 'text')
  await expect(message(page)).toBeFocused()
  await expect(typeInstead(page)).toHaveCount(0)
  await expect(orb(page)).toHaveAttribute('data-size', 'small')
  // Above the box, only the last turn, with the same way to the whole talk; her proposal is still hers to confirm.
  await expect(turn(page)).toHaveCount(1)
  await expect(turn(page)).toContainText('You said the note should be required. Pin it here?')
  await expect(showTalk(page)).toBeVisible()
  await expect(proposal(page)).toHaveCount(1)
  await expect(live(page).locator('.vl-type-note')).toHaveText('Simulated: your message stays on this page')
  await expect(async () => {
    const [bar, field, small, said] = await Promise.all([
      box(live(page)),
      box(message(page)),
      box(toVoice(page)),
      box(turn(page)),
    ])
    expect(small.width).toBeLessThanOrEqual(44)
    expect(small.x + small.width).toBeLessThanOrEqual(field.x)
    expect(Math.abs(middle(field) - middle(bar))).toBeLessThan(40)
    expect(field.width).toBeGreaterThan(small.width * 6)
    expect(said.y + said.height).toBeLessThanOrEqual(field.y)
  }).toPass()
  await voiceTip(page)
  // Enter on her light goes back to voice: the keyboard lands on the way to type, and nothing of the session moved.
  await page.keyboard.press('Enter')
  await expect(live(page)).toHaveAttribute('data-mode', 'voice')
  await expect(typeInstead(page)).toBeFocused()
  await expect(live(page).getByRole('textbox')).toHaveCount(0)
  await expect(live(page)).toHaveAttribute('data-phase', 'live')
  await expect(live(page).locator('[data-clock]')).toHaveText(before)
  await expect(turn(page)).toContainText('You said the note should be required. Pin it here?')
  await expect(proposal(page)).toHaveCount(1)
  // The clock goes on from where it was, and Space and a click do what Enter did.
  await page.clock.runFor(2_000)
  await expect(live(page).locator('[data-clock]')).not.toHaveText(before)
  await expect(live(page).locator('[data-clock]')).toHaveText(/^0:(0[89]|1[01])$/)
  await page.keyboard.press('Enter')
  await expect(message(page)).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Space')
  await expect(live(page)).toHaveAttribute('data-mode', 'voice')
  await typeInstead(page).click()
  await toVoice(page).click()
  await expect(live(page)).toHaveAttribute('data-mode', 'voice')
  await showTalk(page).click()
  await expect(talkCard(page).locator('.vl-said-turn')).toHaveCount(3)
})

/** From now on, everything this page sends over the network by script, whatever the means: the list fills as it does. */
function sentFrom(page: Page): string[] {
  const sent: string[] = []
  page.on('request', (request) => {
    if (['fetch', 'xhr', 'ping', 'eventsource', 'websocket'].includes(request.resourceType()))
      sent.push(`${request.method()} ${request.url()}`)
  })
  page.on('websocket', (socket) => sent.push(`websocket ${socket.url()}`))
  return sent
}
/** Everything this page keeps in the browser's two stores, as one string. */
const keptInBrowser = (page: Page) =>
  page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]))

test('a typed message is the person’s turn on this page and the recording answers with its next recorded answer; nothing is sent or written anywhere', async ({
  context,
}) => {
  const page = await open(context)
  const before = await written(page)
  await start(page)
  await hold(page)
  await page.clock.runFor(7_000)
  await typeInstead(page).click()
  const asked = (await requests(page)).length
  // From here on: anything this page sends over the network by any means, and everything it keeps in the browser.
  const sent = sentFrom(page)
  const stored = await keptInBrowser(page)
  await expect(message(page)).toHaveAttribute('maxlength', '4000')
  // Nothing typed sends nothing; Shift+Enter is a new line.
  await page.keyboard.press('Enter')
  await expect(turn(page)).toHaveAttribute('data-who', 'sophia')
  await expect(live(page).getByRole('button', { name: 'Send' })).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.type('Could the button')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('be a little larger?')
  await expect(message(page)).toHaveValue('Could the button\nbe a little larger?')
  await expect(turn(page)).toHaveAttribute('data-who', 'sophia')
  await page.keyboard.press('Enter')
  await expect(message(page)).toHaveValue('')
  await expect(message(page)).toBeFocused()
  await expect(turn(page)).toHaveAttribute('data-who', 'you')
  await expect(turn(page).locator('.vl-who')).toHaveText('You')
  await expect(turn(page)).toContainText('Could the button be a little larger?')
  // The recording answers as text, a moment later.
  await page.clock.runFor(1_500)
  await expect(turn(page)).toHaveAttribute('data-who', 'sophia')
  await expect(turn(page)).toHaveText(
    'Sophia I have that. This session is a recording, so I am not acting on what you type yet.',
  )
  // By the Send control too; then the recording has one answer left, and then says it has none.
  await message(page).fill('And the same again.')
  await live(page).getByRole('button', { name: 'Send' }).click()
  await page.clock.runFor(1_500)
  await expect(turn(page)).toContainText('Noted. Pin it on the design if you want it kept as a comment.')
  await page.clock.runFor(3_000)
  await message(page).fill('And the same again.')
  await page.keyboard.press('Enter')
  await message(page).fill('And the same again.')
  await page.keyboard.press('Enter')
  await page.clock.runFor(1_500)
  await expect(turn(page)).toContainText('This recording has no more answers.')
  // The whole of it is in the conversation, what was typed twice there twice; her proposal still waits.
  await showTalk(page).click()
  await expect(talkCard(page).locator('.vl-said-turn[data-who="you"]')).toHaveCount(5)
  await expect(talkCard(page)).toContainText('Could the button be a little larger?')
  await expect(proposal(page)).toHaveCount(1)
  // No request was made for any of it, through the app's own fetch or past it; nothing was kept in the browser,
  // nothing was written, no version asked for, no microphone, no call.
  expect((await requests(page)).length).toBe(asked)
  expect(sent).toEqual([])
  expect(await keptInBrowser(page)).toBe(stored)
  expect(await written(page)).toEqual(before)
  expect(await studioLog(page)).toEqual({ asked: 0, edits: 0 })
  expect(await micAsked(page)).toBe('[]')
  await expect(pins(page)).toHaveCount(0)
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  await expect(page.getByRole('button', { name: 'Join the room' }).first()).toBeVisible()
  await expect(loop(page)).not.toContainText(PRICE)
})

/** Esc with her activity open, from the box and from the card, and with nothing open. */
async function escWhileTyping(page: Page): Promise<void> {
  // A card closed by Esc while the person types leaves them typing: the keyboard stays in the box, with what is in it.
  await showActivity(page).click()
  await expect(activityCard(page).getByRole('heading')).toBeFocused()
  await message(page).click()
  await page.keyboard.type('Half a thou')
  await page.keyboard.press('Escape')
  await expect(activityCard(page)).toHaveCount(0)
  await expect(message(page)).toBeFocused()
  await page.keyboard.type('ght')
  await expect(message(page)).toHaveValue('Half a thought')
  // With no card open Esc does nothing: not to the mode, the session, the box or what is in it.
  await page.keyboard.press('Escape')
  await expect(live(page)).toHaveAttribute('data-mode', 'text')
  await expect(live(page)).toHaveAttribute('data-phase', 'live')
  await expect(message(page)).toBeFocused()
  await expect(message(page)).toHaveValue('Half a thought')
  // From inside the card, Esc gives the keyboard back to what opened it.
  await showActivity(page).click()
  await expect(activityCard(page).getByRole('heading')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(showActivity(page)).toBeFocused()
}

test('changing mode changes nothing of the session: the version on screen, her proposal and the step she is on are the same in both, what is in the box waits there, Esc closes a card without taking the keyboard from the box and does nothing else, and a pause stays a pause', async ({
  context,
}) => {
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(6_500)
  await typeInstead(page).click()
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  await expect(pending(page)).toBeVisible()
  // Her proposal is confirmed from text mode as from voice.
  await proposal(page).getByRole('button', { name: 'Pin it' }).click()
  await expect(pins(page)).toHaveCount(1)
  // Her work shows as the same small element, and opens as the same card.
  await page.clock.fastForward(7_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'editing')
  await hold(page)
  const doing = await step(page).innerText()
  expect(doing).not.toBe('')
  await escWhileTyping(page)
  // By voice she is on the same step; back by text, what was in the box is as it was left.
  await toVoice(page).click()
  await expect(strip(page)).toHaveAttribute('data-edit', 'editing')
  await expect(step(page)).toHaveText(doing)
  await page.keyboard.press('Escape')
  await expect(live(page)).toHaveAttribute('data-mode', 'voice')
  await expect(live(page)).toHaveAttribute('data-phase', 'live')
  await typeInstead(page).click()
  await expect(message(page)).toHaveValue('Half a thought')
  await expect(step(page)).toHaveText(doing)
  await toVoice(page).click()
  // Paused, it stays paused through a change of mode and back, at the same time.
  await live(page).getByRole('button', { name: 'Pause' }).click()
  const at = await live(page).locator('[data-clock]').innerText()
  await typeInstead(page).click()
  await expect(live(page)).toHaveAttribute('data-phase', 'paused')
  await page.clock.fastForward(3_000)
  await toVoice(page).click()
  await expect(live(page)).toHaveAttribute('data-phase', 'paused')
  await expect(live(page).locator('[data-clock]')).toHaveText(at)
  await expect(viewing(page)).toHaveText('You are viewing B2 · approved: none')
  await expect(pins(page)).toHaveCount(1)
  expect(await micAsked(page)).toBe('[]')
  await expect(page.getByRole('button', { name: 'Join the room' }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Microphone' })).toHaveCount(0)
})

test('with reduced motion her words are there whole as her turn begins, no turn fades out over another, and no word moves', async ({
  browser,
}) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await open(context)
  await start(page)
  await listen(page)
  await hold(page)
  await page.clock.runFor(1_200)
  await expect(turn(page)).toContainText(FIRST_LINE)
  await expect(saidWords(page)).toHaveCount(13)
  await expect(turn(page)).toHaveAttribute('data-saying', 'false')
  expect(
    await saidWords(page)
      .first()
      .evaluate((el) => getComputedStyle(el).transitionDuration),
  ).toBe('0s')
  expect(await names(orb(page), '::before')).toBe('none')
  await page.clock.runFor(2_500)
  await expect(turn(page)).toHaveAttribute('data-who', 'you')
  await page.clock.runFor(2_500)
  await expect(turn(page)).toContainText('You said the note should be required. Pin it here?')
  await expect(saidWords(page)).toHaveCount(await allWords(page).count())
  // Two turns took the place of another, and none was ever drawn fading; each was read out once.
  expect(await faded(page)).toEqual([])
  expect(await heard(page)).toHaveLength(3)
  await expect(gone(page)).toHaveCount(0)
  await typeInstead(page).click()
  await expect(message(page)).toBeFocused()
  expect(await names(orb(page), '::before')).toBe('none')
  await context.close()
})

/** Text mode on a phone: the box across the bar, her small light at its start and Send at its end. */
async function phoneText(page: Page, clear: () => Promise<{ x: number; width: number }>): Promise<void> {
  await typeInstead(page).click()
  await expect(message(page)).toBeFocused()
  await expect(async () => {
    const bar = await clear()
    const [field, small, send] = await Promise.all([
      box(message(page)),
      box(toVoice(page)),
      box(live(page).getByRole('button', { name: 'Send' })),
    ])
    expect(field.width).toBeGreaterThan(230)
    expect(small.x).toBeGreaterThanOrEqual(bar.x)
    expect(small.x + small.width).toBeLessThanOrEqual(field.x)
    expect(field.x + field.width).toBeLessThanOrEqual(send.x)
    expect(send.x + send.width).toBeLessThanOrEqual(bar.x + bar.width)
    expect(small.width).toBeLessThanOrEqual(44)
  }).toPass()
}

test('@phone at 390 px both modes fit: by voice her light is centred with her words under it and the controls in one row, by text the box runs the width with her light small at its start, and nothing lies on the dock or the room’s corner', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(1_500)
  const clear = async () => {
    const [bar, dock, corner] = await Promise.all([
      box(live(page)),
      box(page.locator('.dock').first()),
      box(page.locator('.stage-corner').first()),
    ])
    expect(bar.x).toBeGreaterThanOrEqual(0)
    expect(bar.x + bar.width).toBeLessThanOrEqual(390)
    expect(bar.y + bar.height).toBeLessThanOrEqual(Math.min(dock.y, corner.y))
    return bar
  }
  await expect(async () => {
    const bar = await clear()
    const [glow, words, type, pause, end] = await Promise.all([
      box(orb(page)),
      box(turn(page)),
      box(typeInstead(page)),
      box(live(page).getByRole('button', { name: 'Pause' })),
      box(live(page).getByRole('button', { name: 'End' })),
    ])
    expect(Math.abs(middle(glow) - middle(bar))).toBeLessThan(2)
    expect(words.y).toBeGreaterThanOrEqual(glow.y + glow.height - 1)
    // One row of controls, under the words, each inside the bar.
    for (const part of [type, pause, end]) {
      expect(Math.abs(part.y + part.height / 2 - (pause.y + pause.height / 2))).toBeLessThan(2)
      expect(part.y).toBeGreaterThanOrEqual(words.y + words.height)
      expect(part.x + part.width).toBeLessThanOrEqual(bar.x + bar.width)
    }
    expect(type.x + type.width).toBeLessThanOrEqual(pause.x)
    expect(pause.x + pause.width).toBeLessThanOrEqual(end.x)
  }).toPass()
  await phoneText(page, clear)
  await message(page).fill('Larger, please.')
  await live(page).getByRole('button', { name: 'Send' }).click()
  await expect(turn(page)).toContainText('Larger, please.')
  await clear()
  await toVoice(page).click()
  await expect(live(page)).toHaveAttribute('data-mode', 'voice')
  await clear()
  await context.close()
})

// What the review of the modes found (VP-08): long text, turns that land close together, where the keyboard goes when
// a card closes, a version that lands late, words already shown, the bar's controls on a narrower window, a comment
// being placed as a session starts, and a conversation longer than the page keeps.
const rest = (page: Page) => live(page).getByRole('button', { name: 'The rest is in the conversation' })
const saidTurns = (page: Page) => talkCard(page).locator('.vl-said-turn')
const LONG_WORD = 'W'.repeat(300)
const LONG_TEXT = `${'Make the note required and say why. '.repeat(111)}End.`

/** Nothing on the page runs past its right edge, and the bar is inside the window. */
async function noSideways(page: Page): Promise<void> {
  const [doc, bar, window] = await Promise.all([
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    box(live(page)),
    page.evaluate(() => innerWidth),
  ])
  expect(doc).toBeLessThanOrEqual(0)
  expect(bar.x).toBeGreaterThanOrEqual(0)
  expect(bar.x + bar.width).toBeLessThanOrEqual(window)
}

/** The turn on the stage is cut at three lines, inside the bar, and says where the rest is. */
async function cutAtThree(page: Page): Promise<void> {
  await expect(turn(page)).toHaveAttribute('data-cut', 'true')
  await expect(rest(page)).toBeVisible()
  const [said, bar, lineHeight] = await Promise.all([
    box(turn(page)),
    box(live(page)),
    turn(page).evaluate((el) => Number.parseFloat(getComputedStyle(el).lineHeight)),
  ])
  expect(said.height).toBeLessThanOrEqual(lineHeight * 3 + 1)
  expect(said.height).toBeGreaterThan(lineHeight * 2)
  expect(said.x).toBeGreaterThanOrEqual(bar.x)
  expect(said.x + said.width).toBeLessThanOrEqual(bar.x + bar.width)
}

/** A message of the most the box takes, then one word with no break in it: neither grows the bar past `most`. */
async function longText(page: Page, most: number): Promise<void> {
  await start(page)
  await hold(page)
  await page.clock.runFor(1_500)
  await typeInstead(page).click()
  const short = (await box(live(page))).height
  await expect(message(page)).toHaveAttribute('dir', 'auto')
  expect(LONG_TEXT).toHaveLength(4000)
  await message(page).fill(LONG_TEXT)
  // In the box: it scrolls in itself, and the bar stays under its most.
  expect((await box(message(page))).height).toBeLessThanOrEqual(124)
  expect((await box(live(page))).height).toBeLessThanOrEqual(most)
  await noSideways(page)
  await page.keyboard.press('Enter')
  await expect(message(page)).toHaveValue('')
  await expect(turn(page)).toHaveAttribute('data-who', 'you')
  await expect(turn(page).locator('.vl-words')).toHaveAttribute('dir', 'auto')
  await cutAtThree(page)
  await noSideways(page)
  expect((await box(live(page))).height).toBeLessThanOrEqual(most)
  expect((await box(live(page))).height).toBeLessThan(short + 80)
  // One word with no break in it breaks anywhere: still three lines, still no way to scroll sideways.
  await message(page).fill(LONG_WORD)
  await noSideways(page)
  await page.keyboard.press('Enter')
  await expect(turn(page)).toContainText('WWWW')
  await cutAtThree(page)
  await noSideways(page)
  expect((await box(live(page))).height).toBeLessThanOrEqual(most)
  // By voice it is cut the same way.
  await toVoice(page).click()
  await cutAtThree(page)
  await noSideways(page)
  // The line under it opens the conversation, where both are whole, wrapped inside the card.
  await rest(page).click()
  await expect(talkCard(page)).toBeVisible()
  await expect(saidTurns(page).filter({ hasText: 'End.' })).toHaveCount(1)
  await expect(saidTurns(page).last()).toContainText(LONG_WORD)
  await expect(saidTurns(page).last().locator('[dir="auto"]')).toHaveText(LONG_WORD)
  const wide = await talkCard(page)
    .locator('.vl-scroll')
    .evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(wide).toBeLessThanOrEqual(0)
  await noSideways(page)
}

test('a 4,000 character message and a word with no break in it stay three lines on the stage, say where the rest is, never widen the page or grow the bar past its most, and are whole in the conversation', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await longText(await open(context), 300)
  await context.close()
})

test('@phone at 390 px a 4,000 character message and a word with no break in it stay three lines, say where the rest is, and never widen the page', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  await longText(await open(context), 380)
  await context.close()
})

/** A session started with the page's clock already stopped: its live time is exactly what the test then runs. */
async function startHeld(page: Page): Promise<void> {
  await hold(page)
  await start(page)
  await expect(live(page).locator('[data-clock]')).toHaveText('0:00')
}

/** The session paused and resumed 1.1 s in, so that its steps fall between the recording's moments. */
async function offBeat(page: Page): Promise<void> {
  await startHeld(page)
  await listen(page)
  await page.clock.runFor(1_100)
  await live(page).getByRole('button', { name: 'Pause' }).click()
  await live(page).getByRole('button', { name: 'Resume' }).click()
}

test('a line of hers that falls due in the same step as a typed message is not lost: both are read out and both are in the conversation, hers first', async ({
  context,
}) => {
  const page = await open(context)
  await offBeat(page)
  await typeInstead(page).click()
  await message(page).fill('Wait, one thing.')
  // Counted to 5.85 s; the clock stands at 6.0 s, where her next line is due, and nothing has counted it yet.
  await page.clock.runFor(4_900)
  await expect(turn(page)).toContainText('The note should be required before anyone can send.')
  await page.keyboard.press('Enter')
  await expect(turn(page)).toHaveAttribute('data-who', 'you')
  await expect(turn(page)).toContainText('Wait, one thing.')
  expect((await heard(page)).slice(-2)).toEqual([
    'Sophia: You said the note should be required. Pin it here?',
    'You: Wait, one thing.',
  ])
  await expect(proposal(page)).toHaveCount(1)
  await showTalk(page).click()
  await expect(saidTurns(page)).toHaveText([
    /I can see B2 and your comments/,
    /The note should be required before anyone can send/,
    /You said the note should be required\. Pin it here\?/,
    /Wait, one thing\./,
  ])
})

test('the recording’s answer never cuts a line she is still saying: it waits for her last word, by voice and by text alike', async ({
  context,
}) => {
  const page = await open(context)
  await startHeld(page)
  await listen(page)
  await page.clock.runFor(5_500)
  await typeInstead(page).click()
  await message(page).fill('Could it be larger?')
  await page.keyboard.press('Enter')
  await toVoice(page).click()
  // Her recorded line begins at 6.0 s and takes until 7.33 s; the answer to what was typed was due at 6.4 s.
  await page.clock.runFor(1_250)
  await expect(turn(page)).toContainText('You said the note should be required. Pin it here?')
  await expect(turn(page)).toHaveAttribute('data-saying', 'true')
  await page.clock.runFor(500)
  await expect(turn(page)).toContainText('You said the note should be required. Pin it here?')
  await expect(saidWords(page)).toHaveCount(9)
  await expect(allWords(page)).toHaveCount(10)
  // Then the answer, from before its own first word: her line was said to its end, at 7.33 s.
  await page.clock.runFor(250)
  await expect(saidWords(page)).toHaveCount(0)
  await expect(turn(page)).toContainText('I have that. This session is a recording')
  await expect(turn(page)).toHaveAttribute('data-saying', 'true')
  expect((await heard(page)).slice(-3)).toEqual([
    'You: Could it be larger?',
    'Sophia: You said the note should be required. Pin it here?',
    'Sophia: I have that. This session is a recording, so I am not acting on what you type yet.',
  ])
  await showTalk(page).click()
  await expect(saidTurns(page).last().locator('.vl-who')).toHaveText('Sophia · 0:07')
})

test('in the conversation the recording’s «You» lines are marked simulated and typed ones are not, and the note says which is which', async ({
  context,
}) => {
  const page = await open(context)
  await startHeld(page)
  await page.clock.runFor(4_000)
  await typeInstead(page).click()
  await message(page).fill('This one is mine.')
  await page.keyboard.press('Enter')
  await showTalk(page).click()
  const yours = talkCard(page).locator('.vl-said-turn[data-who="you"]')
  await expect(yours).toHaveCount(2)
  await expect(yours.nth(0).locator('.vl-who')).toHaveText('You · simulated · 0:03')
  await expect(yours.nth(0)).toHaveAttribute('data-typed', 'false')
  await expect(yours.nth(1).locator('.vl-who')).toHaveText('You · 0:04')
  await expect(yours.nth(1)).toHaveAttribute('data-typed', 'true')
  const note = talkCard(page).locator('[data-mic-note]')
  await expect(note).toContainText('Lines marked simulated are the recording’s.')
  await expect(note).toContainText('What you type is yours: it stays on this page and is sent nowhere.')
  await expect(talkCard(page)).not.toContainText('What you say here is part of the recording')
})

/** The times in the conversation, in seconds, in the order the turns stand. */
async function stamps(page: Page): Promise<number[]> {
  const whos = await saidTurns(page).locator('.vl-who').allInnerTexts()
  return whos.map((who) => {
    const [, m = '', s = ''] = /(\d+):(\d\d)$/.exec(who) ?? []
    return Number(m) * 60 + Number(s)
  })
}

test('her line about a version that is read late is placed when it lands: it never stands before a turn said meanwhile, nor carries an earlier time', async ({
  context,
}) => {
  // It plays 27 s of the session's clock frame by frame: about as long in real time on a small machine.
  test.slow()
  const page = await open(context, 'edit-slow')
  await startHeld(page)
  await page.clock.runFor(6_500)
  await proposal(page).getByRole('button', { name: 'Pin it' }).click()
  await expect(pins(page)).toHaveCount(1)
  // Her version is due at 24 s and takes two more to be read: the person types in between, and is answered.
  await page.clock.runFor(18_000)
  await expect(strip(page)).toHaveAttribute('data-edit', 'editing')
  await typeInstead(page).click()
  await message(page).fill('Is it done?')
  await page.keyboard.press('Enter')
  await page.clock.runFor(1_000)
  await expect(turn(page)).toContainText('I have that. This session is a recording')
  await expect(strip(page)).toHaveAttribute('data-edit', 'editing')
  // It lands at 26 s, while she is still saying her answer: her line about it waits for that answer's last word.
  await page.clock.runFor(1_500)
  await expect(strip(page)).toHaveAttribute('data-edit', 'ready')
  await expect(turn(page)).toContainText('I have that. This session is a recording')
  await page.clock.runFor(1_000)
  await expect(turn(page)).toContainText('B3 is ready when you want it')
  await showTalk(page).click()
  await expect(saidTurns(page).last()).toContainText('B3 is ready when you want it')
  await expect(saidTurns(page).nth(-2)).toContainText('I have that.')
  await expect(saidTurns(page).nth(-3)).toContainText('Is it done?')
  const times = await stamps(page)
  expect(times.length).toBeGreaterThan(5)
  expect(times.every((time, n) => n === 0 || time >= (times[n - 1] ?? 0))).toBe(true)
  expect(times.at(-1)).toBe(27)
})

test('going back to voice never hides words already shown: a line seen whole by text stays whole', async ({
  context,
}) => {
  const page = await open(context)
  await startHeld(page)
  await typeInstead(page).click()
  await page.clock.runFor(1_100)
  await expect(turn(page)).toContainText(FIRST_LINE)
  await expect(saidWords(page)).toHaveCount(13)
  await toVoice(page).click()
  await expect(live(page)).toHaveAttribute('data-mode', 'voice')
  await expect(saidWords(page)).toHaveCount(13)
  await expect(turn(page)).toHaveAttribute('data-saying', 'false')
  // And the line after it streams as any line does by voice.
  await page.clock.runFor(5_000)
  await expect(turn(page)).toContainText('You said the note should be required. Pin it here?')
  await expect(turn(page)).toHaveAttribute('data-saying', 'true')
})

/** Each of the bar's controls is whole inside the bar and clear of the focus in its middle; her light is the middle. */
async function controlsHeld(page: Page): Promise<void> {
  await expect(async () => {
    const [bar, centre] = await Promise.all([box(live(page)), box(live(page).locator('.vl-centre'))])
    const parts = await live(page).locator('.vl-ctl > *').all()
    expect(parts.length).toBeGreaterThanOrEqual(3)
    for (const part of parts) {
      const b = await box(part)
      expect(b.x).toBeGreaterThanOrEqual(centre.x + centre.width)
      expect(b.x + b.width).toBeLessThanOrEqual(bar.x + bar.width)
    }
    const now = await box(live(page).locator('.vl-now'))
    expect(now.x + now.width).toBeLessThanOrEqual(centre.x)
    expect(Math.abs(middle(centre) - middle(bar))).toBeLessThan(2)
  }).toPass()
  await noSideways(page)
}

test('at 1024 px wide, and at every width up to 1440, the bar’s controls stay inside it and clear of the focus, by voice, paused and by text', async ({
  browser,
}) => {
  const context = await browser.newContext({ viewport: { width: 1024, height: 800 } })
  const page = await open(context)
  await start(page)
  await page.clock.fastForward(1_500)
  for (const width of [1024, 1100, 1180, 1280, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(live(page)).toHaveAttribute('data-mode', 'voice')
    await controlsHeld(page)
    await live(page).getByRole('button', { name: 'Pause' }).click()
    await expect(live(page).getByRole('button', { name: 'Resume' })).toBeVisible()
    await controlsHeld(page)
    await typeInstead(page).click()
    await controlsHeld(page)
    await expect(message(page)).toBeVisible()
    await toVoice(page).click()
    await live(page).getByRole('button', { name: 'Resume' }).click()
  }
  await context.close()
})

test('Start sets a comment being placed aside: nothing on the design can be picked while the session is live, and after End the comment is there again with its element and its words', async ({
  context,
}) => {
  const page = await open(context)
  await loop(page).getByRole('button', { name: 'Pin a comment' }).click()
  await loop(page).getByRole('button', { name: 'Pin to Note field' }).click()
  await loop(page).getByLabel('Your comment').fill('Make this taller')
  await expect(
    loop(page)
      .getByRole('button', { name: /^Pin to / })
      .first(),
  ).toBeVisible()
  await start(page)
  await expect(loop(page).getByRole('button', { name: /^Pin to / })).toHaveCount(0)
  await expect(loop(page).locator('.vt-over')).toHaveAttribute('data-picking', 'false')
  await page.clock.fastForward(6_500)
  await expect(pending(page)).toBeVisible()
  await expect(pins(page)).toHaveCount(0)
  await live(page).getByRole('button', { name: 'End' }).click()
  await expect(live(page)).toHaveCount(0)
  await expect(loop(page).getByLabel('Your comment')).toHaveValue('Make this taller')
  await expect(loop(page).getByRole('button', { name: 'Pin to Note field' })).toHaveAttribute('aria-pressed', 'true')
  await expect(pins(page)).toHaveCount(0)
})

test('a conversation longer than the page keeps shows the newest 200 turns, each once, and stays on the newest as more come', async ({
  context,
}) => {
  test.slow()
  const page = await open(context)
  await startHeld(page)
  await typeInstead(page).click()
  await showTalk(page).click()
  const send = async (words: string) => {
    await message(page).fill(words)
    await message(page).press('Enter')
  }
  for (let n = 1; n <= 203; n += 1) await send(`Message ${String(n)}`)
  await expect(saidTurns(page)).toHaveCount(200)
  await expect(saidTurns(page).first()).toContainText('Message 4')
  await expect(saidTurns(page).last()).toContainText('Message 203')
  const atEnd = () =>
    talkCard(page)
      .locator('.vl-scroll')
      .evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)
  expect(await atEnd()).toBeLessThan(2)
  // The list is full and keeps its length: the next turn is still the one in view, and no turn is drawn twice.
  await send(`The newest one ${'runs to several lines in the card. '.repeat(12)}`)
  await expect(saidTurns(page)).toHaveCount(200)
  await expect(saidTurns(page).last()).toContainText('The newest one')
  await expect(saidTurns(page).last()).toBeInViewport()
  expect(await atEnd()).toBeLessThan(2)
  await expect(saidTurns(page).filter({ hasText: 'Message 203' })).toHaveCount(1)
  await expect(saidTurns(page).filter({ hasText: /Message 4$/ })).toHaveCount(0)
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
