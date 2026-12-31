import { expect, test, type Locator, type Page } from '@playwright/test'
import { contrastOf, lowContrast } from './contrast.ts'
import { typeSizes } from './type-sizes.ts'

// Personal's fixture page (fixtures/personal.tsx): the Studio's own PersonalSpace over a labelled simulated
// conversation. The "$20" pass (docs/plans/personal-pass.md): speakers marked by Umbral's halves, no bubbles, Home's
// head, rows and line.

const PAGE = '/personal.html'

const sent = (page: Page) => page.evaluate(() => window.personalFixture?.sent ?? [])
const pressed = (page: Page) => page.evaluate(() => window.personalFixture?.pressed ?? [])
const field = (page: Page) => page.locator('#c-input')
const css = (page: Page, selector: string, property: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), property)

test('personal · each speaker’s turn begins with its half of Umbral: hers small and light, yours warm', async ({
  page,
}) => {
  await page.goto(PAGE)
  const firsts = page.locator('.msg.first:not(.typing)')
  const count = await firsts.count()
  expect(count).toBeGreaterThan(3)
  for (let i = 0; i < count; i++) {
    const turn = firsts.nth(i)
    const who = (await turn.getAttribute('class'))?.includes(' me ') ? 'you' : 'sophia'
    await expect(turn.locator('svg.c3-who')).toHaveAttribute('data-who', who)
  }
  await expect(page.locator('.s-dot')).toHaveCount(0)
  // The halves are drawn, never read; each turn still says who speaks.
  expect(await page.locator('svg.c3-who:not([aria-hidden="true"])').count()).toBe(0)
  await expect(page.locator('.msg.me .sr-only').first()).toHaveText('You:')
  await expect(page.locator('.msg.sophia .sr-only').first()).toHaveText('Sophia:')
  // A turn that follows one of its own side carries no mark: they read as one.
  await expect(page.locator('.msg.cont svg.c3-who')).toHaveCount(0)
})

test('personal · no bubbles: both sides start on one column, yours with no box, border or fill', async ({ page }) => {
  await page.goto(PAGE)
  const mine = page.locator('.msg.me .body').first()
  const hers = page.locator('.msg.sophia .body').first()
  expect(await mine.evaluate((b) => getComputedStyle(b).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  expect(await mine.evaluate((b) => getComputedStyle(b).borderTopWidth)).toBe('0px')
  const [a, b] = [await mine.boundingBox(), await hers.boundingBox()]
  expect(Math.abs((a?.x ?? 0) - (b?.x ?? 1))).toBeLessThanOrEqual(1)
  // Your words in your warm colour, hers at full contrast: two voices, not two boxes.
  expect(await mine.evaluate((m) => getComputedStyle(m).color)).not.toBe(
    await hers.evaluate((h) => getComputedStyle(h).color),
  )
})

test('personal · the head is Home’s: a quiet label, and the notes as a count in words', async ({ page }) => {
  await page.goto(PAGE)
  expect(await css(page, '#c-p-h', 'font-family')).toMatch(/Mono/i)
  const toggle = page.getByRole('button', { name: /1 note/ })
  await expect(toggle).toBeVisible()
  // On the head's line, at the far end from its label: neither covers the other.
  const [label, notes] = [await page.locator('#c-p-h').boundingBox(), await toggle.boundingBox()]
  if (!label || !notes) throw new Error('no head')
  expect(notes.x).toBeGreaterThan(label.x + label.width + 24)
  expect(Math.abs(notes.y + notes.height / 2 - (label.y + label.height / 2))).toBeLessThanOrEqual(4)
  expect(notes.width).toBeLessThan(120)
})

test('personal · with no notes yet, the toggle is still there, says so, and opens them', async ({ page }) => {
  await page.goto(`${PAGE}?notes=none`)
  const toggle = page.getByRole('button', { name: /No notes/ })
  await expect(toggle).toBeVisible()
  await toggle.click()
  await expect(page.locator('#c-notes')).toBeVisible()
})

test('personal · nothing said yet: the ways to start are rows, each a sentence and an arrow; one press sends it', async ({
  page,
}) => {
  await page.goto(`${PAGE}?talk=new`)
  const ways = page.getByRole('group', { name: 'Ways to start' }).getByRole('button')
  await expect(ways).toHaveCount(3)
  expect(await css(page, '.c3-starters button', 'border-left-width')).toBe('0px')
  await expect(ways.first().locator('.c3-go')).toHaveText('→')
  const words = (await ways.first().locator('.c3-way').textContent()) ?? ''
  await ways.first().click()
  await expect.poll(() => sent(page)).toEqual([words])
})

test('personal · the field is Home’s line: no box, and its hairline turns violet while you write', async ({ page }) => {
  await page.goto(PAGE)
  const bar = '.ps-composer .message-bar'
  expect(await css(page, bar, 'border-left-width')).toBe('0px')
  expect(await css(page, bar, 'background-color')).toBe('rgba(0, 0, 0, 0)')
  const before = await css(page, bar, 'border-top-color')
  await field(page).focus()
  await expect.poll(() => css(page, bar, 'border-top-color')).not.toBe(before)
  await expect(page.locator('.ps-composer .c3-private')).toHaveAttribute('title', 'Only she hears this')
  await expect(field(page)).toHaveAccessibleDescription('Only she hears this')
})

test('personal · a message goes as before, and Sophia answers under it', async ({ page }) => {
  await page.goto(PAGE)
  await field(page).fill('How do I start the email to Davide?')
  await page.keyboard.press('Enter')
  await expect.poll(() => sent(page)).toEqual(['How do I start the email to Davide?'])
  await expect(page.locator('.msg.sophia .body').last()).toHaveText('I’m here. Tell me more about that.')
})

test('personal · on your turn, Note this and its time show on hover', async ({ page }) => {
  await page.goto(PAGE)
  const mine = page.locator('.msg.me').last()
  await mine.hover()
  await expect.poll(() => mine.locator('.note-this').evaluate((n) => getComputedStyle(n).opacity)).toBe('1')
  await expect.poll(() => mine.locator('.at').evaluate((n) => getComputedStyle(n).opacity)).toBe('1')
  const [at, note] = [await mine.locator('.at').boundingBox(), await mine.locator('.note-this').boundingBox()]
  if (!at || !note) throw new Error('no time or Note this')
  expect(note.x).toBeGreaterThanOrEqual(at.x + at.width + 4)
})

test('personal · Note this opens its form under your turn, on the words’ side', async ({ page }) => {
  await page.goto(PAGE)
  const mine = page.locator('.msg.me').last()
  await mine.hover()
  await mine.locator('.note-this').click()
  const [form, words] = [await page.locator('.c3-noteform').boundingBox(), await mine.locator('.body').boundingBox()]
  if (!form || !words) throw new Error('no form')
  expect(Math.abs(form.x - words.x)).toBeLessThanOrEqual(1)
  // While its form is open, the turn offers no second Note this.
  await expect(mine.locator('.note-this')).toHaveCount(0)
})

test('personal · while she writes, her half breathes; with less motion asked for, it is still', async ({ page }) => {
  const running = () =>
    page
      .locator('.msg.typing svg.c3-who[data-who="sophia"]')
      .evaluate((s) => s.getAnimations().filter((a) => a.playState === 'running').length)
  await page.goto(`${PAGE}?writing=1`)
  expect(await running()).toBeGreaterThan(0)
  // Seen in words too, so it reads as her writing with motion or without.
  await expect(page.locator('.msg.typing .body')).toHaveText('Sophia is writing…')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  expect(await running()).toBe(0)
})

test('personal · her suggestion reads as a line of hers, not a card: keep it or let it go', async ({ page }) => {
  await page.goto(`${PAGE}?suggestion=1`)
  const offer = page.locator('.c3-suggest').first()
  await expect(offer).toContainText('Say the date you can keep, before Thursday')
  expect(await offer.evaluate((o) => getComputedStyle(o).borderTopWidth)).toBe('0px')
  expect(await offer.evaluate((o) => getComputedStyle(o).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  await expect(offer.getByRole('button', { name: 'Keep' })).toBeVisible()
})

test('personal · beside the conversation, the notes are a column on a hairline, not a card', async ({ page }) => {
  await page.goto(`${PAGE}?notes=open`)
  const notes = page.locator('#c-notes')
  await expect(notes).toBeVisible()
  expect(await notes.evaluate((n) => getComputedStyle(n).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
  expect(await notes.evaluate((n) => getComputedStyle(n).boxShadow)).toBe('none')
  expect(await css(page, '#c-notes-h', 'font-family')).toMatch(/Mono/i)
})

test('personal · where the notes can’t sit beside the conversation, they cover what they overlap', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await page.goto(`${PAGE}?notes=open`)
  const [notes, convo] = [await page.locator('#c-notes').boundingBox(), await page.locator('.c3-convo').boundingBox()]
  if (!notes || !convo) throw new Error('no notes or conversation')
  // Here they overlap the conversation's column, so they must not be see-through.
  expect(notes.x).toBeLessThan(convo.x + convo.width)
  expect(await css(page, '#c-notes', 'background-color')).not.toBe('rgba(0, 0, 0, 0)')
})

test('personal · a reply that failed can be asked again', async ({ page }) => {
  await page.goto(`${PAGE}?failed=1`)
  await expect(page.getByRole('button', { name: 'Ask again' })).toBeVisible()
})

test('@phone · personal · every half sits inside the gutter, and nothing goes past the screen', async ({ page }) => {
  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 800 })
    await page.goto(PAGE)
    const halves = await page.locator('svg.c3-who').evaluateAll((all) => all.map((h) => h.getBoundingClientRect().left))
    expect(halves.length).toBeGreaterThan(3)
    for (const left of halves) expect(left, `${String(width)} px`).toBeGreaterThanOrEqual(16)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    expect(await page.locator('.c3-space').evaluate((s) => s.scrollWidth <= s.clientWidth)).toBe(true)
    expect(await page.locator('.msgs').evaluate((m) => m.scrollWidth <= m.clientWidth)).toBe(true)
    // A touch size for the notes toggle.
    const toggle = await page.getByRole('button', { name: /note/ }).boundingBox()
    expect(toggle?.height ?? 0).toBeGreaterThanOrEqual(40)
  }
})

// What would make it worth $20 (docs/plans/personal-twenty.md).

test('$20 · on a new day, how you arrive: three answers under her line; one press sends it, and they go', async ({
  page,
}) => {
  await page.goto(`${PAGE}?arrive=1`)
  const ways = page.getByRole('group', { name: 'How you arrive today' }).getByRole('button')
  await expect(ways).toHaveText(['Light today→', 'Steady→', 'Heavy today→'])
  await ways.nth(2).click()
  await expect.poll(() => sent(page)).toEqual(['Heavy today.'])
  await expect(page.getByRole('group', { name: 'How you arrive today' })).toHaveCount(0)
})

test('$20 · a session about to start leads the ways in: get ready for it with her', async ({ page }) => {
  await page.goto(`${PAGE}?talk=new&ready=1`)
  const first = page.getByRole('group', { name: 'Ways to start' }).getByRole('button').first()
  await expect(first).toContainText('Get ready for Standup · Product launch')
  await expect(first.locator('.c3-way-note')).toHaveText('starts in 10 min')
  await first.click()
  await expect.poll(() => sent(page)).toEqual(['Help me get ready for Standup in Product launch. It starts in 10 min.'])
  await page.goto(`${PAGE}?arrive=1&ready=1`)
  await expect(page.getByRole('group', { name: 'How you arrive today' }).getByRole('button').first()).toContainText(
    'Get ready for Standup',
  )
})

test('$20 · without the API’s parts, nothing of them shows: no memory, no week, no talk', async ({ page }) => {
  await page.goto(`${PAGE}?notes=open`)
  await expect(page.locator('#c-notes')).toBeVisible()
  await expect(page.locator('.c3-memory')).toHaveCount(0)
  await expect(page.locator('.c3-week')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Talk with her' })).toHaveCount(0)
})

test('$20 · what she remembers: each yours to correct or have her forget', async ({ page }) => {
  await page.goto(`${PAGE}?memory=1&notes=open`)
  const memory = page.getByRole('region', { name: 'She remembers' })
  await expect(memory.getByRole('listitem')).toHaveCount(3)
  await expect(memory).toContainText('Nothing here leaves this space.')
  const first = memory.getByRole('listitem').first()
  await first.hover()
  await first.getByRole('button', { name: 'Forget' }).click()
  await expect(memory.getByRole('listitem')).toHaveCount(2)
  // The focus goes on to the next one, never to the page; each button says which memory it acts on.
  const next = memory.getByRole('listitem').first()
  await expect(next.getByRole('button', { name: 'Correct' })).toBeFocused()
  await expect(next.getByRole('button', { name: 'Forget' })).toHaveAccessibleDescription(/hard date early/)
  await next.getByRole('button', { name: 'Correct' }).click()
  await page.keyboard.type('You say a hard date early.')
  await page.keyboard.press('Enter')
  await expect(next).toContainText('You say a hard date early.')
  await expect(next.getByRole('button', { name: 'Correct' })).toBeFocused()
  expect(await pressed(page)).toEqual(['forget m1', 'correct m2 You say a hard date early.'])
})

/** Where across `name` in `row`, at its middle height, a press lands on something else drawn over it; none when it reaches the button everywhere. */
const covered = (row: ReturnType<Page['locator']>, name: string) =>
  row.getByRole('button', { name }).evaluate((b) => {
    const box = b.getBoundingClientRect()
    const y = box.y + box.height / 2
    const off: string[] = []
    for (let x = box.left + 2; x <= box.right - 2; x += 4) {
      const at = document.elementFromPoint(x, y)
      if (at !== b && !b.contains(at))
        off.push(`${String(Math.round(x - box.left))}px: ${at?.textContent ?? 'nothing'}`)
    }
    return off
  })

/** Hovered, and at rest: the day faded out and the actions in, no fade still running. */
async function hoveredAtRest(row: ReturnType<Page['locator']>) {
  await row.hover()
  await expect.poll(() => row.evaluate((r) => r.getAnimations({ subtree: true }).length)).toBe(0)
}

/** On every memory, Correct and Forget take the press all across them; then, pressed at rest, each does what it says. */
async function pressesReach(page: Page) {
  // `memory=old`: the first memory was learned last year, its day said in full, wide enough to reach under Correct too.
  await page.goto(`${PAGE}?memory=old&notes=open`)
  const rows = page.getByRole('region', { name: 'She remembers' }).getByRole('listitem')
  await expect(rows).toHaveCount(3)
  await expect(rows.first()).toContainText(/[A-Z][a-z]{2} \d{1,2}, \d{4}/)
  for (let i = 0; i < 3; i++) {
    const row = rows.nth(i)
    await hoveredAtRest(row)
    for (const name of ['Correct', 'Forget'])
      expect(await covered(row, name), `${name}, memory ${String(i + 1)}`).toEqual([])
  }
  const first = rows.first()
  await hoveredAtRest(first)
  await first.getByRole('button', { name: 'Correct' }).click({ timeout: 5_000 })
  await expect(first.getByRole('textbox', { name: 'What she should remember instead' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(first.getByRole('button', { name: 'Correct' })).toBeFocused()
  await hoveredAtRest(first)
  await first.getByRole('button', { name: 'Forget' }).click({ timeout: 5_000 })
  await expect(rows).toHaveCount(2)
  expect(await pressed(page)).toEqual(['forget m1'])
}

test('$20 · what she remembers: Correct and Forget take the press across them, never the faded day under them', async ({
  page,
}) => {
  await pressesReach(page)
})

test('@phone · $20 · what she remembers: Correct and Forget, on their own line, take the press across them', async ({
  page,
}) => {
  await pressesReach(page)
})

test('$20 · her look back at your week: talk about it, keep it, or not now', async ({ page }) => {
  await page.goto(`${PAGE}?week=1`)
  const week = page.getByRole('region', { name: 'Your week with Sophia' })
  await expect(week).toContainText('Thursday was the heaviest day.')
  await expect(week).toContainText('promises you can keep')
  await week.getByRole('button', { name: 'Talk about it' }).click()
  await expect.poll(() => sent(page)).toEqual(['Let’s talk about my week: the launch, promises you can keep, Davide.'])
  // Talked about, it is put away: her reply is the newest thing, under it, not above it.
  await expect(week).toHaveCount(0)
  await page.goto(`${PAGE}?week=1`)
  await page.getByRole('button', { name: 'Keep as a note' }).click()
  await expect(page.getByRole('region', { name: 'Your week with Sophia' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /2 notes/ })).toBeVisible()
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true)
  await page.goto(`${PAGE}?week=1`)
  await page.getByRole('button', { name: 'Not now' }).click()
  await expect(page.getByRole('region', { name: 'Your week with Sophia' })).toHaveCount(0)
  expect(await pressed(page)).toEqual(['dismiss week'])
})

test('$20 · talking with her: her light, the lines as they’re said, mute; End writes them into the conversation', async ({
  page,
}) => {
  await page.goto(`${PAGE}?voice=1&step=150`)
  await page.getByRole('button', { name: 'Talk with her' }).click()
  const talk = page.getByRole('dialog', { name: 'Talking with Sophia' })
  await expect(talk.getByRole('button', { name: 'End' })).toBeFocused()
  await expect(talk.locator('.light')).toHaveAttribute('data-mark', /\d+ \d+ \d+/)
  await expect(talk.getByRole('list', { name: 'What was said' })).toContainText('He thanked me for saying it early.')
  await talk.getByRole('button', { name: 'Mute' }).click()
  await expect(talk.getByRole('button', { name: 'Mute' })).toHaveAttribute('aria-pressed', 'true')
  // A modal: Tab stays in it, and nothing behind it can be reached.
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => !!document.activeElement?.closest('.c3-talk'))).toBe(true)
  await talk.getByRole('button', { name: 'End', exact: true }).click()
  await expect(talk).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Talk with her' })).toBeFocused()
  await expect(page.locator('.msg .body').last()).toHaveText('He thanked me for saying it early.')
  expect(await pressed(page)).toEqual(['mute on', 'talk ended'])
})

test('$20 · Esc ends a talk too', async ({ page }) => {
  await page.goto(`${PAGE}?voice=1&step=150`)
  await page.getByRole('button', { name: 'Talk with her' }).click()
  await expect(page.getByRole('dialog', { name: 'Talking with Sophia' })).toBeVisible()
  await page.mouse.click(640, 300) // on the talk's ground: the focus leaves its buttons, Esc still ends it
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Talking with Sophia' })).toHaveCount(0)
})

test('$20 · locking the space ends a talk at once: no voice goes on behind the padlock', async ({ page }) => {
  await page.goto(`${PAGE}?voice=1&step=150`)
  await page.getByRole('button', { name: 'Talk with her' }).click()
  await expect(page.getByRole('list', { name: 'What was said' })).toContainText('Better than I feared')
  await page.getByRole('button', { name: 'Lock (fixture)' }).click()
  await expect(page.getByRole('dialog', { name: 'Talking with Sophia' })).toHaveCount(0)
  expect(await pressed(page)).toContain('talk ended')
  // Unlocked again, it doesn't come back on its own.
  await page.getByRole('button', { name: 'Unlock (fixture)' }).click()
  // Fixed wait kept: negative check: the talk does not come back on its own
  await page.waitForTimeout(300)
  await expect(page.getByRole('dialog', { name: 'Talking with Sophia' })).toHaveCount(0)
})

test('@phone · $20 · the day’s answers, the week and a talk fit the phone', async ({ page }) => {
  await page.goto(`${PAGE}?arrive=1&all=1&step=150`)
  expect(await page.locator('.msgs').evaluate((m) => m.scrollWidth <= m.clientWidth)).toBe(true)
  await page.getByRole('button', { name: 'Talk with her' }).click()
  const talk = page.getByRole('dialog', { name: 'Talking with Sophia' })
  await expect(talk.getByRole('button', { name: 'End' })).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

// Detail and access (docs/plans/personal-detail.md): measured, not judged.

test('detail · every text in Personal reads: no contrast under 4.5:1, its times and notes included', async ({
  page,
}) => {
  await page.goto(`${PAGE}?all=1&notes=open`)
  const mine = page.locator('.msg.me').last()
  // Let the turn and the notes layout settle before hover can scroll a moving target.
  await mine.evaluate(async (turn) => {
    await document.fonts.ready
    const arriving = [turn, turn.closest('.c3-convo')].flatMap((element) => element?.getAnimations() ?? [])
    await Promise.all(arriving.map((animation) => animation.finished.catch(() => null)))
  })
  await mine.hover()
  await expect.poll(() => mine.locator('.at').evaluate((n) => getComputedStyle(n).opacity)).toBe('1')
  expect(await lowContrast(page, '.c3-space', '.c3-edge')).toEqual([])
  await page.goto(`${PAGE}?arrive=1&ready=1`)
  expect(await lowContrast(page, '.c3-space', '.c3-edge')).toEqual([])
  await page.goto(`${PAGE}?writing=1`)
  await expect(page.locator('.msg.typing .body')).toHaveText('Sophia is writing…')
  expect(await lowContrast(page, '.c3-space', '.c3-edge')).toEqual([])
})

test('detail · the field shows its focus as Home’s line does, a ring of light, not only a 1 px shift', async ({
  page,
}) => {
  await page.goto(PAGE)
  await field(page).focus()
  await expect
    .poll(() => css(page, '.ps-composer .message-bar', 'box-shadow'))
    .toMatch(/rgba\(185, 168, 255, 0\.55\) 0px -1px 0px/)
})

test('detail · every control is at least 24 px tall, the day dividers too', async ({ page }) => {
  await page.goto(`${PAGE}?all=1`)
  await expect(page.locator('.c3-space').first()).toBeVisible()
  expect(await shortControls(page)).toEqual([])
  // The package of notes to carry, open (personal-carry).
  await page.goto(`${PAGE}?notes=open&ready=1&many=1`)
  await page.locator('#c-notes').getByRole('button', { name: 'Review what to carry' }).click()
  expect(await shortControls(page)).toEqual([])
})

/** Controls shorter than 24 px (a renderer's sub-pixel aside), out of reach ones aside. */
const shortControls = (page: Page) =>
  page
    .locator('.c3-space button:visible, .c3-space input:visible, .c3-space textarea:visible, .c3-space select:visible')
    .evaluateAll((all) =>
      all
        .filter((el) => !el.closest('[inert], .c3-edge'))
        .map((el) => ({ name: el.textContent.trim().slice(0, 20), h: el.getBoundingClientRect().height }))
        .filter((c) => c.h < 23.5),
    )

test('detail · one type scale: Personal’s text comes in four sizes, the app’s, in every state it shows', async ({
  page,
}) => {
  const sizes = new Set<string>()
  const read = async () => {
    for (const part of ['.c3-space.you .c3-head', '.c3-space.you .c3-body']) {
      for (const s of await typeSizes(page, part)) sizes.add(s)
    }
  }
  for (const state of [
    '?all=1&notes=open&arrive=1&ready=1',
    '?failed=1',
    '?suggestion=1',
    '?writing=1',
    '?kept=sophia&notes=open',
  ]) {
    await page.goto(`${PAGE}${state}`)
    await read()
  }
  // Note this, open; the days, listed.
  await page.goto(PAGE)
  const mine = page.locator('.msg.me').last()
  await mine.hover()
  await mine.locator('.note-this').click()
  await read()
  await page.locator('.c3-day').first().click()
  await read()
  // The package of notes to carry, open (personal-carry).
  await page.goto(`${PAGE}?notes=open&ready=1&many=1`)
  await page.locator('#c-notes').getByRole('button', { name: 'Review what to carry' }).click()
  await page.locator('#c-notes').getByRole('checkbox').first().check()
  await read()
  // On the app's scale (docs/plans/type-places.md): label, body, heading, and her reading voice a size above; the
  // section labels read at 12 since UIKIT-19 (docs/plans/task-keys-micro-type.md), the data stays at 10.5.
  expect([...sizes].toSorted()).toEqual(['10.5px', '12px', '13px', '15px', '16px'])
})

test('detail · with less motion asked for, nothing in Personal moves: no breathing wash, no flicker', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`${PAGE}?writing=1`)
  // Fixed wait kept: negative check: with less motion asked, nothing loops; an animation starting late must be caught
  await page.waitForTimeout(400)
  // What loops for ever: under the global 1 ms rule it would flicker every frame.
  const moving = () =>
    page
      .locator('.c3-space')
      .evaluate(
        (s) =>
          s
            .getAnimations({ subtree: true })
            .filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations === Infinity).length,
      )
  expect(await moving()).toBe(0)
  await page.goto(PAGE)
  await page.getByRole('button', { name: 'Talk instead' }).click()
  await expect(page.locator('.c3-wave')).toBeVisible()
  expect(await moving()).toBe(0)
})

test('@phone · detail · a long way in wraps inside its row, its lines given room, never past it', async ({ page }) => {
  await page.goto(`${PAGE}?arrive=1&ready=1`)
  const rows = await page.locator('.c3-starters button').evaluateAll((all) =>
    all.map((r) => {
      const way = r.querySelector('.c3-way')
      const s = way ? getComputedStyle(way) : null
      return {
        over: r.scrollHeight > r.clientHeight + 1,
        leading: s ? parseFloat(s.lineHeight) / parseFloat(s.fontSize) : 0,
      }
    }),
  )
  expect(rows.filter((r) => r.over)).toEqual([])
  expect(Math.min(...rows.map((r) => r.leading))).toBeGreaterThanOrEqual(1.25)
})

test('@phone · detail · in the notes, what she remembers and your notes line up, each under its own label', async ({
  page,
}) => {
  await page.goto(`${PAGE}?memory=1&notes=open`)
  const notes = page.locator('#c-notes')
  await expect(notes.getByRole('heading', { name: 'Your notes' })).toBeVisible()
  const [memory, note] = [
    await notes.locator('.c3-mem p').first().boundingBox(),
    await notes.locator('.c2-t p').first().boundingBox(),
  ]
  expect(Math.abs((memory?.x ?? 0) - (note?.x ?? 1))).toBeLessThanOrEqual(1)
})

test('detail · “Talk with her” carries her half, as her turns do', async ({ page }) => {
  await page.goto(`${PAGE}?voice=1`)
  await expect(
    page.getByRole('button', { name: 'Talk with her' }).locator('svg.c3-who[data-who="sophia"]'),
  ).toBeAttached()
})

test('$20 · a talk covers the whole screen: nothing behind it, the bar included, can be pressed', async ({ page }) => {
  await page.goto(`${PAGE}?voice=1&step=150`)
  await page.getByRole('button', { name: 'Talk with her' }).click()
  const talk = page.getByRole('dialog', { name: 'Talking with Sophia' })
  await talk.evaluate((t) => Promise.all(t.getAnimations().map((a) => a.finished)))
  const box = await talk.boundingBox()
  const view = page.viewportSize()
  expect(box?.x).toBe(0)
  expect(box?.y).toBe(0)
  expect(box?.width).toBe(view?.width)
  expect(box?.height).toBe(view?.height)
  expect(await page.evaluate(() => !!document.elementFromPoint(4, 4)?.closest('.c3-talk'))).toBe(true)
})

test('$20 · while a message is on its way, “Talk about it” waits: the week stays until her prompt goes', async ({
  page,
}) => {
  await page.goto(`${PAGE}?week=1&slow=1`)
  await field(page).fill('One more thing about Thursday.')
  await page.keyboard.press('Enter')
  await expect(page.locator('.msg.me .body').last()).toHaveText('One more thing about Thursday.') // on its way
  await page.getByRole('button', { name: 'Talk about it' }).click()
  await expect(page.getByRole('region', { name: 'Your week with Sophia' })).toBeVisible()
  expect(await sent(page)).toEqual(['One more thing about Thursday.'])
})

// Presence (docs/plans/personal-presence.md): the conversation rests on the field, her voice reads first, and an
// exchange reads as one.

/**
 * The space between the last thing in a conversation that fits (nothing scrolled) and the field; null when either is
 * missing or the list overflows, where scrolling to its end would hide where it rests.
 */
const restsAbove = (page: Page) =>
  page.evaluate(() => {
    const list = document.querySelector('.msgs')
    const said = [...document.querySelectorAll('.msgs > *')].filter((e) => e.getBoundingClientRect().height > 0)
    const bar = document.querySelector('.ps-composer .message-bar')
    const last = said.at(-1)
    if (!list || !bar || !last || list.scrollHeight > list.clientHeight) return null
    return bar.getBoundingClientRect().top - last.getBoundingClientRect().bottom
  })
/** Measured at rest: what is still arriving (a turn's fade and rise) is waited for; what loops for ever is not. */
const settled = (page: Page) =>
  page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => null)),
    ),
  )
const expectRests = async (page: Page) => {
  await settled(page)
  const gap = await restsAbove(page)
  expect(gap).not.toBeNull()
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(gap).toBeLessThanOrEqual(48)
}

test('presence · a short conversation rests on the field, not at the top of an empty room', async ({ page }) => {
  // At midday: before 00:06 none of the fixture's turns is today's, and the new day's presses make the list scroll.
  await page.goto(`${PAGE}?at=12:00`)
  await expectRests(page)
})

test('@phone · presence · her first greeting and the ways in sit just above where you write', async ({ page }) => {
  await page.goto(`${PAGE}?talk=new`)
  await expect(page.locator('.c3-starters')).toBeVisible()
  await expectRests(page)
})

test('@phone · presence · a long conversation still scrolls back to its first day', async ({ page }) => {
  await page.goto(PAGE)
  await settled(page)
  const list = page.locator('.msgs')
  expect(await list.evaluate((l) => l.scrollHeight > l.clientHeight)).toBe(true)
  // Where the first day stands in what scrolls: at or after its start, so scrolling up reaches it (an unsafe end
  // would push it above, where no scroll goes).
  const from = await list.evaluate((l) => {
    l.style.scrollBehavior = 'auto'
    l.scrollTop = 0
    const day = l.querySelector(':scope > .c3-day')
    return day ? day.getBoundingClientRect().top - l.getBoundingClientRect().top + l.scrollTop : null
  })
  expect(from).not.toBeNull()
  expect(from).toBeGreaterThanOrEqual(0)
})

test('presence · her voice reads first: her turns at 16 px, yours at 15', async ({ page }) => {
  await page.goto(PAGE)
  expect(await css(page, '.msg.sophia:not(.typing) .body', 'font-size')).toBe('16px')
  expect(await css(page, '.msg.me .body', 'font-size')).toBe('15px')
  await page.goto(`${PAGE}?talk=new`)
  expect(await css(page, '.msg.sophia .body', 'font-size')).toBe('16px')
})

test('presence · an exchange reads as one: her answer sits closer to you than your next turn to her', async ({
  page,
}) => {
  // At midday: the fixture's talk is dated back from now, and just after midnight its first exchange straddles it.
  await page.goto(`${PAGE}?at=12:00`)
  await settled(page)
  const gaps = await page.evaluate(() => {
    const turns = [...document.querySelectorAll('.msgs > *')]
    const out = { answer: [] as number[], next: [] as number[] }
    for (let i = 1; i < turns.length; i++) {
      const [a, b] = [turns[i - 1], turns[i]]
      if (!a?.matches('.msg') || !b?.matches('.msg')) continue
      const gap = b.getBoundingClientRect().top - a.getBoundingClientRect().bottom
      if (a.matches('.me') && b.matches('.sophia')) out.answer.push(gap)
      if (a.matches('.sophia') && b.matches('.me')) out.next.push(gap)
    }
    return out
  })
  expect(gaps.answer.length).toBeGreaterThan(1)
  expect(gaps.next.length).toBeGreaterThan(1)
  expect(Math.max(...gaps.answer) * 2).toBeLessThan(Math.min(...gaps.next))
})

test('presence · “Write to Sophia…” reads at 4.5:1, as every word in Personal', async ({ page }) => {
  await page.goto(PAGE)
  const seen = await field(page).evaluate((f) => {
    const grounds: string[] = []
    let opacity = 1
    for (let up: Element | null = f; up; up = up.parentElement) {
      grounds.push(getComputedStyle(up).backgroundColor)
      opacity *= parseFloat(getComputedStyle(up).opacity)
    }
    const ph = getComputedStyle(f, '::placeholder')
    return { words: 'placeholder', ink: ph.color, opacity: opacity * parseFloat(ph.opacity), grounds, size: 15 }
  })
  expect(contrastOf(seen)).toBeGreaterThanOrEqual(4.5)
})

test('presence · a reply that failed stands where her answer would, as close to you', async ({ page }) => {
  await page.goto(`${PAGE}?failed=1`)
  await settled(page)
  const gap = await page
    .locator('.c3-failed')
    .evaluate((f) => f.getBoundingClientRect().top - (f.previousElementSibling?.getBoundingClientRect().bottom ?? 0))
  expect(Math.round(gap)).toBe(12)
})

test('presence · her half stays centred on her first line, a size up', async ({ page }) => {
  await page.goto(PAGE)
  await settled(page)
  const off = await page
    .locator('.msg.sophia.first:not(.typing)')
    .first()
    .evaluate((turn) => {
      const half = turn.querySelector('.c3-who')?.getBoundingClientRect()
      const body = turn.querySelector('.body')
      if (!half || !body) return null
      const line = parseFloat(getComputedStyle(body).lineHeight)
      return half.top + half.height / 2 - (body.getBoundingClientRect().top + line / 2)
    })
  expect(off).not.toBeNull()
  expect(Math.abs(off ?? 99)).toBeLessThanOrEqual(1)
})

// Touch (docs/plans/personal-moments.md §1): her words copied, a reply that lands while you read up, the field's limit
// said before it bites, a kept note that lands somewhere.

test('touch · her words can be copied from her turn, and it says so', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(PAGE)
  const hers = page.locator('.msg.sophia:not(.typing)').last()
  await hers.hover()
  await hers.getByRole('button', { name: 'Copy' }).click()
  await expect(hers.getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await hers.locator('.body').innerText())
  await expect(hers.getByRole('button', { name: 'Copy' })).toBeAttached({ timeout: 3000 })
  // Your own turns keep Note this, not Copy.
  await expect(page.locator('.msg.me').getByRole('button', { name: 'Copy' })).toHaveCount(0)
})

test('touch · a copy the browser refuses says so', async ({ page }) => {
  await page.goto(PAGE)
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new DOMException('refused', 'NotAllowedError'))
  })
  const hers = page.locator('.msg.sophia:not(.typing)').last()
  await hers.hover()
  await hers.getByRole('button', { name: 'Copy' }).click()
  await expect(hers.getByRole('button', { name: 'Couldn’t copy' })).toBeVisible()
})

test('touch · a copy the browser never answers says so once its wait is over, and Copied when it lands', async ({
  page,
}) => {
  await page.goto(PAGE)
  // A clipboard that doesn't answer (a permission asked and left) until the check releases it.
  await page.evaluate(() => {
    navigator.clipboard.writeText = () =>
      new Promise<void>((done) => window.addEventListener('release', () => done(), { once: true }))
  })
  const hers = page.locator('.msg.sophia:not(.typing)').last()
  await hers.hover()
  await hers.getByRole('button', { name: 'Copy' }).click()
  await expect(hers.getByRole('button', { name: 'Not confirmed yet' })).toBeVisible({ timeout: 8000 })
  await expect(hers.getByRole('button', { name: 'Copy' })).toBeAttached({ timeout: 3000 })
  await page.evaluate(() => window.dispatchEvent(new Event('release')))
  await expect(hers.getByRole('button', { name: 'Copied' })).toBeVisible()
})

/** Sends a message with `slow=1` (her answer 2.5 s after it lands) and reads further up before she answers. */
async function readUpWhileSheAnswers(page: Page) {
  await page.goto(`${PAGE}?slow=1`)
  await field(page).fill('One more thing.')
  await page.keyboard.press('Enter')
  await expect(page.locator('.msg.me .body').last()).toHaveText('One more thing.', { timeout: 5000 })
  const list = page.locator('.msgs')
  await list.evaluate((l) => {
    l.style.scrollBehavior = 'auto'
    l.scrollTop = 0
  })
  await expect(page.locator('.msg.sophia .body').last()).toHaveText('I’m here. Tell me more about that.', {
    timeout: 5000,
  })
  return list
}

const answeredLine = (page: Page) => page.getByRole('button', { name: 'Sophia answered' })
const toEndOf = (list: Locator) => list.evaluate((l) => l.scrollHeight - l.scrollTop - l.clientHeight)

test('@phone · touch · a reply that lands while you read further up waits below, and a press brings you to it', async ({
  page,
}) => {
  const list = await readUpWhileSheAnswers(page)
  await expect(answeredLine(page)).toBeVisible()
  // She didn't pull you down: you are still nearer where you read than her reply.
  expect(await list.evaluate((l) => l.scrollTop < (l.scrollHeight - l.clientHeight) / 2)).toBe(true)
  // Pressed from the keyboard: the line goes, and the focus stays in the conversation, never the page.
  await answeredLine(page).focus()
  await page.keyboard.press('Enter')
  await expect(answeredLine(page)).toHaveCount(0)
  await expect.poll(() => toEndOf(list)).toBeLessThan(48)
  expect(await page.evaluate(() => !!document.activeElement?.closest('.c3-convo'))).toBe(true)
})

test('@phone · touch · reading down to her reply clears the line too', async ({ page }) => {
  const list = await readUpWhileSheAnswers(page)
  await expect(answeredLine(page)).toBeVisible()
  await list.evaluate((l) => {
    l.scrollTop = l.scrollHeight
  })
  await expect(answeredLine(page)).toHaveCount(0)
})

test('@phone · touch · a reply that lands while you read at the end needs no line', async ({ page }) => {
  await page.goto(PAGE)
  expect(await page.locator('.msgs').evaluate((l) => l.scrollHeight > l.clientHeight)).toBe(true)
  // Never shown, not even for a moment.
  await page.evaluate(() => {
    new MutationObserver(() => {
      if (document.querySelector('.c3-answered')) document.body.dataset['answered'] = 'seen'
    }).observe(document.body, { childList: true, subtree: true })
  })
  await field(page).fill('One more thing.')
  await page.keyboard.press('Enter')
  await expect(page.locator('.msg.sophia .body').last()).toHaveText('I’m here. Tell me more about that.')
  await expect(answeredLine(page)).toHaveCount(0)
  expect(await page.evaluate(() => document.body.dataset['answered'])).toBeUndefined()
})

test('touch · the field says its limit before it bites: a count from 3,600, warm at 4,000', async ({ page }) => {
  await page.goto(PAGE)
  const count = page.locator('#c-count')
  await field(page).fill('a'.repeat(3599))
  await expect(count).toHaveCount(0)
  expect(await field(page).getAttribute('aria-describedby')).not.toContain('c-count')
  await field(page).fill('a'.repeat(3600))
  await expect(count).toBeVisible()
  await expect(count).toHaveText('3,600 / 4,000')
  expect(await field(page).getAttribute('aria-describedby')).toContain('c-count')
  await field(page).fill('a'.repeat(3999))
  await expect(count).not.toHaveClass(/at-most/)
  await field(page).fill('a'.repeat(4000))
  await expect(count).toHaveText('4,000 / 4,000 · the most one message holds')
  await expect(count).toHaveClass(/at-most/)
})

test('@phone · touch · at the limit, the count fits the phone: the field and send stay in the column', async ({
  page,
}) => {
  await page.goto(PAGE)
  await field(page).fill('Something I keep coming back to. '.repeat(125).slice(0, 4000))
  await expect(page.locator('#c-count')).toHaveClass(/at-most/)
  const box = async (selector: string) => {
    const b = await page.locator(selector).boundingBox()
    if (!b) throw new Error(`${selector} not laid out`)
    return { right: b.x + b.width, width: b.width }
  }
  const column = await box('.c3-convo')
  expect((await box('.ps-composer .message-bar')).right).toBeLessThanOrEqual(column.right + 1)
  expect((await box('.ps-composer .send')).right).toBeLessThanOrEqual(column.right + 1)
  expect((await box('#c-input')).width).toBeGreaterThan(220)
})

/** Keeps a note on your last turn, counting the lights that fly to the notes. */
async function keepWatching(page: Page) {
  await page.evaluate(() => {
    document.body.dataset['flown'] = '0'
    new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (n instanceof Element && n.classList.contains('c3-noteflight')) {
            document.body.dataset['flown'] = String(Number(document.body.dataset['flown']) + 1)
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true })
  })
  const mine = page.locator('.msg.me').last()
  await mine.hover()
  await mine.locator('.note-this').click()
  await page.locator('#c-note-in').fill('Say it to him directly')
  await page.getByRole('button', { name: 'Keep', exact: true }).click()
  await expect(page.locator('.c3-notes-toggle')).toHaveClass(/ticked/)
  return page.evaluate(() => Number(document.body.dataset['flown']))
}

test('touch · a note kept flies to the notes as a small light, and their count brightens once', async ({ page }) => {
  await page.goto(PAGE)
  expect(await keepWatching(page)).toBe(1)
  await expect(page.locator('.c3-notes-toggle')).not.toHaveClass(/ticked/, { timeout: 3000 })
  await expect(page.locator('.c3-noteflight')).toHaveCount(0) // the light is gone once it lands
})

test('touch · with less motion asked for, a note kept doesn’t fly; the count still brightens', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(PAGE)
  expect(await keepWatching(page)).toBe(0)
})

test('touch · a long unbroken word (a pasted link) wraps inside the field; the column stays where it is', async ({
  page,
}) => {
  await page.goto(PAGE)
  const column = await page.locator('.c3-convo').boundingBox()
  await field(page).fill(`https://example.test/${'a'.repeat(1500)}`)
  const bar = await page.locator('.ps-composer .message-bar').boundingBox()
  expect(bar?.width ?? Infinity).toBeLessThanOrEqual((column?.width ?? 0) + 1)
  expect(await field(page).evaluate((f) => f.scrollWidth <= f.clientWidth + 1)).toBe(true)
  await expect(page.locator('.c3-head h1')).toBeInViewport()
})

// Moments (docs/plans/personal-moments.md §2): her light follows the hour; the days carry where you began, time
// together and time away. `at=HH:MM` fixes the fixture's clock; `away=N` puts the first day N days back.

test('moments · her light follows the hour: morning, day, evening, night each its own', async ({ page }) => {
  const washes = new Set<string>()
  for (const [at, light] of [
    ['07:30', 'morning'],
    ['14:00', 'day'],
    ['19:30', 'evening'],
    ['23:30', 'night'],
  ] as const) {
    await page.goto(`${PAGE}?at=${at}`)
    await expect(page.locator('.c3-space.you')).toHaveAttribute('data-hour', light)
    washes.add(await css(page, '.c3-space.you .c3-ambient', 'background-image'))
  }
  expect(washes.size).toBe(4)
})

test('moments · at night the field asks “Still up?”; by day it doesn’t', async ({ page }) => {
  await page.goto(`${PAGE}?at=23:30`)
  await expect(field(page)).toHaveAttribute('placeholder', 'Still up? Write to Sophia…')
  await page.goto(`${PAGE}?at=14:00`)
  await expect(field(page)).toHaveAttribute('placeholder', 'Write to Sophia…')
  // Where she can't answer, the field says so, night or day.
  await page.goto(`${PAGE}?at=23:30&unavailable=1`)
  await expect(field(page)).toHaveAttribute('placeholder', 'Sophia can’t answer here yet')
})

test('personal · an unavailable companion keeps an unsent draft selectable without allowing a send', async ({
  page,
}) => {
  const draft = 'A private draft to take with me.'
  await page.goto(PAGE)
  await field(page).fill(draft)
  await page.goto(`${PAGE}?unavailable=1`)
  await expect(field(page)).toHaveValue(draft)
  await expect(field(page)).toHaveAttribute('readonly', '')
  await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeDisabled()
  await field(page).selectText()
  expect(
    await field(page).evaluate((el) =>
      el instanceof HTMLTextAreaElement ? el.selectionEnd - el.selectionStart : null,
    ),
  ).toBe(draft.length)
  await field(page).press('Enter')
  expect(await sent(page)).toEqual([])
})

test('@phone · moments · the day pill names the day alone, as the days’ menu does', async ({ page }) => {
  await page.goto(`${PAGE}?at=14:00`)
  await settled(page)
  await expect(page.locator('.msgs > .c3-day').first()).toContainText('Where you began')
  await page.locator('.msgs').evaluate((l) => {
    l.style.scrollBehavior = 'auto'
    l.scrollTop = 200
  })
  await expect(page.locator('.c3-daypill')).toContainText('Yesterday')
  await expect(page.locator('.c3-daypill')).not.toContainText('began')
})

test('moments · the days say where you began, and how long you were away', async ({ page }) => {
  await page.goto(`${PAGE}?away=12&at=14:00`)
  const days = page.locator('.msgs > .c3-day')
  await expect(days.first()).toContainText('Where you began')
  await expect(days.last()).toHaveText('Today · 12 days later')
  expect(await lowContrast(page, '.c3-space', '.c3-edge')).toEqual([])
})

// Ease (docs/plans/personal-moments.md §3): find in your conversation; offline, said before you send.

const finder = (page: Page) => page.getByRole('searchbox', { name: 'Find in your conversation' })
const findCount = (page: Page) => page.locator('.c3-find-count')

test('ease · Ctrl F finds in the conversation: each match marked, “1 of N”, Enter on, Shift Enter back, Esc gives the focus back', async ({
  page,
}) => {
  // At midday: before 00:06 the new day's presses lengthen the list, and the first match is below what shows.
  await page.goto(`${PAGE}?at=12:00`)
  await field(page).focus()
  // Typed at once, as a person does: every letter lands in the finder, none in the message.
  await page.keyboard.press('ControlOrMeta+f')
  await page.keyboard.type('keep')
  await expect(finder(page)).toHaveValue('keep')
  await expect(field(page)).toHaveValue('')
  const marks = page.locator('.msgs mark')
  await expect(marks.first()).toBeVisible()
  const n = await marks.count()
  expect(n).toBeGreaterThan(2)
  await expect(findCount(page)).toHaveText(`1 of ${String(n)}`)
  await expect(page.locator('.msgs mark.current')).toHaveCount(1)
  await expect(page.locator('.msgs mark.current')).toBeInViewport()
  await page.keyboard.press('Enter')
  await expect(findCount(page)).toHaveText(`2 of ${String(n)}`)
  await page.keyboard.press('Shift+Enter')
  await expect(findCount(page)).toHaveText(`1 of ${String(n)}`)
  await page.keyboard.press('Shift+Enter') // from the first, round to the last
  await expect(findCount(page)).toHaveText(`${String(n)} of ${String(n)}`)
  await page.keyboard.press('Escape')
  await expect(finder(page)).toHaveCount(0)
  await expect(marks).toHaveCount(0)
  await expect(field(page)).toBeFocused()
})

// At noon the whole talk fits, so every match is already in view: short enough here that it scrolls, read at its end.
const findOffScreen = async (page: Page, open: () => Promise<void>) => {
  await page.goto(`${PAGE}?at=12:00`)
  await settled(page)
  const list = page.locator('.msgs')
  expect(await list.evaluate((l) => l.scrollHeight > l.clientHeight)).toBe(true)
  // The first «keep» is yesterday's, above what shows.
  await expect(page.locator('.msgs .msg').filter({ hasText: 'I keep putting off the deck' })).not.toBeInViewport()
  await open()
  await page.keyboard.type('keep')
  await expect(findCount(page)).toHaveText(/^1 of \d+$/)
  const current = page.locator('.msgs mark.current')
  await expect(page.locator('.msg:has(mark.current) .body')).toContainText('I keep putting off the deck')
  await expect(current).toBeInViewport()
  // Stepped back round to the last, today's: it comes into sight too.
  await page.keyboard.press('Shift+Enter')
  await expect(page.locator('.msg:has(mark.current) .body')).toContainText('Keep it here for now')
  await expect(current).toBeInViewport()
}

test('ease · in a talk that scrolls, the match Find is on comes into sight, above or below', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 })
  await findOffScreen(page, async () => {
    await field(page).focus()
    await page.keyboard.press('ControlOrMeta+f')
  })
})

test('@phone · ease · in a talk that scrolls, the match Find is on comes into sight', async ({ page }) => {
  // A short phone, so the talk scrolls on it too.
  await page.setViewportSize({ width: 390, height: 600 })
  await findOffScreen(page, () => page.getByRole('button', { name: 'Find', exact: true }).click())
})

test('ease · Find from the head; a word not said says so', async ({ page }) => {
  await page.goto(PAGE)
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await expect(finder(page)).toBeFocused()
  await finder(page).fill('zebra')
  await expect(findCount(page)).toHaveText('No match')
  await expect(page.locator('.msgs mark')).toHaveCount(0)
})

test('ease · “Look further back” reads earlier days into what is found', async ({ page }) => {
  await page.goto(`${PAGE}?earlier=1`)
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await finder(page).fill('promise')
  await expect(findCount(page)).toHaveText('1 of 1')
  const current = page.locator('.msg:has(mark.current) .body')
  await expect(current).toContainText('I promised a date')
  await page.getByRole('button', { name: 'Look further back' }).click()
  // The match you were on stays current; the earlier one comes before it. The focus stays in the finder.
  await expect(findCount(page)).toHaveText('2 of 2')
  await expect(current).toContainText('I promised a date')
  await expect(page.getByRole('button', { name: 'Look further back' })).toHaveCount(0)
  await expect(finder(page)).toBeFocused()
})

test('ease · offline, the field says so before you send: your words wait, and go once you’re back', async ({
  page,
  context,
}) => {
  await page.goto(PAGE)
  await context.setOffline(true)
  await expect(page.locator('.ps-composer .chat-line')).toHaveText('You’re offline. Your words wait here.')
  expect(await lowContrast(page, '.ps-composer')).toEqual([])
  await expect(field(page)).toHaveAttribute('placeholder', 'You’re offline. Your words wait here.')
  await field(page).fill('Still here.')
  await expect(page.locator('.ps-composer .send')).toBeDisabled()
  await page.keyboard.press('Enter')
  // Fixed wait kept: negative check: a send let through would have gone by now; nothing marks an absence
  await page.waitForTimeout(600) // a send let through would have gone by now
  expect(await sent(page)).toEqual([])
  await expect(field(page)).toHaveValue('Still here.')
  await context.setOffline(false)
  await expect(page.locator('.ps-composer .chat-line')).not.toHaveText('You’re offline. Your words wait here.')
  await field(page).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => sent(page)).toEqual(['Still here.'])
})

test('ease · Esc closes find wherever its focus is, after ↓ too, and leaves the notes open', async ({ page }) => {
  await page.goto(`${PAGE}?notes=open`)
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await finder(page).fill('keep')
  await page.getByRole('button', { name: 'Next match' }).click()
  await page.keyboard.press('Escape')
  await expect(finder(page)).toHaveCount(0)
  await expect(page.locator('#c-notes')).toBeVisible()
})

test('ease · offline, a way in puts its words in the field to wait, rather than nothing', async ({ page, context }) => {
  await page.goto(`${PAGE}?talk=new`)
  await context.setOffline(true)
  await page.getByRole('button', { name: /Just talk/ }).click()
  await expect(field(page)).not.toHaveValue('')
  expect(await sent(page)).toEqual([])
})

test('ease · in a talk, Ctrl F is the browser’s: Personal’s find doesn’t take it', async ({ page }) => {
  await page.goto(`${PAGE}?voice=1`)
  await page.getByRole('button', { name: 'Talk with her' }).click()
  await expect(page.getByRole('dialog', { name: 'Talking with Sophia' })).toBeVisible()
  const taken = await page.evaluate(() => {
    const key = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true })
    ;(document.activeElement ?? document.body).dispatchEvent(key)
    return key.defaultPrevented
  })
  expect(taken).toBe(false)
  await expect(finder(page)).toHaveCount(0)
})

test('@phone · ease · the find line fits a phone: the words have room, every control in the column', async ({
  page,
}) => {
  await page.goto(`${PAGE}?earlier=1`)
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await finder(page).fill('keep')
  const right = await page.locator('.c3-head').evaluate((h) => h.getBoundingClientRect().right)
  const outside = await page
    .locator('.c3-head')
    .evaluate(
      (h, edge) =>
        [...h.querySelectorAll('button, input')]
          .filter((el) => el.getBoundingClientRect().right > edge + 1)
          .map((el) => el.textContent || el.getAttribute('aria-label')),
      right,
    )
  expect(outside).toEqual([])
  expect((await finder(page).boundingBox())?.width ?? 0).toBeGreaterThan(200)
  // Each button's words on one line.
  const wrapped = await page.locator('.c3-find button').evaluateAll((bs) =>
    bs
      .filter((b) => {
        const words = document.createRange()
        words.selectNodeContents(b)
        return new Set([...words.getClientRects()].map((r) => Math.round(r.top))).size > 1
      })
      .map((b) => b.textContent),
  )
  expect(wrapped).toEqual([])
})

test('ease · behind the padlock, Ctrl F is the browser’s, and find comes back empty', async ({ page }) => {
  await page.goto(PAGE)
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await finder(page).fill('keep')
  await page.getByRole('button', { name: 'Lock (fixture)' }).click()
  const taken = await page.evaluate(() => {
    const key = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true })
    document.body.dispatchEvent(key)
    return key.defaultPrevented
  })
  expect(taken).toBe(false)
  await page.getByRole('button', { name: 'Unlock (fixture)' }).click()
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await expect(finder(page)).toHaveValue('')
  await expect(page.locator('.msgs mark')).toHaveCount(0)
})

// Codex's P2s on #89 and #90 (docs/plans/personal-codex-p2.md).

test('codex · while another tab sends, “Talk about it” waits: the week stays until her prompt can go', async ({
  page,
  context,
}) => {
  await page.goto(`${PAGE}?week=1`)
  const other = await context.newPage()
  await other.goto(PAGE)
  // The device's send, held by the other tab until it goes (its name is draft.ts's sendLock for the fixture's account).
  await other.evaluate(
    () =>
      new Promise<void>((held) => {
        void navigator.locks.request('sophia.personal.send.fixture', () => {
          held()
          return new Promise(() => undefined)
        })
      }),
  )
  const week = page.getByRole('region', { name: 'Your week with Sophia' })
  await page.getByRole('button', { name: 'Talk about it' }).click()
  await expect(page.locator('.ps-composer .chat-line')).toBeVisible() // the wait is said
  await expect(week).toBeVisible()
  expect(await sent(page)).toEqual([])
  await other.close() // the other tab's send lets go
  await expect.poll(() => page.evaluate(async () => ((await navigator.locks.query()).held ?? []).length)).toBe(0)
  await page.getByRole('button', { name: 'Talk about it' }).click()
  await expect(week).toHaveCount(0)
  await expect.poll(() => sent(page)).toHaveLength(1)
})

test('codex · starting a talk stops the field’s dictation first: one microphone at a time', async ({ page }) => {
  await page.goto(`${PAGE}?voice=1`)
  await page.getByRole('button', { name: 'Talk instead' }).click()
  await expect(page.locator('.ps-composer .c3-wave')).toBeVisible()
  await page.getByRole('button', { name: 'Talk with her' }).click()
  await expect(page.getByRole('dialog', { name: 'Talking with Sophia' })).toBeVisible()
  await expect(page.locator('.ps-composer .c3-wave')).toHaveCount(0)
})

test('codex · every Personal state reads at 4.5:1: no notes yet, and a talk', async ({ page }) => {
  await page.goto(`${PAGE}?notes=none`)
  await page.getByRole('button', { name: 'No notes' }).click()
  await expect(page.locator('.ps-empty')).toBeVisible()
  expect(await lowContrast(page, '.c3-space', '.c3-edge')).toEqual([])
  // The days' menu, with what each day was about.
  await page.locator('.msgs > .c3-day').first().click()
  await expect(page.getByRole('menu')).toBeVisible()
  expect(await lowContrast(page, '[role="menu"]')).toEqual([])
  await page.goto(`${PAGE}?voice=1&step=600`)
  await page.getByRole('button', { name: 'Talk with her' }).click()
  const talk = page.getByRole('dialog', { name: 'Talking with Sophia' })
  await expect(talk).toBeVisible()
  await talk.evaluate((t) =>
    Promise.all(
      t
        .getAnimations({ subtree: true })
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  )
  // The status line says who speaks only while someone does: it is measured the moment it has words. Then, once
  // there are earlier lines, they step back and still read.
  const status = await talk.locator('.c3-talk-who').evaluate(async (who) => {
    for (let i = 0; i < 200 && !who.textContent; i++) await new Promise((r) => setTimeout(r, 15))
    const grounds: string[] = []
    let opacity = 1
    for (let up: Element | null = who; up; up = up.parentElement) {
      grounds.push(getComputedStyle(up).backgroundColor)
      opacity *= parseFloat(getComputedStyle(up).opacity)
    }
    return { words: who.textContent, ink: getComputedStyle(who).color, opacity, grounds, size: 10.5 }
  })
  expect(status.words).not.toBe('')
  expect(contrastOf(status)).toBeGreaterThanOrEqual(4.5)
  // Your words among the earlier lines too (the third line on).
  await expect.poll(() => talk.locator('.c3-talk-lines li').count()).toBeGreaterThan(2)
  expect(await lowContrast(page, '.c3-talk')).toEqual([])
})

test('codex · words handed from Home wait in the field when another tab is sending, never lost', async ({
  page,
  context,
}) => {
  const other = await context.newPage()
  await other.goto(PAGE)
  // The device's send, held by the other tab (draft.ts's sendLock for the fixture's account).
  await other.evaluate(
    () =>
      new Promise<void>((held) => {
        void navigator.locks.request('sophia.personal.send.fixture', () => {
          held()
          return new Promise(() => undefined)
        })
      }),
  )
  await page.goto(`${PAGE}?handed=${encodeURIComponent('I want to talk about Thursday.')}`)
  await expect(field(page)).toHaveValue('I want to talk about Thursday.')
  await expect(page.locator('.ps-composer .chat-line')).toContainText('on its way')
  expect(await sent(page)).toEqual([])
})

test('codex · handed words that wait come after what you had written', async ({ page, context }) => {
  // Words written earlier, kept on this device as the draft.
  await page.goto(PAGE)
  await field(page).fill('Before that, one thing:')
  await expect(page.locator('.ps-composer .chat-line')).toHaveText('Draft kept on this device')
  const other = await context.newPage()
  await other.goto(PAGE)
  await other.evaluate(
    () =>
      new Promise<void>((held) => {
        void navigator.locks.request('sophia.personal.send.fixture', () => {
          held()
          return new Promise(() => undefined)
        })
      }),
  )
  await page.goto(`${PAGE}?handed=${encodeURIComponent('I want to talk about Thursday.')}`)
  await expect(field(page)).toHaveValue('Before that, one thing: I want to talk about Thursday.')
})

test('codex · words handed from Home go at once when nothing else is sending', async ({ page }) => {
  await page.goto(`${PAGE}?handed=${encodeURIComponent('I want to talk about Thursday.')}`)
  await expect.poll(() => sent(page)).toEqual(['I want to talk about Thursday.'])
  await expect(field(page)).toHaveValue('')
})

// Codex on #92: a late copy is taken back once Personal is out of sight; words past the limit are said, never hidden.

test('touch · a copy that settles after the padlock shut is taken back off the clipboard', async ({ page }) => {
  await page.goto(PAGE)
  // A clipboard that answers late (a permission prompt), noting what it was given.
  await page.evaluate(() => {
    document.body.dataset['clip'] = ''
    navigator.clipboard.writeText = (words: string) => {
      document.body.dataset['clip'] += `[${words}]`
      return words
        ? new Promise<void>((done) => window.addEventListener('release', () => done(), { once: true }))
        : Promise.resolve()
    }
  })
  const hers = page.locator('.msg.sophia:not(.typing)').last()
  await hers.hover()
  await hers.getByRole('button', { name: 'Copy' }).click()
  await page.getByRole('button', { name: 'Lock (fixture)' }).click()
  await page.evaluate(() => window.dispatchEvent(new Event('release')))
  await expect.poll(() => page.evaluate(() => document.body.dataset['clip'])).toMatch(/\]\[\]$/)
})

test('touch · dictation past the limit is counted as it is, how much over said, and Send waits', async ({ page }) => {
  await page.goto(`${PAGE}?heard=${encodeURIComponent('and one more thing I wanted to say')}`)
  await field(page).fill('a'.repeat(3990))
  await page.getByRole('button', { name: 'Talk instead' }).click()
  await page.getByRole('button', { name: 'Stop listening' }).click()
  const length = await field(page).evaluate((f: HTMLTextAreaElement) => f.value.length)
  expect(length).toBeGreaterThan(4000)
  await expect(page.locator('#c-count')).toHaveText(
    `${length.toLocaleString('en-US')} / 4,000 · ${(length - 4000).toLocaleString('en-US')} over`,
  )
  await expect(page.locator('.ps-composer .send')).toBeDisabled()
  await field(page).press('Enter')
  // Fixed wait kept: negative check: a send let through would have gone by now; nothing marks an absence
  await page.waitForTimeout(400)
  expect(await sent(page)).toEqual([])
})

// Codex on #94: offline, a microphone listening keeps its Stop, and a way in adds to what you wrote; Find stays shut
// while the notes cover the conversation.

test('ease · going offline while she listens keeps the Stop: the microphone is never left on without it', async ({
  page,
  context,
}) => {
  await page.goto(PAGE)
  await page.getByRole('button', { name: 'Talk instead' }).click()
  await expect(page.locator('.ps-composer .c3-wave')).toBeVisible()
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Stop listening' }).click()
  await expect(page.locator('.ps-composer .c3-wave')).toHaveCount(0)
})

test('ease · offline, a way in adds its words after what you wrote, never over it', async ({ page, context }) => {
  await page.goto(`${PAGE}?talk=new`)
  await field(page).fill('First, one thing.')
  await context.setOffline(true)
  await page.getByRole('button', { name: /Just talk/ }).click()
  await expect(field(page)).toHaveValue(/^First, one thing\. .+/)
  // Back online, the line no longer says offline: the words wait as a draft.
  await context.setOffline(false)
  await expect(page.locator('.ps-composer .chat-line', { hasText: 'offline' })).toHaveCount(0)
})

test('@phone · ease · while the notes cover the conversation, Find puts them away and opens', async ({ page }) => {
  await page.goto(PAGE)
  await page.locator('.c3-notes-toggle').click()
  await expect(page.locator('#c-notes')).toBeVisible()
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await expect(page.locator('#c-notes')).toBeHidden()
  await expect(finder(page)).toBeFocused()
  await page.keyboard.type('keep')
  await expect(page.locator('.msgs mark').first()).toBeVisible()
})

test('codex · without Promise.withResolvers (Safari 16.4), a message still goes, and “Talk about it” too', async ({
  page,
}) => {
  await page.addInitScript(() => Reflect.deleteProperty(Promise, 'withResolvers'))
  await page.goto(`${PAGE}?week=1`)
  await field(page).fill('Still here.')
  await page.keyboard.press('Enter')
  await expect.poll(() => sent(page)).toEqual(['Still here.'])
  await expect(page.locator('.msg.sophia .body').last()).toHaveText('I’m here. Tell me more about that.')
  await page.getByRole('button', { name: 'Talk about it' }).click()
  await expect.poll(() => sent(page)).toHaveLength(2)
})

test('codex · handed words that take the field past its limit are kept whole, how much over said, Send waiting', async ({
  page,
  context,
}) => {
  await page.goto(PAGE)
  await field(page).fill('a'.repeat(3990))
  await expect(page.locator('.ps-composer .chat-line')).toHaveText('Draft kept on this device')
  const other = await context.newPage()
  await other.goto(PAGE)
  await other.evaluate(
    () =>
      new Promise<void>((held) => {
        void navigator.locks.request('sophia.personal.send.fixture', () => {
          held()
          return new Promise(() => undefined)
        })
      }),
  )
  await page.goto(`${PAGE}?handed=${encodeURIComponent('I want to talk about Thursday.')}`)
  await expect(field(page)).toHaveValue(`${'a'.repeat(3990)} I want to talk about Thursday.`)
  await expect(page.locator('#c-count')).toContainText('over')
  await expect(page.locator('.ps-composer .send')).toBeDisabled()
})

test('codex · handed words longer than one message wait in the field, said too long, never said to be waiting', async ({
  page,
}) => {
  const long = 'b'.repeat(4100)
  await page.goto(`${PAGE}?handed=${long}`)
  await expect(field(page)).toHaveValue(long)
  await expect(page.locator('.ps-composer .chat-line')).toHaveText(
    'From Home · longer than one message: shorten it to send',
  )
  await expect(page.locator('#c-count')).toContainText('100 over')
  expect(await sent(page)).toEqual([])
})

test('codex · handed words too long, arriving offline, say too long once back, not “send when ready”', async ({
  page,
  context,
}) => {
  const long = 'b'.repeat(4100)
  await page.goto(`${PAGE}?handed=${long}&handedAfter=1500`)
  await context.setOffline(true)
  await expect(field(page)).toHaveValue(long)
  await context.setOffline(false)
  await expect(page.locator('.ps-composer .chat-line')).toHaveText(
    'From Home · longer than one message: shorten it to send',
  )
})

test('@phone · touch · on a touch screen, “Sophia answered” is a full-size target', async ({ page }) => {
  await readUpWhileSheAnswers(page)
  const box = await answeredLine(page).boundingBox()
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(40)
})

test('codex · a send that fails comes back beside words another tab kept meanwhile, never over them', async ({
  page,
  context,
}) => {
  // Tab A sends, held on its way until B has kept its words, then fails; it hears no other tab (their storage events
  // haven't reached it yet). The hold orders the two tabs: a timed delay let A fail before B's words were checked.
  await page.goto(`${PAGE}?holdSend=1&sendFails=1`)
  await page.evaluate(() => window.addEventListener('storage', (e) => e.stopImmediatePropagation(), true))
  await field(page).fill('From A.')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => window.personalFixture?.releaseSend !== undefined)
  // Tab B, meanwhile: words from Home that can't go while A sends, kept in the field and on the device.
  const other = await context.newPage()
  await other.goto(`${PAGE}?handed=${encodeURIComponent('From B.')}`)
  await expect(field(other)).toHaveValue('From B.')
  // A's send fails: its words come back, and B's stay.
  await page.evaluate(() => window.personalFixture?.releaseSend?.())
  await expect(field(page)).toHaveValue('From A.\nFrom B.', { timeout: 5000 })
  const kept = await page.evaluate(() => localStorage.getItem('sophia.personal.draft.v2.fixture') ?? '')
  expect(kept).toContain('From A.')
  expect(kept).toContain('From B.')
})

test('codex · with the device keeping nothing (site data blocked), words typed while a send fails stay', async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get: () => {
        throw new DOMException('blocked', 'SecurityError')
      },
    }),
  )
  await page.goto(`${PAGE}?slow=1&sendFails=1`)
  await field(page).fill('Sent first.')
  await page.keyboard.press('Enter')
  await expect(field(page)).toHaveValue('')
  await field(page).fill('Typed meanwhile.')
  await expect(field(page)).toHaveValue(/Sent first\.[\s\S]*Typed meanwhile\.|Typed meanwhile\.[\s\S]*Sent first\./, {
    timeout: 5000,
  })
})

test('codex · words handed from Home before the space’s epoch is known wait for it, then go', async ({ page }) => {
  await page.goto(`${PAGE}?handed=${encodeURIComponent('Before it all loaded.')}&epochAfter=800`)
  await expect.poll(() => sent(page), { timeout: 5000 }).toEqual(['Before it all loaded.'])
})

// Four small follow-ups from Codex (docs/plans/personal-small-p2.md).

test('small · a message is counted in characters, as the API counts: 2,001 emoji go; 3,700 count as 3,700', async ({
  page,
}) => {
  await page.goto(PAGE)
  await field(page).fill('😊'.repeat(3700))
  await expect(page.locator('#c-count')).toHaveText('3,700 / 4,000')
  await field(page).fill('😊'.repeat(2001))
  await expect(page.locator('#c-count')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect.poll(() => sent(page)).toEqual(['😊'.repeat(2001)])
})

test('small · until the conversation is read, there is no Find, and Ctrl F is the browser’s', async ({ page }) => {
  await page.goto(`${PAGE}?spaceAfter=3000`)
  await expect(page.getByRole('button', { name: 'Find', exact: true })).toHaveCount(0)
  // Ctrl on Windows and Linux, ⌘ on a Mac: whichever this browser takes as the command key.
  const pressFind = () =>
    page.evaluate(() => {
      const mac = /Mac|iPhone|iPad/.test(navigator.userAgent)
      const key = new KeyboardEvent('keydown', {
        key: 'f',
        ctrlKey: !mac,
        metaKey: mac,
        bubbles: true,
        cancelable: true,
      })
      document.body.dispatchEvent(key)
      return key.defaultPrevented
    })
  expect(await pressFind()).toBe(false)
  await expect(page.getByRole('button', { name: 'Find', exact: true })).toBeVisible({ timeout: 6000 })
  // Once read, the key is Find's.
  expect(await pressFind()).toBe(true)
})

test('small · “Look further back” says it is reading, and waits, until the earlier days are in', async ({ page }) => {
  await page.goto(`${PAGE}?earlier=1&readSlow=1`)
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await finder(page).fill('promise')
  await page.getByRole('button', { name: 'Look further back' }).click()
  const reading = page.getByRole('button', { name: 'Reading…' })
  await expect(reading).toHaveAttribute('aria-disabled', 'true')
  await expect(findCount(page)).toHaveText('2 of 2', { timeout: 5000 })
  await expect(reading).toHaveCount(0)
})

// Follow-ups (docs/plans/personal-follow-ups-3.md).

test('follow · spaces around a message don’t count: 4,000 letters and a space go', async ({ page }) => {
  await page.goto(PAGE)
  await field(page).fill(`${'a'.repeat(4000)}   `)
  await expect(page.locator('#c-count')).toHaveText('4,000 / 4,000 · the most one message holds')
  await expect(page.locator('.ps-composer .send')).toBeEnabled()
  await page.keyboard.press('Enter')
  await expect.poll(() => sent(page)).toEqual(['a'.repeat(4000)])
})

test('follow · earlier days being read are said the same everywhere: the days’ menu and Find both say “Reading…”', async ({
  page,
}) => {
  await page.goto(`${PAGE}?earlier=1&readSlow=1`)
  await page.locator('.msgs > .c3-day').first().click()
  await page.getByRole('menuitem', { name: 'Show earlier days' }).click()
  await expect(page.getByRole('menuitem', { name: 'Reading…' })).toHaveAttribute('aria-disabled', 'true')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await finder(page).fill('promise')
  await expect(page.getByRole('button', { name: 'Reading…' })).toHaveAttribute('aria-disabled', 'true')
  await expect(findCount(page)).toHaveText('2 of 2', { timeout: 5000 })
})

test('follow · a conversation that fits, then doesn’t (a window made shorter), keeps its latest exchange in sight', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1100 })
  await page.goto(PAGE)
  expect(await page.locator('.msgs').evaluate((l) => l.scrollHeight <= l.clientHeight)).toBe(true)
  await page.setViewportSize({ width: 1280, height: 520 })
  await expect(page.locator('.msg.sophia').last()).toBeInViewport()
})

test('follow · a conversation whose rows grow (a font loading, a row reflowed) keeps its latest exchange in sight', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1100 })
  await page.goto(PAGE)
  expect(await page.locator('.msgs').evaluate((l) => l.scrollHeight <= l.clientHeight)).toBe(true)
  // The rows grow; the list's own box doesn't.
  await page.addStyleTag({ content: '.places .msg .body { font-size: 30px !important; line-height: 1.8 !important; }' })
  await expect(page.locator('.msg.sophia').last()).toBeInViewport()
})

// The last follow-ups (docs/plans/personal-follow-ups-4.md).

test('@phone · follow · a reply that came while Personal was out of sight waits below when you are back', async ({
  page,
}) => {
  // A slow phone (CPU six times slower): the list's resize comes after the return is placed, as on CI's runners.
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  await page.goto(`${PAGE}?holdReply=1&longReply=1`)
  await field(page).fill('One more thing.')
  await page.keyboard.press('Enter')
  await expect(page.locator('.msg.me .body').last()).toHaveText('One more thing.', { timeout: 5000 })
  await page.getByRole('button', { name: 'Lock (fixture)' }).click()
  // Her reply lands only once the space is shut (hidden rows count too), however slow the machine.
  await page.waitForFunction(() => window.personalFixture?.answer !== undefined)
  await page.evaluate(() => window.personalFixture?.answer?.())
  await expect(page.locator('.msg.sophia:not(.typing)')).toHaveCount(5)
  await page.getByRole('button', { name: 'Unlock (fixture)' }).click()
  await expect(page.getByRole('button', { name: 'Sophia answered' })).toBeVisible()
  // Nothing jumped: the reader is where they stood, their own words in sight and her reply below them. And the line
  // stays: the list's resize, coming after, used to carry the reader to the end and take it away.
  await expect(page.locator('.msg.me').last()).toBeInViewport()
  // Fixed wait kept: negative check: the line stays after the list’s resize
  await page.waitForTimeout(500)
  await expect(page.getByRole('button', { name: 'Sophia answered' })).toBeVisible()
})

test('follow · words handed from Home before the space and its epoch are read show as waiting, then go', async ({
  page,
}) => {
  await page.goto(`${PAGE}?handed=${encodeURIComponent('Before it all loaded.')}&spaceAfter=1500&epochAfter=5000`)
  // Not lost from sight meanwhile: Personal says they wait.
  await expect(page.locator('.ps-composer .chat-line')).toContainText('Before it all loaded.')
  await expect.poll(() => sent(page), { timeout: 6000 }).toEqual(['Before it all loaded.'])
})

test('follow · a note at its most refuses another letter in its middle, losing nothing', async ({ page }) => {
  await page.goto(PAGE)
  const mine = page.locator('.msg.me').last()
  await mine.hover()
  await mine.locator('.note-this').click()
  const note = page.locator('#c-note-in')
  const full = `${'a'.repeat(45)}${'b'.repeat(45)}`
  await note.fill(full)
  await note.evaluate((n: HTMLInputElement) => n.setSelectionRange(45, 45))
  await page.keyboard.type('X')
  await expect(note).toHaveValue(full)
})

test('follow · a note counts in characters: 90 emoji fit, the 91st doesn’t', async ({ page }) => {
  await page.goto(PAGE)
  const mine = page.locator('.msg.me').last()
  await mine.hover()
  await mine.locator('.note-this').click()
  await page.locator('#c-note-in').fill('😊'.repeat(95))
  await expect(page.locator('#c-note-in')).toHaveValue('😊'.repeat(90))
})

test('follow · in a conversation that fits, a reply that came while away is simply there: no line, nothing stuck', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1300 })
  await page.goto(`${PAGE}?holdReply=1`)
  await field(page).fill('One more thing.')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Lock (fixture)' }).click()
  await page.waitForFunction(() => window.personalFixture?.answer !== undefined)
  await page.evaluate(() => window.personalFixture?.answer?.())
  await expect(page.locator('.msg.sophia:not(.typing)')).toHaveCount(5)
  await page.getByRole('button', { name: 'Unlock (fixture)' }).click()
  expect(await page.locator('.msgs').evaluate((l) => l.scrollHeight <= l.clientHeight)).toBe(true)
  await expect(page.locator('.msg.sophia').last()).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Sophia answered' })).toHaveCount(0)
})

test('personal · a day divider’s day is data at the label size, as dates and times are (Codex P2 on #241)', async ({
  page,
}) => {
  await page.goto('/personal.html?demo=1')
  const day = page.locator('.places .c3-day').first()
  await expect(day).toBeVisible()
  expect(await day.evaluate((el) => getComputedStyle(el).fontSize)).toBe('10.5px')
})

// Find matches whatever the accents, as the notes' search does (docs/plans/find-accents.md), and marks the words as
// they were written.
test('ease · Find matches whatever the accents, and marks the words as written', async ({ page }) => {
  await page.goto(PAGE)
  await field(page).fill('Un café con Lucía, mañana temprano.')
  await field(page).press('Enter')
  await expect(page.locator('.msg.me .body').last()).toHaveText('Un café con Lucía, mañana temprano.')
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await finder(page).fill('cafe')
  await expect(findCount(page)).toHaveText('1 of 1')
  await expect(page.locator('.msgs mark.current')).toHaveText('café')
  await finder(page).fill('MANANA')
  await expect(page.locator('.msgs mark.current')).toHaveText('mañana')
})

// Seams (docs/plans/dictation-and-notify-said.md): dictation that stops on the browser's error says why, in the
// composer's line, once per attempt; an error with no reason the person can act on says nothing, as before.

const stopped = [
  ['not-allowed', 'Sophia can’t hear you: the microphone is blocked for this site.'],
  ['no-speech', 'Didn’t catch anything. Try again.'],
  ['audio-capture', 'Sophia can’t hear you: the microphone isn’t available.'],
] as const

for (const [code, line] of stopped) {
  test(`seams · dictation stopped by the browser (${code}) says why under the field`, async ({ page }) => {
    await page.goto(`${PAGE}?speechError=${code}`)
    await page.getByRole('button', { name: 'Talk instead' }).click()
    await expect(page.locator('.ps-composer [role="status"]')).toHaveText(line)
    await expect(field(page)).toHaveValue('')
    await expect(page.getByRole('button', { name: 'Talk instead' })).toBeVisible()
  })
}

// `service-not-allowed` is the browser refusing its speech service, not this site's microphone; `network` can't stop
// recognition on the device (Luis, 2026-11-16): nothing to say.
for (const code of ['service-not-allowed', 'network', 'bad-grammar']) {
  test(`seams · an error with no reason to give (${code}) says nothing, as before`, async ({ page }) => {
    await page.goto(`${PAGE}?speechError=${code}`)
    await page.getByRole('button', { name: 'Talk instead' }).click()
    await expect(page.getByRole('button', { name: 'Talk instead' })).toBeVisible()
    // Fixed wait kept: negative check: no chat line follows the speech error
    await page.waitForTimeout(300)
    await expect(page.locator('.ps-composer .chat-line')).toHaveCount(0)
  })
}

test('seams · words heard before the error land, and the line says where they came from, not the error', async ({
  page,
}) => {
  await page.goto(`${PAGE}?speechError=no-speech&heard=${encodeURIComponent('call him on Friday')}`)
  await page.getByRole('button', { name: 'Talk instead' }).click()
  await expect(field(page)).toHaveValue('call him on Friday')
  await expect(page.locator('.ps-composer .chat-line')).toHaveText('From your voice · edit it or send')
})

test('seams · why dictation stopped goes with the next attempt, and with what you write', async ({ page }) => {
  await page.goto(`${PAGE}?speechError=no-speech`)
  const line = page.locator('.ps-composer .chat-line', { hasText: 'Didn’t catch anything' })
  await page.getByRole('button', { name: 'Talk instead' }).click()
  await expect(line).toBeVisible()
  await page.getByRole('button', { name: 'Talk instead' }).click()
  await expect(page.locator('.ps-composer .c3-wave')).toBeVisible()
  await expect(line).toHaveCount(0)
  await page.getByRole('button', { name: 'Stop listening' }).click()
  await page.goto(`${PAGE}?speechError=no-speech`)
  await page.getByRole('button', { name: 'Talk instead' }).click()
  await expect(line).toBeVisible()
  await field(page).fill('I’ll write it')
  await expect(line).toHaveCount(0)
})

// INC03-DES-001: a controlled space's messages, as the fixture's `controlled=1` presents them (the actual reader is
// crossed in app-personal-controlled.spec.ts): each status in the quiet line under its message, the kept answer opened
// by keyboard or touch, the stale line with Try again, all readable (the 4.5:1 floor) and within the column.
const CONTROLLED = `${PAGE}?controlled=1&stale=1`

async function controlledStatuses(page: Page) {
  const lines = page.locator('[data-control]')
  await expect(lines).toHaveText([
    'Withdrawn after her answer was published',
    'Held to replace an earlier message — not asked yet · answers are off',
    'Cancelled before it was sent to Sophia',
    'Withdrawn; work may already have started · cost not settled yet · Show the kept answer',
  ])
  await expect(page.locator('[data-recorded]')).toHaveCount(0)
  await expect(page.locator('[data-stale]')).toContainText('Couldn’t read the latest; the last full read ended at')
}

test('personal · a controlled space says how each answer stands, quietly, and its kept answer opens by keyboard', async ({
  page,
}) => {
  await page.goto(CONTROLLED)
  await controlledStatuses(page)
  const show = page.getByRole('button', { name: 'Show the kept answer' })
  await show.focus()
  await page.keyboard.press('Enter')
  const kept = page.locator('[data-kept]').filter({ visible: true })
  await expect(kept.locator('q').first()).toHaveText(
    'Tell them the date moves to Thursday, and why: the pilot needs a second region.',
  )
  await expect(page.getByRole('button', { name: 'Hide' })).toBeFocused()
  expect(await lowContrast(page, '.c3-space', '.c3-edge')).toEqual([])
  await page.keyboard.press('Enter')
  await expect(kept).toHaveCount(0)
  await page.locator('[data-stale]').getByRole('button', { name: 'Try again' }).click()
  expect(await pressed(page)).toContain('read again')
})

test('@phone personal · at 390 a controlled space’s statuses, its kept answer and the stale line fit, by touch', async ({
  page,
}) => {
  await page.goto(CONTROLLED)
  await controlledStatuses(page)
  await page.getByRole('button', { name: 'Show the kept answer' }).tap()
  await expect(page.locator('[data-kept]').filter({ visible: true })).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
  expect(await lowContrast(page, '.c3-space', '.c3-edge')).toEqual([])
})
