// What else comes of the evening at the table (docs/plans/one-table.md): the subject grows and is compared, a page one brings changes the toy, there is a way
// to get there with its hours and a calendar, a card that only a press sends, and the project's room, where the toy goes alone. All of it is simulated.
import { expect, test, type Page } from '@playwright/test'
import { her, now, open, press, reads, send, SIZES, still } from './self-support.ts'

test.setTimeout(120_000)
const LONG = { timeout: 45_000 }
const isOpen = (page: Page, id: string) => page.locator(`.self-thing[data-id="${id}"][data-open]`)
/** Read as it is, and not put away behind the field: it may be the one beside the other. */
const lies = (page: Page, id: string) => page.locator(`.self-thing[data-id="${id}"]:not([data-mini])`)
/** How far apart two of them have turned, read at the same moment. */
const turned = (page: Page, ...both: readonly [thing: string, name: string][]) =>
  page.evaluate((all) => {
    const [a = 0, b = 0] = all.map(([id, name]) =>
      Number.parseFloat(
        document.querySelector(`.self-thing[data-id="${id}"] dd[data-of="${name}"]`)?.textContent ?? '',
      ),
    )
    return Math.abs(a - b)
  }, both)
const done = (page: Page) => expect(her(page)).toContainText(/is here|is listening/u, LONG)
const asks = (page: Page) => expect(her(page)).toContainText('waits for your answer', LONG)
const margin = (page: Page) => page.locator('.self-margin:not([inert], [inert] *)')
const fails = (page: Page, name: string) =>
  page.evaluate((is) => {
    ;[...document.querySelectorAll<HTMLElement>('.tale button')].find((one) => one.textContent === is)?.click()
  }, name)
const built = async (page: Page): Promise<void> => {
  await send(page, 'Build me the wood one')
  await expect(now(page).last()).toContainText('Try it yourself', LONG)
  await done(page)
}

for (const { says, answer, ends } of [
  { says: 'right', answer: 'Eight teeth', ends: 'Eight. Because' },
  { says: 'not right', answer: 'Twelve teeth', ends: 'Not quite. It’s eight' },
])
  test(`what was understood is used on another one, and what is ${says} is told by what turns`, async ({ context }) => {
    const page = await open(context, 'self=table')
    await send(page, 'Let me try that myself')
    await press(page, 'About twice')
    await press(page, 'Turn it for me')
    await expect(now(page).last()).toContainText('exactly three turns', LONG)
    await press(page, answer)
    await expect(now(page).last()).toContainText(ends, LONG)
    await done(page)
    await still(page)
  })

for (const size of [SIZES[0], SIZES[3]])
  test(`the subject grows by what is asked, and two are compared by the same turns, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=table', size)
    await send(page, 'What if there were three gears?')
    await expect(isOpen(page, 'gears').locator('[aria-current]')).toHaveText('Three in a row', LONG)
    await done(page)
    expect(await turned(page, ['gears', 'Last'], ['gears', 'First'])).toBeLessThan(0.05)
    await still(page)
    await send(page, 'And with a belt instead?')
    await expect(now(page).last()).toContainText('Teeth never do.', LONG)
    await done(page)
    await still(page)
    if (size.width > 700) {
      await expect(lies(page, 'gears')).toBeVisible()
      await expect(lies(page, 'belt')).toBeVisible()
      // As fast as each other, so that what is seen of both is the same moment.
      expect(await turned(page, ['belt', 'Small wheel'], ['gears', 'Small gear'])).toBeLessThan(0.25)
    }
    // The next part there is comes by asking for it, and without its name.
    await send(page, 'Continue with the lesson')
    await expect(isOpen(page, 'turns')).toBeVisible(LONG)
    await asks(page)
  })

test('it is only talked, and nothing on the table is another by it', async ({ context }) => {
  const page = await open(context, 'self=table')
  await built(page)
  const was = await margin(page).textContent()
  await send(page, 'What do you think about wooden toys?')
  await expect(now(page).last()).toContainText('He’ll keep what you made longer', LONG)
  await done(page)
  await send(page, 'Who won the cup last year?')
  await expect(now(page).last()).toContainText('I’d be making it up', LONG)
  await done(page)
  await expect(isOpen(page, 'toy')).toBeVisible()
  expect(await margin(page).textContent()).toBe(was)
})

test('a page that is pasted is read, and what it says goes into the toy as a version', async ({ context }) => {
  const page = await open(context, 'self=table')
  await built(page)
  await send(page, 'toymakers.example/small-hands Make it with what you learn there.')
  await expect(page.locator('.self-thing[data-id="notebook"]')).toContainText(
    'Small hands need something to hold.',
    LONG,
  )
  await expect(now(page).last()).toContainText('So I put a handle on it.', LONG)
  await done(page)
  await expect(margin(page)).toContainText(/Version 2 of 2/u, LONG)
  await still(page)
  // Asked again, it isn't done twice.
  await send(page, 'Remake it with these learnings')
  await expect(now(page).last()).toContainText('It’s in it already', LONG)
  await done(page)
  await send(page, 'What changed?')
  await expect(now(page).last()).toContainText('That’s all that is different', LONG)
})

for (const size of [SIZES[0], SIZES[1], SIZES[3]])
  test(`the ways there are compared, and the one that is taken goes by the hour, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=table', size)
    await send(page, 'How do I get there?')
    await expect(isOpen(page, 'how')).toContainText('Snow on the pass', LONG)
    await asks(page)
    await still(page)
    await press(page, 'Car')
    const trip = isOpen(page, 'trip')
    await expect(trip).toContainText('20:35', LONG)
    await done(page)
    await still(page)
    // By hand it is as well: another hour, another place on the way.
    const hour = trip.getByRole('slider')
    await hour.fill('0')
    const first = await trip.locator('output').textContent()
    await hour.fill('0.6')
    await expect(trip.locator('output')).not.toHaveText(first ?? '')
    expect((await reads(page)).least).toBeGreaterThan(4.4)
  })

test('the way there is another by saying so, and what goes out is asked first however it is said', async ({
  context,
}) => {
  const page = await open(context, 'self=table')
  const trip = isOpen(page, 'trip')
  for (const [words, is] of [
    ['Could I go by bus instead?', '23:50'],
    ['Is there a later train?', '18:42'],
  ] as const) {
    await send(page, words)
    await expect(trip).toContainText(is, LONG)
    await done(page)
  }
  await send(page, 'What’s the weather like over there?')
  await expect(now(page).last()).toContainText('two below there', LONG)
  await done(page)
  await built(page)
  await send(page, 'Show me how it works')
  await expect(now(page).last()).toContainText('slower and stronger', LONG)
  await done(page)
  await send(page, 'What if two people turn it at once?')
  await expect(now(page).last()).toContainText('neither one moves', LONG)
  await done(page)
  await send(page, 'Show everyone the toy')
  await expect(now(page).last()).toContainText('Everyone in the project will see it.', LONG)
  await asks(page)
})

test('the week says what it rests on, and goes on without the calendar where that is refused', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, 'Tell Inés I’m bringing it, and find me a day to make it')
  await expect(now(page).last()).toContainText('at 17:42', LONG)
  await done(page)
  await send(page, 'How do I get there?')
  await press(page, 'Train')
  await expect(page.locator('.self-from-where')).toContainText('Google Calendar isn’t connected.', LONG)
  await done(page)
  await still(page)
  await fails(page, 'Fail to start it')
  await press(page, 'Connect it')
  await expect(her(page)).toContainText('couldn’t read your calendar', LONG)
  await expect(page.locator('.self-day')).toHaveCount(3)
  await still(page)
  await her(page)
    .getByRole('button', { name: 'Try again' })
    .or(page.getByRole('button', { name: 'Try again' }))
    .first()
    .click()
  await expect(page.locator('.self-day')).toHaveCount(9, LONG)
  await expect(now(page).last()).toContainText('an hour later', LONG)
  await done(page)
  await still(page)
  // What can’t both be was put right, in the week and in the way there.
  await expect(isOpen(page, 'week').locator('[data-b="train"]')).toContainText('18:42')
  await send(page, 'Show me the trip')
  await expect(isOpen(page, 'trip')).toContainText('18:42', LONG)
})

for (const size of [SIZES[0], SIZES[3]])
  test(`a card goes by a press and by nothing that is said, and can be stopped, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=table', size)
    await send(page, 'Make the letter a card, with his name on the front')
    const card = isOpen(page, 'card')
    await expect(card.getByLabel('The words on the picture')).toHaveText('For Leo', LONG)
    await done(page)
    await still(page)
    for (const words of ['Send it to Inés', 'Send it now']) {
      await send(page, words)
      await done(page)
      await expect(card).toHaveAttribute('data-goes', 'mail')
    }
    await still(page)
    await card.getByRole('button', { name: 'Send' }).click()
    await card.getByRole('button', { name: 'Stop it' }).click()
    await expect(card).toContainText('It didn’t go.')
    await card.getByRole('button', { name: 'Send' }).click()
    await expect(card).toContainText('Simulated: nothing left this page.', LONG)
    await expect(card.getByRole('button', { name: 'Send' })).toBeHidden()
  })

test('the words on the card are written and moved by hand', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, 'Make the letter a card')
  const words = isOpen(page, 'card').getByLabel('The words on the picture')
  await expect(words).toHaveText('For Leo', LONG)
  await done(page)
  await still(page)
  const was = await words.boundingBox()
  if (!was) throw new Error('No words')
  await page.mouse.move(was.x + was.width / 2, was.y + was.height / 2)
  await page.mouse.down()
  await page.mouse.move(was.x + was.width / 2 + 40, was.y + was.height / 2 + 90, { steps: 6 })
  await page.mouse.up()
  const is = await words.boundingBox()
  expect(Math.round((is?.y ?? 0) - was.y)).toBeGreaterThan(70)
  await words.fill('Leo, seven')
  await words.blur()
  await expect(margin(page)).toContainText('The words, as you put them')
})

test('only the toy goes to the room, once it was said who would see it', async ({ context }) => {
  const page = await open(context, 'self=table')
  await built(page)
  await send(page, 'Tell Inés I’m bringing it')
  await expect(now(page).last()).toContainText('at 17:42', LONG)
  await done(page)
  await send(page, 'Let’s show Tomás in the room')
  await expect(now(page).last()).toContainText('Everyone in the project will see it.', LONG)
  await press(page, 'Keep it here')
  await expect(now(page).last()).toContainText('It stays with you.', LONG)
  await done(page)
  expect(page.url()).toContain('/personal')
  await send(page, 'Let’s show Tomás in the room')
  await press(page, 'Show it there')
  await page.waitForURL(/\/studio/u)
  await expect(
    page.getByRole('heading', { name: 'A toy for Leo' }).or(page.getByText('A toy for Leo')).first(),
  ).toBeAttached(LONG)
  await expect(page.locator('.ht[data-room]')).toContainText('Only the toy came with us.', LONG)
  await expect(page.locator('.ht[data-room]')).toContainText('This is only for you.')
  await expect(page.locator('.goes-along')).toHaveCount(0, LONG)
  // It is said once, and then it is the room's.
  await expect(page.locator('.ht[data-room]')).toHaveCount(0, LONG)
  expect(await page.locator('body').innerText()).not.toContain('Can I stay the weekend')
  // All the rest is where it was.
  await page.goBack()
  await expect(page.locator('.self-thing[data-id="letter"]')).toBeAttached(LONG)
})

test('on a phone too it comes to its place on the board, and what is said of it is under it', async ({ context }) => {
  const page = await open(context, 'self=table', SIZES[3])
  await built(page)
  await send(page, 'Let’s show Tomás in the room')
  await press(page, 'Show it there')
  await page.waitForURL(/\/studio/u)
  await expect(page.locator('.goes-along')).toHaveCount(1)
  // The board has it from there: left on its own it would only go after 14 seconds.
  await expect(page.locator('.goes-along')).toHaveCount(0, { timeout: 9000 })
  await expect(page.getByRole('button', { name: /I have beech left over/u })).toBeVisible(LONG)
})

test('gone back before it was there, nothing of it is left on the page, and nothing is said of it', async ({
  context,
}) => {
  const page = await open(context, 'self=table')
  await built(page)
  await send(page, 'Let’s show Tomás in the room')
  await press(page, 'Show it there')
  await page.waitForURL(/\/studio/u)
  await page.goBack()
  await expect(isOpen(page, 'toy')).toBeVisible(LONG)
  await expect(page.locator('.goes-along')).toHaveCount(0)
  await done(page)
  await expect(now(page).last()).not.toContainText('Only the toy came with us')
})

test('what the letters were is gone once they are another size, and nothing is laid out over the rest', async ({
  context,
}) => {
  const page = await open(context, 'self=table', SIZES[1])
  await send(page, 'Tell Inés I’m bringing it, and find me a day to make it')
  await expect(now(page).last()).toContainText('at 17:42', LONG)
  await done(page)
  await send(page, 'How do I get there?')
  await press(page, 'Train')
  await expect(page.locator('.self-from-where')).toContainText('Google Calendar isn’t connected.', LONG)
  await done(page)
  await press(page, 'Connect it')
  await expect(page.locator('.self-day')).toHaveCount(9, LONG)
  await done(page)
  await expect(page.locator('.self-was')).toHaveCount(0)
  await still(page)
  // A day that matters is read; one that doesn’t is only seen to be there, and has its name all the same.
  const wide = (day: number) =>
    page
      .locator('.self-day')
      .nth(day)
      .evaluate((el) => el.getBoundingClientRect().width)
  expect(await wide(6)).toBeGreaterThan((await wide(1)) * 1.9)
  await expect(page.getByRole('button', { name: 'Swim, Tue, 19:00' })).toBeVisible()
  // And its days are known by their names.
  await send(page, 'Move the gears to Sunday')
  await expect(page.getByRole('button', { name: /^Make the gears, Sun/u })).toBeVisible(LONG)
})

test('no small label says again what is on its button', async ({ context }) => {
  const page = await open(context, 'self=table')
  await page.goto(page.url().replace('/personal', '/p/00000000-0000-4000-8000-0000000000aa/studio'))
  const brief = page.locator('.panel-toggles').getByRole('button', { name: /Brief/u })
  await brief.hover({ timeout: 30_000 })
  const tip = brief.locator('.tip')
  await expect(tip).toHaveCSS('opacity', '1')
  expect(await tip.innerText()).toBe('B')
  // Where there is only its icon, it says what it is.
  await page.setViewportSize({ width: 860, height: 768 })
  await expect(brief.locator(':scope > span:not(.tip, .sr-only)').first()).toBeHidden()
  await page.mouse.move(300, 300)
  await brief.hover()
  await expect.poll(() => tip.innerText()).toContain('Brief')
})
