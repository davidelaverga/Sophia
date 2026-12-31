// The person's own table with a service of results behind it (docs/plans/results-from-a-service.md): over HTTP, with the page's own code (next/self/results) and the service of
// live/results.mjs, that the preview serves with the samples. Each test has a table of its own, and has it say something or not answer (live/tried-table.mjs).
import { expect, test, type APIRequestContext, type Page } from '@playwright/test'
import type { LearningRecord, OptionsRecord, ThingRecord } from '../src/next/self/things/record.ts'
import { ON } from './support.ts'
import { her, open, SIZES } from './self-support.ts'

test.setTimeout(90_000)
interface Has {
  told: readonly { thing: string; did: Record<string, unknown> }[]
  mended: readonly unknown[]
  records: { lamps: OptionsRecord; steep: LearningRecord } & Record<string, ThingRecord>
}
interface Asked {
  /** All the others are thrown away. */
  only?: readonly string[]
  puts?: ThingRecord
  throws?: string
  raw?: unknown
  goals?: unknown
  away?: boolean
}
/** A table that no other test has, with the lamps and the lesson on it. */
async function table(request: APIRequestContext) {
  const name = `t-${crypto.randomUUID()}`
  const tries = async (asked: Asked = {}): Promise<Has> => {
    const answer = await request.post(`${ON}/results/${name}/try`, { data: asked })
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- as live/tried-table.mjs has it
    return (await answer.json()) as Has
  }
  await tries({ only: ['lamps', 'steep'] })
  return {
    fx: `self=results,table=${name}`,
    tries,
    taken: async () => (await tries()).records.lamps.versions.at(-1)?.is.taken,
  }
}
const sheet = (page: Page, id: string) => page.locator(`.self-thing[data-id="${id}"][data-open]`)
const tab = (page: Page, name: string) => page.locator('.self-tab').filter({ hasText: name })
async function shows(page: Page, id: string, name: string): Promise<void> {
  await tab(page, name).click()
  await expect(sheet(page, id)).toBeVisible()
}
const lamp = (page: Page, id: string) => sheet(page, 'lamps').locator(`[data-option="${id}"]`).getByRole('button')
const isTaken = (page: Page, id: string) => expect(lamp(page, id)).toHaveAttribute('aria-pressed', 'true')

test('what one takes is kept, is taken in the other window too, and is there after it is opened again', async ({
  context,
  request,
}) => {
  const { fx, tries } = await table(request)
  const page = await open(context, fx)
  const other = await context.newPage()
  await other.setViewportSize(SIZES[0])
  await other.goto(page.url())
  // What was there already isn't news: it lies there, and nothing is in front of what one came for.
  await expect(tab(page, 'Lamps to read by')).toBeVisible()
  await expect(page.locator('.self-thing[data-open]')).toHaveCount(0)
  await expect(page.locator('[data-news]')).toHaveCount(0)
  await shows(page, 'lamps', 'Lamps to read by')
  await shows(other, 'lamps', 'Lamps to read by')
  await lamp(page, 'pebble').click()
  await isTaken(other, 'pebble')
  await isTaken(page, 'pebble')
  await lamp(other, 'arc').click()
  await isTaken(page, 'arc')
  const { told } = await tries()
  expect(told.map(({ did }) => did)).toEqual([
    { is: 'choose', option: 'pebble' },
    { is: 'choose', option: 'arc' },
  ])
  await page.reload()
  await shows(page, 'lamps', 'Lamps to read by')
  await isTaken(page, 'arc')
})

test('what can’t go waits and is said, and goes by itself once it is answered again', async ({ context, request }) => {
  const { fx, tries, taken } = await table(request)
  const page = await open(context, fx)
  await shows(page, 'lamps', 'Lamps to read by')
  await tries({ away: true })
  await lamp(page, 'pebble').click()
  await lamp(page, 'post').click()
  await expect(her(page)).toContainText('Lamps to read by')
  await expect(her(page)).toContainText('not saved yet, trying again')
  // It is as one left it, whatever is heard meanwhile.
  await isTaken(page, 'post')
  // That nobody answers is said once, and there it is said already.
  await page.waitForTimeout(8500)
  await expect(her(page)).not.toContainText('can’t be reached')
  // It would be lost: the browser asks before one leaves.
  const asks = page.waitForEvent('dialog')
  await page.evaluate(() => setTimeout(() => window.location.reload(), 0))
  const dialog = await asks
  expect(dialog.type()).toBe('beforeunload')
  await dialog.dismiss()
  expect(await taken()).toBeNull()
  await tries({ away: false })
  await expect(her(page)).not.toContainText('not saved yet, trying again', { timeout: 40_000 })
  await isTaken(page, 'post')
  const { told, records } = await tries()
  expect([told.map(({ did }) => did['option']), records.lamps.versions[0]?.is.taken]).toEqual([
    ['pebble', 'post'],
    'post',
  ])
})

test('without a connection it says why it waits, and it goes as soon as there is one', async ({ context, request }) => {
  const { fx, taken } = await table(request)
  const page = await open(context, fx)
  await shows(page, 'lamps', 'Lamps to read by')
  await context.setOffline(true)
  await lamp(page, 'pebble').click()
  await expect(her(page)).toContainText('will be saved once you’re online')
  await context.setOffline(false)
  await expect.poll(taken, { timeout: 10_000 }).toBe('pebble')
  await expect(her(page)).not.toContainText('saved')
  await isTaken(page, 'pebble')
  // Nothing waits any more: one leaves without being asked.
  await page.reload()
  await shows(page, 'lamps', 'Lamps to read by')
  await isTaken(page, 'pebble')
})

test('what the service won’t keep is as it was, and she says why', async ({ context, request }) => {
  const { fx, tries } = await table(request)
  const page = await open(context, fx)
  await shows(page, 'lamps', 'Lamps to read by')
  const { lamps } = (await tries({ away: true })).records
  await lamp(page, 'pebble').click()
  await expect(her(page)).toContainText('not saved yet, trying again')
  const [first] = lamps.versions
  const cheaper = { ...first, what: 'Cheaper ones', is: { ...first.is, options: first.is.options.slice(1, 2) } }
  await tries({ puts: { ...lamps, versions: [first, cheaper] } })
  await tries({ away: false })
  await expect(her(page)).toContainText('Your change to “Lamps to read by” wasn’t saved', { timeout: 40_000 })
  await expect(her(page)).toContainText('There is a newer version of it now.')
  await expect(sheet(page, 'lamps').locator('[data-option]')).toHaveCount(1)
  await expect(lamp(page, 'pebble')).toHaveAttribute('aria-pressed', 'false')
})

test('something new comes to the front where nothing is, and waits by its name otherwise', async ({
  context,
  request,
}) => {
  const { fx, tries } = await table(request)
  const page = await open(context, fx)
  await expect(tab(page, 'Lamps to read by')).toBeVisible()
  const { lamps } = (await tries()).records
  await tries({ puts: { ...lamps, id: 'desk', name: 'Lamps for the desk' } })
  await expect(sheet(page, 'desk')).toBeVisible()
  await tries({ puts: { ...lamps, id: 'hall', name: 'Lamps for the hall' } })
  await expect(tab(page, 'Lamps for the hall').locator('[data-news="ready"]')).toHaveText('Ready')
  await expect(sheet(page, 'desk')).toBeVisible()
  await shows(page, 'hall', 'Lamps for the hall')
  await expect(page.locator('[data-news]')).toHaveCount(0)
  // Thrown away, it isn't there any more, though one was looking at it.
  await tries({ throws: 'hall' })
  await expect(page.locator('[data-id="hall"]')).toHaveCount(0)
  await expect(tab(page, 'Lamps for the hall')).toHaveCount(0)
  await expect(tab(page, 'Lamps for the desk')).toBeVisible()
})

test('one that is ready is seen however many there are, and however long ago it was begun', async ({
  context,
  request,
}) => {
  const { fx, tries } = await table(request)
  const { lamps } = (await tries()).records
  for (const name of ['One', 'Two', 'Three', 'Four', 'Five', 'Six']) await tries({ puts: { ...lamps, id: name, name } })
  const page = await open(context, fx)
  await expect(page.locator('.self-rest')).toContainText('more')
  await page.locator('.self-tab:visible').last().click()
  await expect(page.locator('.self-thing[data-open]')).toBeVisible()
  const [first] = lamps.versions
  await tries({
    puts: { ...lamps, id: 'old', name: 'Begun long ago', versions: [{ ...first, at: '2026-01-02T10:00:00Z' }] },
  })
  await expect(tab(page, 'Begun long ago').locator('[data-news="ready"]')).toBeVisible()
})

test('what one has in hand stays there, whatever comes meanwhile', async ({ context, request }) => {
  const { fx, tries } = await table(request)
  const page = await open(context, fx)
  const { steep } = (await tries()).records
  await shows(page, 'steep', steep.name)
  const slider = sheet(page, 'steep').getByRole('slider', { name: 'Minutes in the water' })
  // Once it stands still.
  await slider.hover()
  const at = await slider.boundingBox()
  if (!at) throw new Error('it isn’t seen')
  const y = at.y + at.height / 2
  await page.mouse.move(at.x + at.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(at.x + at.width - 2, y, { steps: 6 })
  const last = await slider.inputValue()
  expect(last).toBe('4')
  const [first] = steep.versions
  const state = { ...first.is.state, step: 0, sequence: first.is.state.sequence + 1 }
  await tries({ puts: { ...steep, name: 'How long', versions: [{ ...first, is: { ...first.is, state } }] } })
  await expect(sheet(page, 'steep')).toHaveAttribute('aria-label', 'How long')
  await expect(slider).toHaveValue(last)
  await page.mouse.up()
  // It is told on what there is now, and so it is kept.
  const now = async () => (await tries()).records.steep.versions[0]?.is.state
  await expect.poll(now).toMatchObject({ step: Number(last), sequence: state.sequence + 1 })
  await expect(slider).toHaveValue(last)
})

test('one that can’t be laid is left out, and all the others are there', async ({ context, request }) => {
  const { fx, tries } = await table(request)
  const page = await open(context, fx)
  await expect(tab(page, 'Lamps to read by')).toBeVisible()
  const { lamps } = (await tries()).records
  await tries({
    raw: { is: 'record', record: { ...lamps, id: 'odd', name: 'Odd lamps', kind: 'lamp' }, sequence: 900 },
  })
  await tries({ raw: { is: 'weather', says: 'something this page doesn’t know yet' } })
  await tries({ puts: { ...lamps, name: 'Lamps to read by at night' } })
  await expect(tab(page, 'Lamps to read by at night')).toBeVisible()
  await expect(page.locator('[data-id="odd"]')).toHaveCount(0)
})

test('a lesson moves in both windows, and one goes back to a version once', async ({ context, request }) => {
  const { fx, tries } = await table(request)
  const page = await open(context, fx)
  const other = await context.newPage()
  await other.setViewportSize(SIZES[0])
  await other.goto(page.url())
  const { steep, lamps } = (await tries()).records
  await shows(page, 'steep', steep.name)
  await shows(other, 'steep', steep.name)
  const minutes = (one: Page) => sheet(one, 'steep').getByRole('slider', { name: 'Minutes in the water' })
  await minutes(page).focus()
  for (let i = 0; i < 2; i += 1) await page.keyboard.press('ArrowLeft')
  await expect(minutes(other)).toHaveValue('0')
  await minutes(other).focus()
  await other.keyboard.press('ArrowRight')
  await expect(minutes(page)).toHaveValue('1')
  const [first] = lamps.versions
  await tries({ puts: { ...lamps, versions: [first, { ...first, what: 'Cheaper ones' }] } })
  await shows(page, 'lamps', lamps.name)
  await page.getByRole('button', { name: 'The version before' }).click()
  await page.getByRole('button', { name: 'Go back to this one' }).click()
  await expect.poll(async () => (await tries()).records.lamps.versions.length).toBe(3)
  await expect(page.getByText('Version 3 of 3')).toBeVisible()
})

test('that nobody answers is said once it lasts, and no more once it is over', async ({ context, request }) => {
  const { fx, tries } = await table(request)
  const page = await open(context, fx)
  await expect(tab(page, 'Lamps to read by')).toBeVisible()
  await tries({ away: true })
  await expect(her(page)).toContainText('What we’ve made · can’t be reached, trying again', { timeout: 20_000 })
  await tries({ away: false })
  await expect(her(page)).not.toContainText('can’t be reached', { timeout: 40_000 })
  await expect(tab(page, 'Lamps to read by')).toBeVisible()
})
