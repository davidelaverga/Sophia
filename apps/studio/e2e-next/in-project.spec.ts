// Sophia inside a project (docs/plans/sophia-in-projects.md): what its own records say is answered there, at the foot, and she goes to each thing
// she tells of, in the section that has it; and a talk that began on Home goes on there, for that person alone. The voice is simulated.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { listed, ON, PROJECT, signedIn } from './support.ts'

test.setTimeout(75_000)
const DESK = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 844 }
const FX = '?work=lost&clean=1&scene=1&fx=map,map=many,map=here,map=at-11'
const CHECKLIST = 'Hand the checklist to the new admin'

async function open(context: BrowserContext, view: string, size = DESK, more = ''): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(`${ON}/p/${PROJECT}/${view}${FX}${more}`)
  await expect(field(page)).toBeVisible({ timeout: 25_000 })
  return page
}
const field = (page: Page) => page.getByRole('combobox', { name: /Find something on the map/u })
const says = (page: Page) => page.getByRole('complementary', { name: 'Sophia, to you' })
const told = (page: Page) => page.locator('.map .piece[data-read]')
async function ask(page: Page, question: string): Promise<void> {
  await field(page).fill(question)
  await page.keyboard.press('Enter')
}
/** From now on: how near her light came to each piece while she told of it, by its key. */
const follows = (page: Page) =>
  page.evaluate(() => {
    const near: Record<string, number> = {}
    Object.assign(window, { near })
    setInterval(() => {
      const [her, el] = ['.map-lamp > .her-orb', '.map .piece[data-read]'].map((one) =>
        document.querySelector<HTMLElement>(one),
      )
      const [is, piece] = [her?.getBoundingClientRect(), el?.getBoundingClientRect()]
      if (!is || !piece) return
      const [x, y] = [is.x + is.width / 2, is.y + is.height / 2]
      const far = Math.hypot(Math.max(piece.x - x, 0, x - piece.right), Math.max(piece.y - y, 0, y - piece.bottom))
      const key = el?.dataset['key'] ?? ''
      near[key] = Math.min(near[key] ?? Infinity, Math.round(far))
    }, 40)
  })
const nearest = (page: Page): Promise<number[]> =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as `follows` has it
  page.evaluate(() => Object.values((window as unknown as { near: Record<string, number> }).near))
/** What was asked for by the page beyond reading. */
const sent = async (page: Page): Promise<string[]> =>
  (await listed(page)).requests.filter(({ method }) => method !== 'GET').map(({ url }) => url)

for (const size of [DESK, PHONE])
  test(`what waits on one is said there, and she goes from one thing to the next, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'work', size)
    const before = await sent(page)
    await follows(page)
    await ask(page, 'What waits on me?')
    await expect(says(page)).toContainText('wait on you. This one first', { timeout: 10_000 })
    await expect(says(page)).toContainText('This is only for you.')
    await expect(told(page)).toHaveAttribute('aria-label', new RegExp(CHECKLIST, 'u'), { timeout: 10_000 })
    // Said, she is by the section's name again, and in a while that is there as it was.
    await expect(told(page)).toHaveCount(0, { timeout: 15_000 })
    const near = await nearest(page)
    expect(near.length).toBeGreaterThan(1)
    for (const far of near) expect(far).toBeLessThan(40)
    await expect(says(page)).toHaveCount(0, { timeout: 15_000 })
    await expect(page.getByRole('heading', { name: 'Tasks', exact: true }).first()).toBeVisible()
    expect(await sent(page)).toEqual(before)
  })

test('what another section has is gone to', async ({ context }) => {
  const page = await open(context, 'knowledge')
  await ask(page, 'What is stuck?')
  await expect(page).toHaveURL(/\/work\b/u, { timeout: 10_000 })
  await expect(told(page)).toHaveCount(1, { timeout: 15_000 })
  await ask(page, 'Where is the report on support tickets?')
  await expect(page).toHaveURL(/\/knowledge\b/u, { timeout: 10_000 })
  await expect(told(page)).toContainText('Support tickets', { timeout: 15_000 })
})

/** Where all that one has seen already is: the section's name, what is by it, and what the section has by its names. */
const places = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.map-top h2, .map-as > .pill, .land-name, .above-name')]
      .filter((el) => el.checkVisibility({ visibilityProperty: true }))
      .map((el) => {
        const { x, y } = el.getBoundingClientRect()
        return `${el.className || el.textContent}: ${String(Math.round(x))} ${String(Math.round(y))}`
      }),
  )
/** What of the section her words, or what the talk is by, are over. */
const covered = (page: Page) =>
  says(page).evaluate((el) => {
    const parts = [...el.querySelectorAll('.ht-said p, .ht-row button, .ht-only')].map((one) =>
      one.getBoundingClientRect(),
    )
    return [...document.querySelectorAll('.map .piece, .map .land-name, .map .above-name, .map .land-more')]
      .filter((one) => one.checkVisibility({ visibilityProperty: true }))
      .filter((one) => {
        const r = one.getBoundingClientRect()
        return parts.some((p) => r.left < p.right && r.right > p.left && r.top < p.bottom && r.bottom > p.top)
      })
      .map((one) => one.textContent)
  })
/** What each section answers by itself. */
const ASKED = {
  goals: 'How are we doing?',
  work: 'What waits on me?',
  knowledge: 'Where is the report on support tickets?',
  updates: 'What is new?',
} as const
/** How high the bar is, and from where. */
const bar = (page: Page) =>
  page
    .locator('.map .ledge-goo > div')
    .first()
    .evaluate((el) => {
      const { y, height } = el.getBoundingClientRect()
      return [y, height]
    })
const CASES = [
  ...Object.entries(ASKED).map(([view, question]) => ({ view, question, size: DESK })),
  { view: 'work', question: ASKED.work, size: PHONE },
  { view: 'goals', question: ASKED.goals, size: PHONE },
]
for (const { view, question, size } of CASES)
  test(`she speaks at the foot: nothing one has seen moves for it, nor is under it, in ${view} at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, view, size)
    await expect(page.locator('.map .land-name').first()).toBeVisible({ timeout: 25_000 })
    await page.waitForTimeout(2500)
    const [was, stood] = [await places(page), await bar(page)]
    expect(was.length).toBeGreaterThan(2)
    await ask(page, question)
    const words = says(page).locator('.ht-said[data-who="sophia"]')
    await expect(words).toBeVisible({ timeout: 10_000 })
    await expect(says(page)).toContainText('This is only for you.')
    // As they have come in.
    await page.waitForTimeout(600)
    const top = () => words.evaluate((one) => one.getBoundingClientRect().y)
    const began = await top()
    await page.waitForTimeout(1800)
    expect(Math.abs((await top()) - began)).toBeLessThan(3)
    expect(await places(page)).toEqual(was)
    // On a phone it is on the bar, which comes up by its one line, from the same foot.
    if (size === DESK) expect(await covered(page)).toEqual([])
    const [y = 0, height = 0] = await bar(page)
    const [stoodAt = 0, tall = 0] = stood
    expect(Math.abs(y + height - stoodAt - tall)).toBeLessThan(8)
    expect(height).toBeLessThan(110)
  })

test('what she names out of sight on a phone is brought in, and is left there', async ({ context }) => {
  const page = await open(context, 'knowledge', PHONE)
  const report = page.locator('.map .piece[data-key]', { hasText: 'Support tickets in the pilot' })
  await expect(report).not.toBeInViewport()
  await ask(page, 'Where is the report on support tickets?')
  await expect(says(page)).toContainText('Here it is.', { timeout: 10_000 })
  await expect(report).toHaveAttribute('data-read', /.*/u, { timeout: 5000 })
  // Seen, and neither under the bar nor under the section's name.
  const free = () =>
    report.evaluate((el) => {
      const { top, bottom } = el.getBoundingClientRect()
      const foot = document.querySelector('.map .ledge-goo > div')?.getBoundingClientRect().top ?? 0
      return top > 150 && bottom < foot
    })
  await expect.poll(free, { timeout: 5000 }).toBe(true)
  await expect(says(page)).toHaveCount(0, { timeout: 15_000 })
  expect(await free()).toBe(true)
})

test('one goes on by hand and she lets go of it; and Esc puts it away', async ({ context }) => {
  const page = await open(context, 'work')
  await ask(page, 'What is under way?')
  await expect(told(page)).toHaveCount(1, { timeout: 10_000 })
  await page.locator('.map .piece[data-read]').click()
  await expect(page.locator('.map-side')).toBeVisible()
  await expect(told(page)).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(says(page)).toHaveCount(0)
  // What was asked last is what goes on.
  await ask(page, 'What waits on me?')
  await ask(page, 'Who is checking the translations?')
  await expect(says(page)).toContainText('Lucía is on it.', { timeout: 10_000 })
  await expect(told(page)).toContainText('Check the translations', { timeout: 10_000 })
  await page.waitForTimeout(3000)
  await expect(says(page)).toContainText('Lucía is on it.')
})

test('what the records don’t say goes on as it did', async ({ context }) => {
  const page = await open(context, 'work')
  await ask(page, 'How should we price it for small teams?')
  await expect.poll(() => sent(page), { timeout: 10_000 }).not.toHaveLength(0)
  await expect(says(page)).toHaveCount(0)
})

test('a talk from Home goes on in the project, for that person alone, and is over as they join the call', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await page.setViewportSize(DESK)
  await page.goto(`${ON}/${FX.replace('?', '?demo=1&')},self=goes`)
  await page.getByRole('button', { name: 'Talk or write to Sophia' }).click({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Talk', exact: true }).click()
  await expect(page).toHaveURL(new RegExp(`/p/${PROJECT}/`, 'u'), { timeout: 40_000 })
  await expect(says(page)).toContainText('This is only for you.', { timeout: 15_000 })
  await expect(says(page).getByRole('button', { name: 'Hang up' })).toBeVisible()
  // The room has a name for her too, which is of the call: both at once would say two things.
  await expect(page.locator('.her-name')).toBeHidden()
  // What the board of the room says already is told from there: she leaves the table, small, for its line.
  await expect(says(page)).toContainText('hand the checklist to the new admin', { timeout: 15_000 })
  const wide = () => page.locator('.room-stage > .light > .her-orb').evaluate((el) => el.getBoundingClientRect().width)
  await expect.poll(wide, { timeout: 10_000 }).toBeLessThan(80)
  await page.getByRole('button', { name: /^Join the call/u }).click()
  await expect(says(page)).toHaveCount(0, { timeout: 15_000 })
  await expect(page.getByRole('button', { name: 'Hang up' })).toHaveCount(0)
})
