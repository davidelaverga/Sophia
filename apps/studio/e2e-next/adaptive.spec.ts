// The adaptive Home (docs/coordination/VIOLET-PILOT/GUARANTEES.md) on the pilot's Home fixture page: "why this" on every
// card, the person's corrections (pin, not this, a move) and a SIMULATED decider that reorders inside the guarantees.
// Simulated throughout: fictional people, no account, and the decider is a seeded generator, not a model
// (fixtures/next-home-decider.ts). Each behaviour is checked on a desk and on a phone.
import { expect, test, type Page } from '@playwright/test'
import { ON, sealed } from './support.ts'

let left: string[] = []
test.beforeEach(async ({ context }) => {
  left = await sealed(context)
})
test.afterEach(() => {
  expect(left).toEqual([])
})

const DEFAULT = ['decision', 'guest', 'permission', 'mention', 'reply']
const TITLE = { guest: 'Marco Pereira', permission: 'Claude Code asks', mention: 'door plan', reply: 'launch date' }
type Kind = keyof typeof TITLE

async function open(page: Page, query = '') {
  await page.goto(`${ON}/next-home.html${query}`)
  await expect(page.locator('[data-next] .vs-slot').first()).toBeVisible({ timeout: 20_000 })
}
/** The kinds of the cards in front, in the order of the document (the order the keyboard meets them). */
const order = (page: Page): Promise<string[]> =>
  page
    .locator('.vs-slot[data-slot]')
    .evaluateAll((slots) => slots.map((s) => (s.getAttribute('data-slot') ?? '').split(':')[0] ?? ''))
const slot = (page: Page, kind: Kind | 'decision') =>
  page.locator('.vs-slot', { hasText: kind === 'decision' ? 'Ship the retry' : TITLE[kind] })
const more = (page: Page, kind: Kind | 'decision') => slot(page, kind).getByRole('button', { name: 'About this card' })
const panel = (page: Page) => page.locator('.vh-pop')
const item = (page: Page, name: string) => panel(page).getByRole('menuitem', { name, exact: true })
async function choose(page: Page, kind: Kind, name: string) {
  await more(page, kind).click()
  await item(page, name).click()
  await expect(panel(page)).toHaveCount(0)
}
/** Everything the adaptive Home keeps in this browser, as one text. */
const kept = (page: Page): Promise<string> =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((key) => key.startsWith('sophia.next.home.'))
      .map((key) => `${key}=${localStorage.getItem(key) ?? ''}`)
      .join('\n'),
  )
/** Every running transition and entrance has ended: a card is where it will stay. */
const still = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const ending = document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime))
    await Promise.allSettled(ending.map((a) => a.finished))
  })
/** The same words in alphabetical order, to compare what is there whatever its order. */
const sorted = (words: readonly string[]): string[] => Array.from(words).sort((a, b) => a.localeCompare(b))
const changedBeside = (before: string[], after: string[]) => [1, 2, 3, 4].filter((i) => before[i] !== after[i]).length

const SIZES = [
  { name: 'on a desk', use: { viewport: { width: 1280, height: 800 } } },
  { name: 'on a phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
] as const

for (const size of SIZES) {
  test.describe(`the calm default and why this, ${size.name}`, () => {
    test.use(size.use)

    test('opens on the calm default order: what expires first, then the guest, the permission, the mention, the reply', async ({
      page,
    }) => {
      await open(page)
      expect(await order(page)).toEqual(DEFAULT)
      await expect(page.locator('[data-order]')).toHaveCount(0)
    })

    test('why this: every card says in one line why it stands there, opened in place and closed with Esc', async ({
      page,
    }) => {
      await open(page)
      await expect(page.getByRole('button', { name: 'About this card' })).toHaveCount(5)
      await expect(panel(page)).toHaveCount(0)
      await more(page, 'guest').click()
      await expect(panel(page).locator('[data-why]')).toHaveText(
        /Why this.*Someone is waiting to be let in, for \d+ min\./,
      )
      await expect(more(page, 'guest')).toHaveAttribute('aria-expanded', 'true')
      await expect(item(page, 'Pin')).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(panel(page)).toHaveCount(0)
      await expect(more(page, 'guest')).toBeFocused()
      // The line is made of signals: no word of the card is in it.
      await more(page, 'reply').click()
      await expect(panel(page).locator('[data-why]')).not.toContainText('launch')
      await page.keyboard.press('Escape')
      // The item a hard rule holds says so, and offers no correction (guarantees 1 and 2).
      await more(page, 'decision').click()
      await expect(panel(page).locator('[data-why]')).toContainText(/Expires in \d+ min: kept in front\./)
      await expect(panel(page).getByRole('menuitem')).toHaveCount(0)
    })
  })
}

for (const size of SIZES) {
  test.describe(`pin and not this, ${size.name}`, () => {
    test.use(size.use)

    test('pin: the card stands first beside the lead at once, is marked, and stays after a reload', async ({
      page,
    }) => {
      await open(page)
      await choose(page, 'mention', 'Pin')
      expect(await order(page)).toEqual(['decision', 'mention', 'guest', 'permission', 'reply'])
      await expect(slot(page, 'mention').locator('[data-mark="pinned"]')).toHaveText('Pinned')
      await expect(more(page, 'mention')).toBeFocused()
      await page.reload()
      await expect(slot(page, 'mention').locator('[data-mark="pinned"]')).toBeVisible()
      expect(await order(page)).toEqual(['decision', 'mention', 'guest', 'permission', 'reply'])
      await more(page, 'mention').click()
      await expect(panel(page).locator('[data-why]')).toContainText('You pinned this.')
      await item(page, 'Unpin').click()
      await expect(page.locator('[data-mark="pinned"]')).toHaveCount(0)
    })

    test('not this: the card is set aside at once, Undo puts it back where it was, and it stays aside after a reload', async ({
      page,
    }) => {
      await open(page)
      await choose(page, 'guest', 'Not this')
      expect(await order(page)).toEqual(['decision', 'permission', 'mention', 'reply'])
      const undo = page.locator('[data-undo]')
      await expect(undo).toContainText('Set aside.')
      await expect(undo.getByRole('button', { name: 'Undo' })).toBeFocused()
      await page.keyboard.press('Enter')
      expect(await order(page)).toEqual(DEFAULT)
      await expect(undo).toHaveCount(0)
      await choose(page, 'guest', 'Not this')
      await page.reload()
      await expect(page.locator('[data-next] .vs-slot').first()).toBeVisible()
      expect(await order(page)).toEqual(['decision', 'permission', 'mention', 'reply'])
      // It waits under "Everything waiting", says who set it aside, and comes back when asked.
      await page.getByRole('button', { name: 'Everything waiting (1)' }).click()
      const row = page.locator('[data-entry]', { hasText: TITLE.guest })
      await expect(row.locator('[data-aside]')).toContainText('Set aside by you.')
      await row.getByRole('button', { name: 'Bring back' }).click()
      expect(sorted(await order(page))).toEqual(sorted(DEFAULT))
    })
  })
}

for (const size of SIZES) {
  test.describe(`a move by the keyboard, ${size.name}`, () => {
    test.use(size.use)

    test('a move by the keyboard: "Move later" and "Move earlier" trade places at once and stay after a reload', async ({
      page,
    }) => {
      await open(page)
      await more(page, 'guest').click()
      await expect(item(page, 'Move earlier')).toHaveCount(0)
      await page.keyboard.press('ArrowDown')
      await expect(item(page, 'Move later')).toBeFocused()
      await page.keyboard.press('Enter')
      expect(await order(page)).toEqual(['decision', 'permission', 'guest', 'mention', 'reply'])
      await choose(page, 'reply', 'Move earlier')
      expect(await order(page)).toEqual(['decision', 'permission', 'guest', 'reply', 'mention'])
      await page.reload()
      await expect(page.locator('[data-next] .vs-slot').first()).toBeVisible()
      expect(await order(page)).toEqual(['decision', 'permission', 'guest', 'reply', 'mention'])
      await more(page, 'guest').click()
      await expect(panel(page).locator('[data-why]')).toContainText('You arranged this here.')
    })
  })
}

for (const size of SIZES) {
  test.describe(`a simulated decider, ${size.name}`, () => {
    test.use(size.use)

    test('a simulated decider reorders inside the guarantees: the hard item leads, nothing is lost, and it says Simulated', async ({
      page,
    }) => {
      await open(page, '?decider=sim')
      const first = await order(page)
      expect(first[0]).toBe('decision')
      expect(sorted(first)).toEqual(sorted(DEFAULT))
      expect(first).not.toEqual(DEFAULT)
      await expect(page.locator('[data-order="decision"]')).toHaveText(/^Simulated: a decider suggested this order/)
      // Guarantee 9: from visit to visit at most two places beside the lead change.
      let before = first
      for (const seed of [11, 23, 5]) {
        await open(page, `?decider=sim&seed=${String(seed)}`)
        const after = await order(page)
        expect(changedBeside(before, after), `${before.join()} -> ${after.join()}`).toBeLessThanOrEqual(2)
        expect(after[0]).toBe('decision')
        before = after
      }
    })

    test('the person’s word wins over the decider: a pin and "not this" hold whatever it suggests', async ({
      page,
    }) => {
      await open(page)
      await choose(page, 'reply', 'Pin')
      await choose(page, 'guest', 'Not this')
      for (const seed of [7, 11, 23]) {
        await open(page, `?decider=sim&seed=${String(seed)}`)
        const now = await order(page)
        expect(now.slice(0, 2)).toEqual(['decision', 'reply'])
        expect(now).not.toContain('guest')
      }
    })

    test('a decider that is late, or names what it was not offered, leaves the calm default, and Home says so', async ({
      page,
    }) => {
      await open(page, '?decider=late')
      expect(await order(page)).toEqual(DEFAULT)
      await expect(page.locator('[data-order="default"]')).toHaveText(/^Simulated: no suggestion came in time/)
      await open(page, '?decider=wild')
      expect(await order(page)).toEqual(DEFAULT)
      await expect(page.locator('[data-order="default"]')).toBeVisible()
    })
  })
}

for (const size of SIZES) {
  test.describe(`arrivals, ${size.name}`, () => {
    test.use(size.use)

    test('nothing moves after Home has opened: a new arrival goes to the end, marked new, and the rest keep their places', async ({
      page,
    }) => {
      await page.clock.install()
      await open(page, '?decider=sim&arrive=1')
      const before = await order(page)
      await page.clock.fastForward(21_000)
      await expect(page.locator('.vs-slot', { hasText: 'A late arrival' })).toBeVisible()
      const after = await order(page)
      expect(after.slice(0, 4)).toEqual(before.slice(0, 4))
      await expect(page.locator('.vs-slot', { hasText: 'A late arrival' }).locator('[data-mark="new"]')).toHaveText(
        'new',
      )
      expect(after.at(-1)).toBe('mention')
    })
  })
}

for (const size of SIZES) {
  test.describe(`what is kept, ${size.name}`, () => {
    test.use(size.use)

    test('what is kept in the browser is ids, kinds, places and times: never a word of a card', async ({ page }) => {
      await open(page, '?decider=sim')
      await choose(page, 'mention', 'Pin')
      await choose(page, 'guest', 'Not this')
      const text = await kept(page)
      expect(text).toContain('sophia.next.home.corrections:fixture')
      expect(text).toContain('sophia.next.home.feedback:fixture')
      expect(text).toContain('sophia.next.home.visit:fixture')
      for (const word of ['Marco', 'Pereira', 'Ship', 'retry', 'door', 'launch', 'Claude', 'lobby'])
        expect(text).not.toContain(word)
      const log = await page.evaluate(() => {
        const entries: unknown = JSON.parse(localStorage.getItem('sophia.next.home.feedback:fixture') ?? '[]')
        return (Array.isArray(entries) ? entries : []).map((entry: object) => ({
          keys: Object.keys(entry).join(),
          what: 'what' in entry ? String(entry.what) : '',
        }))
      })
      expect(log.length).toBeGreaterThanOrEqual(7)
      for (const entry of log)
        expect(sorted(entry.keys.split(','))).toEqual(['at', 'id', 'kind', 'order', 'place', 'what'])
      expect(log.map((e) => e.what)).toEqual(expect.arrayContaining(['shown', 'pinned', 'aside']))
    })
  })
}

test.describe('reordering by dragging, on a desk', () => {
  test('a card taken by its grip and dropped on another takes its place, and a card a hard rule holds is no place to drop', async ({
    page,
  }) => {
    await open(page)
    await still(page)
    await slot(page, 'reply').locator('.vs-card').hover()
    const grip = slot(page, 'reply').locator('[data-grip]')
    await expect(grip).toBeVisible()
    await grip.dragTo(slot(page, 'guest').locator('.vs-card'))
    await expect.poll(() => order(page)).toEqual(['decision', 'reply', 'guest', 'permission', 'mention'])
    await expect(page.locator('[data-drop], [data-dragging]')).toHaveCount(0)
    // The lead is held: it has no grip, and dropping on it moves nothing.
    await expect(slot(page, 'decision').locator('[data-grip]')).toHaveCount(0)
    await still(page)
    await slot(page, 'mention').locator('.vs-card').hover()
    await slot(page, 'mention').locator('[data-grip]').dragTo(slot(page, 'decision').locator('.vs-card'))
    expect(await order(page)).toEqual(['decision', 'reply', 'guest', 'permission', 'mention'])
    await page.reload()
    await expect(page.locator('[data-next] .vs-slot').first()).toBeVisible()
    expect(await order(page)).toEqual(['decision', 'reply', 'guest', 'permission', 'mention'])
  })
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('there is no grip: a move is "Move earlier" and "Move later", and every control is at least 40 px', async ({
    page,
  }) => {
    await open(page)
    await expect(page.locator('[data-grip]:visible')).toHaveCount(0)
    await more(page, 'permission').click()
    await expect(item(page, 'Move earlier')).toBeVisible()
    await expect(item(page, 'Move later')).toBeVisible()
    const small = await page.evaluate(
      () =>
        [...document.querySelectorAll('.vh-more, .vh-item')]
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0 && (r.width < 40 || r.height < 40)).length,
    )
    expect(small).toBe(0)
    await page.keyboard.press('Escape')
    // Wherever its card stands in the row, the panel stays inside the window.
    for (const kind of ['decision', 'guest', 'permission', 'mention', 'reply'] as const) {
      await more(page, kind).click()
      const box = await panel(page).boundingBox()
      expect(box?.x, kind).toBeGreaterThanOrEqual(0)
      expect((box?.x ?? 0) + (box?.width ?? 999), kind).toBeLessThanOrEqual(390)
      await page.keyboard.press('Escape')
    }
  })
})
