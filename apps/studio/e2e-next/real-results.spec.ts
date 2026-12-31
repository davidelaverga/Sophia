// What a service keeps of what Sophia made, on the finished sheets (docs/plans/real-results.md): laid out from plain data, changed by a newer record, and what is done
// with it told in one way. The records are samples (fixtures/records), laid out by the page's own code.
import { expect, test, type Page } from '@playwright/test'
import type { LearningRecord, OptionsRecord, WaysRecord, WorksRecord } from '../src/next/self/things/record.ts'
import { her, open, SIZES } from './self-support.ts'

test.setTimeout(90_000)
const FX = 'self=records'
/** What the fixture's page has for whoever tries it (fixtures/records.ts). */
interface OnTable {
  touched: readonly Told[]
  mended: readonly unknown[]
  lays: (record: unknown) => void
  opens: (id: string) => void
  sample: {
    (name: 'lamps'): OptionsRecord
    (name: 'tea'): WorksRecord
    (name: 'steep'): LearningRecord
    (name: 'shelf'): WaysRecord
  }
  uses: (id: string, steps: readonly { name: string; value: string }[]) => Promise<unknown>
  model: (id: string) => unknown
  herAt: (id: string) => unknown
  goals: (
    goals: readonly { id: string; what: string; dependsOn: readonly string[] }[],
    events: readonly { type: string; goal: string; at: number }[],
  ) => void
}
declare global {
  interface Window {
    records: OnTable
  }
}
interface Told {
  thing: string
  version: number
  seq: number
  by: string
  did: Record<string, unknown>
  state: { sequence?: number } | null
  ref: { id: string } | null
}
const sheet = (page: Page, id: string) => page.locator(`.self-thing[data-id="${id}"][data-open]`)
async function shows(page: Page, id: string): Promise<void> {
  await expect(page.locator('.self-tab[data-of="tea"], .self-thing[data-id="tea"]').first()).toBeAttached()
  await page.evaluate((is) => window.records.opens(is), id)
  await expect(sheet(page, id)).toBeVisible()
}
const told = (page: Page): Promise<Omit<Told, 'state' | 'ref'>[]> =>
  page.evaluate(() =>
    window.records.touched.map(({ thing, version, seq, by, did }) => ({ thing, version, seq, by, did })),
  )
/** The three lamps as a service would keep them, for another version to be made of them, and what the one version of them is. */
async function lamps(page: Page) {
  const was = await page.evaluate(() => window.records.sample('lamps'))
  const first = was.versions[0]
  return { was, first, is: first.is, options: first.is.options }
}
const lays = (page: Page, record: unknown): Promise<string> =>
  page.evaluate((is) => {
    try {
      window.records.lays(is)
      return ''
    } catch (e) {
      return e instanceof Error ? e.message : 'no error'
    }
  }, record)

test('options say where each is from, what wasn’t found and what isn’t as they wanted, and one is taken by all of it', async ({
  context,
}) => {
  const page = await open(context, FX)
  await shows(page, 'lamps')
  const all = sheet(page, 'lamps')
  await expect(all.locator('[data-option]')).toHaveCount(3)
  const pebble = all.locator('[data-option="pebble"]')
  await expect(pebble.locator('dd').last()).toHaveText('not found')
  await expect(pebble).toContainText('It doesn’t dim')
  await expect(pebble.getByRole('link')).toHaveAttribute('href', 'https://example.org/pebble')
  await expect(page.getByText('Press the one you want.')).toBeVisible()
  // Its answers are pressed as well as its picture; where it is from is not.
  const { x, y } = await pebble.locator('dl').evaluate((el) => {
    const r = el.getBoundingClientRect()
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  })
  await page.mouse.click(x, y)
  await expect(pebble.getByRole('button')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Press another one to change it.')).toBeVisible()
  expect(await told(page)).toEqual([
    { thing: 'lamps', version: 0, seq: 1, by: 'you', did: { is: 'choose', option: 'pebble' } },
  ])
  await all.locator('[data-option="arc"]').getByRole('button').focus()
  await page.keyboard.press('Enter')
  await expect(all.locator('[aria-pressed="true"]')).toContainText('Arc')
  expect((await told(page)).at(-1)).toMatchObject({ seq: 2, did: { option: 'arc' } })
})

test('the service has the last word, on what one took and on what one went back to', async ({ context }) => {
  const page = await open(context, FX)
  await shows(page, 'lamps')
  const all = sheet(page, 'lamps')
  await all.locator('[data-option="arc"]').getByRole('button').click()
  const { was, first, is, options } = await lamps(page)
  // It wasn't taken there: it isn't here.
  expect(await lays(page, was)).toBe('')
  await expect(all.locator('[aria-pressed="true"]')).toHaveCount(0)
  const cheaper = { ...first, what: 'Cheaper ones', is: { ...is, title: 'Under $50', options: options.slice(1, 2) } }
  expect(await lays(page, { ...was, versions: [first, cheaper] })).toBe('')
  await expect(all.locator('h2')).toHaveText('Under $50')
  await expect(all.locator('[data-option]')).toHaveCount(1)
  await page.getByRole('button', { name: 'The version before' }).click()
  await expect(all.locator('[data-option]')).toHaveCount(3)
  await page.getByRole('button', { name: 'Go back to this one' }).click()
  await expect(page.getByText('Version 3 of 3')).toBeVisible()
  expect((await told(page)).at(-1)).toMatchObject({ did: { is: 'back', to: 0 } })
  // It has another word for it: there are still two, and the last is the cheaper one.
  expect(await lays(page, { ...was, versions: [first, cheaper] })).toBe('')
  await expect(page.getByText('Version 2 of 2')).toBeVisible()
  await expect(all.locator('h2')).toHaveText('Under $50')
})

test('a page she built is used by hand and by her, and each is told by whom', async ({ context }) => {
  const page = await open(context, FX)
  await shows(page, 'tea')
  const tea = sheet(page, 'tea')
  await expect(tea).toHaveAttribute('data-runs', '')
  await expect(tea.locator('footer')).toContainText('You can try it. I couldn’t finish checking it.')
  // It is locked in: it has no origin, and reaches nothing of this page.
  await expect(tea.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts')
  const within = tea.frameLocator('iframe')
  await expect(within.getByText('Green tea, ready to start.')).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.records.model('tea') !== null)).toBe(true)
  await within.getByRole('slider').focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(within.getByText('5:00')).toBeVisible()
  // Where it came to rest, once.
  await expect
    .poll(() => told(page))
    .toEqual([
      { thing: 'tea', version: 0, seq: 1, by: 'you', did: { is: 'set', control: 'Minutes', value: 5, was: 3 } },
    ])
  const done = page.evaluate(() =>
    window.records.uses('tea', [
      { name: 'Tea', value: 'Mint' },
      { name: 'Minutes', value: '2' },
    ]),
  )
  // She is there where she presses.
  await expect.poll(() => page.evaluate(() => window.records.herAt('tea') !== null)).toBe(true)
  await expect(within.getByText('Mint tea, ready to start.')).toBeVisible()
  expect(await done).toMatchObject([{ ok: true }, { ok: true }])
  expect((await told(page)).slice(1).map(({ by, did }) => [by, did['control'], did['value']])).toEqual([
    ['sophia', 'Minutes', 2],
    ['sophia', 'Tea', 'Mint'],
  ])
  // One goes away and comes back: it begins anew, which nobody did, and it is heard as before.
  const before = (await told(page)).length
  await page.locator('#root .bar-places').getByRole('button', { name: /^Home/u }).click()
  await expect(tea).toBeHidden()
  await page
    .locator('#root .bar-places')
    .getByRole('button', { name: /^Personal/u })
    .click()
  await page.evaluate(() => window.records.opens('tea'))
  await expect(within.getByRole('slider')).toBeVisible()
  await expect.poll(() => page.evaluate(() => window.records.model('tea') !== null)).toBe(true)
  expect((await told(page)).length).toBe(before)
  await within.getByRole('button', { name: 'Start' }).click()
  await expect.poll(async () => (await told(page)).at(-1)?.did).toEqual({ is: 'press', control: 'Start' })
  await tea.getByRole('button', { name: 'Check it again' }).click()
  expect(await page.evaluate(() => window.records.mended)).toEqual([{ thing: 'tea', version: 0, what: 'check' }])
})

test('what isn’t a record, or runs a page of somebody else’s, is not laid on the table', async ({ context }) => {
  const page = await open(context, FX)
  await shows(page, 'lamps')
  const things = await page.locator('.self-thing').count()
  expect(await lays(page, { kind: 'works' })).toContain('schema: missing')
  const tea = await page.evaluate(() => window.records.sample('tea'))
  const [is] = tea.versions
  const elsewhere = { ...is, is: { ...is.is, page: { ...is.is.page, url: 'https://example.com/tea.html' } } }
  expect(await lays(page, { ...tea, id: 'other', versions: [elsewhere] })).toContain(
    'versions[0].is.page.url: a page of http',
  )
  expect(await page.locator('.self-thing').count()).toBe(things)
})

for (const size of [SIZES[0], SIZES[1], SIZES[3]])
  test(`nothing of them is cut off or lies on anything else at ${String(size.width)}`, async ({ context }) => {
    const page = await open(context, FX, size)
    await shows(page, 'lamps')
    const wide = await sheet(page, 'lamps').evaluate((el) => [el.scrollWidth, el.clientWidth])
    expect(wide[0]).toBeLessThanOrEqual(wide[1] ?? 0)
    await shows(page, 'tea')
    await expect(her(page)).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const foot = document.querySelector('.self-thing[data-open] footer')?.getBoundingClientRect()
          const beside = document.querySelector('.self-margin')?.getBoundingClientRect()
          if (!foot || !beside) return 'nothing there'
          const isOver =
            foot.right > beside.left &&
            foot.left < beside.right &&
            foot.bottom > beside.top + 1 &&
            foot.top < beside.bottom
          return isOver || foot.right > window.innerWidth ? 'over' : 'fits'
        }),
      )
      .toBe('fits')
  })

test('four of them are seen at once, each a line', async ({ context }) => {
  const page = await open(context, FX)
  await shows(page, 'lamps')
  const { was, first, is, options } = await lamps(page)
  const four = [
    ...options,
    { ...options[0], id: 'bow', name: 'Bow', says: ['$70 with the bulb in it', 'Warm', '150 cm'] },
  ]
  expect(await lays(page, { ...was, id: 'four', versions: [{ ...first, is: { ...is, options: four } }] })).toBe('')
  const all = sheet(page, 'four')
  await expect(all.locator('[data-option]').last()).toBeInViewport({ ratio: 1 })
  const tops = await all
    .locator('[data-option] dl > :first-child')
    .evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().x)))
  expect(new Set(tops).size).toBe(1)
})

test('a report has its answer first, each part opens in its place, and its pages are a press away', async ({
  context,
}) => {
  const page = await open(context, FX)
  await shows(page, 'kettle')
  const all = sheet(page, 'kettle')
  await expect(all.locator('h2')).toHaveText('Boil it once a month with vinegar and water, and pour it out.')
  const part = all.getByRole('button', { name: /^Half and half is enough/u })
  await expect(part).toHaveAttribute('aria-expanded', 'false')
  await expect(all.getByRole('table')).toBeHidden()
  await part.focus()
  await page.keyboard.press('Enter')
  await expect(all.getByRole('table')).toBeVisible()
  await expect(all.getByRole('cell', { name: 'Once a month' })).toBeInViewport()
  await part.click()
  await expect(part).toHaveAttribute('aria-expanded', 'false')
  // What has nothing behind it is only said.
  await expect(all.getByText('Not settled')).toBeVisible()
  await expect(all.getByRole('button', { name: /^Not settled/u })).toHaveCount(0)
  await expect(all.getByRole('link', { name: 'example.org' })).toHaveAttribute('href', 'https://example.org/kettle')
})

for (const size of [SIZES[0], SIZES[3]])
  test(`what another one can go on from is taken along from its first screen, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, FX, size)
    await shows(page, 'tea-package')
    const all = sheet(page, 'tea-package')
    await expect(all.getByRole('button', { name: /^What has to exist at the end 3/u })).toBeVisible()
    const takes = all.getByRole('link', { name: 'Download the folder' })
    await takes.scrollIntoViewIfNeeded()
    await expect(takes).toBeInViewport()
    await expect(takes).toHaveAttribute('href', /\/v1\/records\/tea\.html$/u)
    // What is only looked at isn't pressed.
    await expect(all.locator('.self-cuts button')).toHaveCount(0)
    const wide = await all.evaluate((el) => [el.scrollWidth, el.clientWidth])
    expect(wide[0]).toBeLessThanOrEqual(wide[1] ?? 0)
  })

test('of what is explained all there is stands in one line, and another part is asked for there', async ({
  context,
}) => {
  const page = await open(context, FX)
  await shows(page, 'bitter')
  const all = sheet(page, 'bitter')
  await expect(all.locator('[aria-current="step"]')).toHaveText('The minutes')
  await all.getByRole('button', { name: 'How hot' }).click()
  expect((await told(page)).at(-1)).toMatchObject({ thing: 'bitter', by: 'you', did: { is: 'part', part: 'heat' } })
  const within = all.frameLocator('iframe')
  await expect.poll(() => page.evaluate(() => window.records.model('bitter') !== null)).toBe(true)
  await within.getByRole('slider').focus()
  await page.keyboard.press('ArrowRight')
  await expect
    .poll(async () => (await told(page)).at(-1)?.did)
    .toEqual({ is: 'set', control: 'Minutes', value: 4, was: 3 })
})

test('of slides what is another says so, one goes through them, and each that is looked at is told', async ({
  context,
}) => {
  const page = await open(context, FX)
  await shows(page, 'floor')
  const all = sheet(page, 'floor')
  const name = all.locator('.self-slide-name')
  // It begins where the last version is another than the one before.
  await expect(name).toHaveText('3 Most of them are fetched on ThursdayChanged')
  await all.getByRole('button', { name: '4. Try it for a month, and count again' }).click()
  await expect(name).toHaveText('4 Try it for a month, and count again')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowLeft')
  await expect(all.locator('[aria-current]')).toHaveAccessibleName('2. Forty cups a day are fetched from downstairs')
  expect((await told(page)).map(({ did }) => did['part'])).toEqual(['try', 'days', 'cups'])
  // A press on the large one goes on.
  await all.locator('.self-slide').click()
  await expect(name).toContainText('3 Most of them')
  await page.getByRole('button', { name: 'The version before' }).click()
  await expect(all.getByRole('button', { name: '3. Most of them are fetched on Monday' })).toBeVisible()
  await expect(all.locator('[data-changed]')).toHaveCount(0)
})

test('a lesson is set by hand, all of it is seen once one asks, and the service has the last word', async ({
  context,
}) => {
  const page = await open(context, FX)
  await shows(page, 'steep')
  const all = sheet(page, 'steep')
  await expect(all.locator('.self-observed strong')).toHaveText('7 of 10')
  await all.getByRole('slider', { name: 'Minutes in the water' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(all.locator('.self-observed strong')).toHaveText('8.5 of 10')
  await all.getByRole('button', { name: /^See all of them at once/u }).click()
  await expect(all.locator('.self-bars [aria-pressed="true"]')).toHaveAccessibleName('5 min: 8.5 of 10')
  await all.getByRole('button', { name: '1 min: 2.5 of 10' }).click()
  await expect(all.locator('.self-observed')).toContainText('Its colour is there')
  expect((await told(page)).map(({ did }) => did)).toEqual([
    { is: 'set', control: 'minutes', value: 3, was: 2 },
    { is: 'part', part: 'all' },
    { is: 'set', control: 'minutes', value: 0, was: 3 },
  ])
  // Each says on which use of it it was done, and exactly which lesson that is.
  const each = await page.evaluate(() => window.records.touched.map(({ state, ref }) => [state?.sequence, ref?.id]))
  expect(each).toEqual([
    [0, 'lesson-steep'],
    [1, 'lesson-steep'],
    [2, 'lesson-steep'],
  ])
  // The next record says otherwise: it is as that says, and what one asked to see stays only if it says so.
  const was = await page.evaluate(() => window.records.sample('steep'))
  expect(await lays(page, was)).toBe('')
  await expect(all.locator('.self-observed strong')).toHaveText('7 of 10')
  await expect(all.locator('.self-bars')).toHaveCount(0)
})

test('one takes a way it could look once that is painted, and what couldn’t be painted says why', async ({
  context,
}) => {
  const page = await open(context, FX)
  await shows(page, 'shelf')
  const all = sheet(page, 'shelf')
  await expect(all.getByRole('button', { name: /^Low/u })).toBeDisabled()
  await expect(page.getByText('Press the one you want built.')).toBeVisible()
  await all.getByRole('button', { name: /^On the wall/u }).click()
  await expect(all.locator('[aria-pressed="true"]')).toContainText('On the wall')
  await expect(page.getByText('Press another one to have it made that way.')).toBeVisible()
  expect((await told(page)).at(-1)).toMatchObject({ thing: 'shelf', did: { is: 'choose', option: 'wall' } })
  const was = await page.evaluate(() => window.records.sample('shelf'))
  const [first] = was.versions
  const ways = first.is.ways.map((one) =>
    one.id === 'low' ? { ...one, failed: 'The window is too high for it' } : one,
  )
  expect(await lays(page, { ...was, versions: [{ ...first, is: { ways, taken: 'wall' } }] })).toBe('')
  await expect(all.getByRole('button', { name: /^Low/u })).toContainText('The window is too high for it')
  await expect(all.locator('[aria-pressed="true"]')).toContainText('On the wall')
})

test('under each sheet stands whether it was checked, for the version one looks at', async ({ context }) => {
  const page = await open(context, FX)
  await shows(page, 'kettle')
  await expect(sheet(page, 'kettle').locator('footer')).toHaveText('Checked: all three pages were opened, and say so')
  await shows(page, 'floor')
  const deck = sheet(page, 'floor')
  await expect(deck.locator('footer')).toContainText('It’s there. I couldn’t finish checking it.')
  await deck.getByRole('button', { name: 'Check it again' }).click()
  expect(await page.evaluate(() => window.records.mended)).toEqual([{ thing: 'floor', version: 1, what: 'check' }])
  // Of the one before nobody said anything.
  await page.getByRole('button', { name: 'The version before' }).click()
  await expect(deck.locator('footer')).toHaveCount(0)
})

test('by her name stands what waits for another, and that a change was heard before it is in it', async ({
  context,
}) => {
  const page = await open(context, FX)
  await shows(page, 'lamps')
  const runs = page.getByRole('list', { name: 'What is running now' }).getByRole('listitem')
  const tells = (...more: readonly { type: string; goal: string }[]) =>
    page.evaluate((all) => {
      const at = Date.now()
      const goals = [
        { id: 'a', what: 'The search', dependsOn: [] },
        { id: 'b', what: 'The plan', dependsOn: ['a'] },
      ]
      window.records.goals(
        goals,
        all.map((one, i) => ({ ...one, at: at - 1000 + i })),
      )
    }, more)
  const [a, b] = [(type: string) => ({ type, goal: 'a' }), (type: string) => ({ type, goal: 'b' })]
  const begun = [a('accepted'), b('accepted'), a('running')]
  await tells(...begun)
  await expect(runs).toHaveText([/^The search/u, /^The plan · waits for “The search”/u])
  await tells(...begun, a('steer.received'))
  await expect(runs.first()).toContainText('The search · your change goes in next')
  await tells(...begun, a('steer.received'), a('steer.incorporated'), a('submitted'))
  await expect(runs.first()).toContainText('The search · being checked')
  await tells(...begun, a('submitted'), a('complete'), b('running'))
  await expect(runs).toHaveText([/^The plan/u])
  await expect(runs.first()).not.toContainText('waits')
})
