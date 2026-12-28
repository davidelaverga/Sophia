// The evening at the table (docs/plans/one-table.md): two gears explained, tried, painted, built, used, put in a letter and in the week, and made
// ready to cut out. Each part is asked for in writing, by itself or after another, and used by hand; nothing on the page lies on anything else.
// What she says and makes is simulated (fixtures/table-story.ts).
import { expect, test, type Page } from '@playwright/test'
import { her, now, open, press, reads, send, SIZES, still } from './self-support.ts'

test.setTimeout(120_000)
const LONG = { timeout: 45_000 }
const wrong = (page: Page, name: string) =>
  page.evaluate((is) => {
    ;[...document.querySelectorAll<HTMLElement>('.tale button')].find((one) => one.textContent === is)?.click()
  }, name)
const tab = (page: Page, of: string) => page.locator(`.self-tab[data-of="${of}"]`)
const isOpen = (page: Page, id: string) => page.locator(`.self-thing[data-id="${id}"][data-open]`)
const reading = (page: Page, id: string, name: string) => isOpen(page, id).locator(`dd[data-of="${name}"]`)
/** She is done, and waits for whatever comes next. */
const done = (page: Page) => expect(her(page)).toContainText(/is here|is listening/u, LONG)
const built = async (page: Page, words = 'Build me the wood one'): Promise<void> => {
  await send(page, words)
  await expect(now(page).last()).toContainText('Try it yourself', LONG)
  await done(page)
}

for (const size of [SIZES[0], SIZES[2], SIZES[3]])
  test(`it is explained, and tried by one’s own hand, at ${String(size.width)}`, async ({ context }) => {
    const page = await open(context, 'self=table', size)
    await send(page, 'Explain how two gears turn each other')
    await expect(reading(page, 'gears', 'Big gear')).toHaveText('0.4 turns', LONG)
    await done(page)
    await still(page)
    // Any part of the subject is a press away, on the same page.
    await press(page, 'Fast or strong')
    await expect(isOpen(page, 'gears').locator('h2')).toHaveText('The small one is fast, the big one is strong')
    await expect(isOpen(page, 'gears').locator('[aria-current]')).toHaveText('Fast or strong')
    await done(page)
    await press(page, 'How many turns')
    await press(page, 'Five times too')
    await expect(her(page)).toContainText('waits for you to turn it')
    await still(page)
    // By the keyboard, as by the pointer.
    const gear = isOpen(page, 'turns').getByRole('slider', { name: 'Turn the small gear' })
    await gear.focus()
    for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowRight')
    await expect(reading(page, 'turns', 'Big gear')).toHaveText('2.1 turns')
    await expect(now(page).last()).toContainText('exactly three turns', LONG)
    await press(page, 'Eight teeth')
    await expect(reading(page, 'turns', 'Big gear')).toHaveText('1 turn', LONG)
    await done(page)
    await still(page)
  })

test('the small gear goes with the hand that turns it, and the big one with that', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, 'Let me try that myself')
  await press(page, 'About twice')
  await expect(her(page)).toContainText('waits for you to turn it')
  const box = await isOpen(page, 'turns').locator('canvas').boundingBox()
  if (!box) throw new Error('No gears')
  // The small one is at the left, a third of the way.
  const mid = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.42 }
  await page.mouse.move(mid.x, mid.y - 60)
  await page.mouse.down()
  for (let i = 1; i <= 24; i++)
    await page.mouse.move(mid.x + 60 * Math.sin((i * Math.PI) / 12), mid.y - 60 * Math.cos((i * Math.PI) / 12))
  await page.mouse.up()
  await expect(reading(page, 'turns', 'Small gear')).not.toHaveText('0 turns')
  await press(page, 'Turn it for me')
  await expect(reading(page, 'turns', 'Small gear')).toHaveText('5 turns', LONG)
  await expect(
    page.locator('.self-said').filter({ hasText: 'you saw that before you counted it' }).last(),
  ).toBeAttached(LONG)
})

for (const size of [SIZES[0], SIZES[3]])
  test(`the one she speaks of is the large one, and the one that is chosen is built, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=table', size)
    await send(page, 'Show me three ways it could look')
    /** That one is seen much larger than the other, if only while it is spoken of. */
    const leads = (one: string, other: string) =>
      page.waitForFunction(
        ([a, b]) => {
          const [is, by] = [a, b].map((id) =>
            document.querySelector(`.self-way:has(canvas[aria-label="The toy in ${id}"])`)?.getBoundingClientRect(),
          )
          return (is?.width ?? 0) > (by?.width ?? Infinity) * 1.4
        },
        [one, other],
        { ...LONG, polling: 'raf' },
      )
    await leads('card', 'wood')
    await expect(her(page)).toContainText('waits for your answer', LONG)
    await leads('wood', 'card')
    await still(page)
    await press(page, 'Card')
    // What she looks up meanwhile grows behind the field, and says when it is there.
    if (size.width > 700) await expect(tab(page, 'paint')).toContainText(/Page \d of 6/u, LONG)
    await expect(now(page).last()).toContainText('It sticks', LONG)
    await expect(now(page).last()).toContainText('Try it yourself', LONG)
    await done(page)
    await still(page)
    await expect(page.locator('.self-way')).toHaveCount(0)
    if (size.width > 700) await expect(tab(page, 'paint')).toContainText('Ready', LONG)
  })

test('what she built is used by hand and by her, and each change is a version of it', async ({ context }) => {
  const page = await open(context, 'self=table')
  await built(page)
  const toy = isOpen(page, 'toy')
  await toy.getByRole('slider', { name: 'Speed' }).fill('1.2')
  await expect(toy.locator('output')).toHaveText('1.2 turns a second')
  await toy.getByRole('button', { name: '12', exact: true }).click()
  await expect(toy.getByRole('button', { name: '12', exact: true })).toHaveAttribute('aria-pressed', 'true')
  // What one chooses by hand is one more version, as what is asked for is.
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('Version 2 of 2')
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('12 teeth')
  await send(page, 'Make the small one red')
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('The small one in red', LONG)
  // Only what was asked is another.
  await expect(toy.locator('output')).toHaveText('1.2 turns a second')
  await done(page)
  await send(page, 'Turn it faster')
  await expect(toy.locator('output')).toHaveText('2 turns a second', LONG)
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('Version 3 of 3', LONG)
  await press(page, 'The version before')
  await expect(toy.locator('output')).toHaveText('1.2 turns a second')
  // Put away, it is as it is now, whichever of its versions was looked at.
  await press(page, 'Close')
  await tab(page, 'toy').click()
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('Version 3 of 3')
  await expect(toy.locator('output')).toHaveText('2 turns a second')
  await press(page, 'Stop it')
  await expect(toy.getByRole('button', { name: 'Turn it', exact: true })).toBeVisible()
  await still(page)
})

test('what one takes while she moves it is one’s own: she lets go of it', async ({ context }) => {
  const page = await open(context, 'self=table')
  await built(page)
  const toy = isOpen(page, 'toy')
  await toy.getByRole('button', { name: '12', exact: true }).click()
  await send(page, 'Turn it faster')
  // She is on her way to 2 turns: just before she is there, the version before is looked at.
  await page.waitForFunction(() =>
    /^1\.[5-9] turns/u.test(document.querySelector('.self-works output')?.textContent ?? ''),
  )
  await page.evaluate(() => document.querySelector<HTMLElement>('[aria-label="The version before"]')?.click())
  const was = await toy.locator('output').textContent()
  await page.waitForTimeout(1200)
  await expect(toy.locator('output')).toHaveText(was ?? '')
  await expect(toy.locator('output')).not.toHaveText('2 turns a second')
})

test('a picture that is let go on the page is what the toy is made like', async ({ context }) => {
  const page = await open(context, 'self=table')
  await built(page)
  // A yellow boat on a blue sea.
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: 200, height: 150 })
    const pen = canvas.getContext('2d')
    if (!pen) throw new Error('Nothing to draw with')
    pen.fillStyle = '#3f7fd0'
    pen.fillRect(0, 0, 200, 150)
    pen.fillStyle = '#e8b020'
    pen.fillRect(80, 60, 44, 30)
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok))
    const data = new DataTransfer()
    data.items.add(new File(blob ? [blob] : [], 'His boat.png', { type: 'image/png' }))
    const at = { bubbles: true, cancelable: true, clientX: 900, clientY: 400, dataTransfer: data }
    document.querySelector('.self')?.dispatchEvent(new DragEvent('drop', at))
  })
  await expect(page.locator('.self-brought')).toBeVisible()
  await still(page)
  await send(page, 'Make the small one like that')
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText(
    'The small one from the picture',
    LONG,
  )
  await expect(tab(page, 'brought-1')).toHaveText('His boat')
  // What it is made of goes on into what it is built by.
  await done(page)
  await send(page, 'Get it ready to build')
  await expect(now(page).last()).toContainText('Nothing was sent', LONG)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await press(page, 'Copy')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/#e[78]b02\d/u)
})

test('it breaks off, can’t be saved and can’t be changed, and there is a way on from each', async ({ context }) => {
  const page = await open(context, 'self=table')
  await wrong(page, 'Break it halfway')
  await send(page, 'Build me the wood one')
  await expect(her(page)).toContainText('couldn’t finish the toy', LONG)
  await still(page)
  await wrong(page, 'Fail to save it')
  await press(page, 'Go on from there')
  await expect(her(page)).toContainText('couldn’t save the toy', LONG)
  await press(page, 'Save it again')
  await expect(now(page).last()).toContainText('Try it yourself', LONG)
  await done(page)
  await wrong(page, 'Fail to change it')
  await send(page, 'Make the small one red')
  await expect(her(page)).toContainText('It’s just as it was.', LONG)
  await press(page, 'Try again')
  await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText('The small one in red', LONG)
})

for (const size of [SIZES[0], SIZES[1], SIZES[3]])
  test(`the letter and the week are read together where there is room, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=table', size)
    await send(page, 'Tell Inés I’m bringing it, and find me a day to make it')
    await expect(now(page).last()).toContainText('at 17:42', LONG)
    await done(page)
    await still(page)
    const lies = (id: string) => page.locator(`.self-thing[data-id="${id}"]:not([data-mini])`)
    const [letter, week] = [lies('letter'), lies('week')]
    await expect(week).toBeVisible()
    if (size.width < 1000) return
    await expect(letter).toBeVisible()
    // A day is moved in the one while the other is there.
    const make = week.locator('[data-b="make"]')
    await make.focus()
    await page.keyboard.press('ArrowDown')
    await expect(make).toContainText('10:30 to 13:30')
    await expect(letter).toBeVisible()
  })

test('it is ready to be cut out, at its real size, and nothing was sent', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, 'Get it ready to build')
  await expect(now(page).last()).toContainText('Nothing was sent', LONG)
  await done(page)
  await still(page)
  const comes = page.waitForEvent('download')
  await page.getByRole('button', { name: /^Save Big gear, 24 teeth/u }).click()
  const file = await comes
  expect(file.suggestedFilename()).toBe('Big gear, 24 teeth.svg')
  const { least, where } = await reads(page)
  expect(least, where).toBeGreaterThan(4.4)
})

test('all of it is found by its name', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, 'Which paint is safe for him?')
  await expect(isOpen(page, 'paint')).toContainText('Look for EN 71-3 on the tin.')
  await expect(now(page).last()).toContainText('no paint on the teeth', LONG)
  await built(page)
  await send(page, 'Where’s the one about the paint?')
  const paint = page.locator('.self-thing[data-id="paint"]')
  await expect(paint).toHaveAttribute('data-called', '', LONG)
  await done(page)
  await still(page)
  await tab(page, 'paint').click()
  await expect(isOpen(page, 'paint')).toBeVisible()
  await still(page)
})

/* ── What isn’t in any script ── */
const margin = (page: Page) => page.locator('.self-margin:not([inert], [inert] *)')
test('she does what is meant by what is there, asks where it could be either, and says so where she can’t', async ({
  context,
}) => {
  const page = await open(context, 'self=table')
  await built(page)
  await send(page, 'Could the big one be blue?')
  await expect(margin(page)).toContainText('The big one in blue', LONG)
  await done(page)
  await send(page, 'Paint it green')
  await expect(page.locator('.places button').filter({ hasText: /^(?:The small one|The big one|Both)$/u })).toHaveCount(
    3,
  )
  await still(page)
  await press(page, 'The small one')
  await expect(margin(page)).toContainText('The small one in green', LONG)
  await done(page)
  // What is said of nothing there changes nothing of it.
  await send(page, 'Make it for a three-year-old')
  await expect(now(page).last()).toContainText('I can’t do that one yet', LONG)
  await done(page)
  await expect(margin(page)).toContainText('Version 3 of 3')
  await send(page, 'Undo that')
  await expect(margin(page)).toContainText('You went back to version 2', LONG)
  await done(page)
  await send(page, 'Open the letter')
  await expect(now(page).last()).toContainText('There’s no letter yet.', LONG)
  await press(page, 'Not now')
  await still(page)
})

test('«this one» is the one the hand is on', async ({ context }) => {
  const page = await open(context, 'self=table')
  await built(page)
  const box = await isOpen(page, 'toy').locator('canvas').boundingBox()
  if (!box) throw new Error('No gears')
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.32)
  await send(page, 'Make this one yellow')
  await expect(margin(page)).toContainText('The big one in yellow', LONG)
  await done(page)
  await page.mouse.move(box.x + box.width * 0.22, box.y + box.height * 0.42)
  await send(page, 'And this one pink')
  await expect(margin(page)).toContainText('The small one in pink', LONG)
})

test('what was made from the toy follows it: its sheets, and the day to cut them', async ({ context }) => {
  const page = await open(context, 'self=table')
  await built(page)
  await send(page, 'Tell Inés I’m bringing it, and find me a day to make it')
  await expect(now(page).last()).toContainText('at 17:42', LONG)
  await done(page)
  await send(page, 'Get it ready to build')
  await expect(now(page).last()).toContainText('Nothing was sent', LONG)
  await done(page)
  await send(page, 'Open the toy')
  await done(page)
  await isOpen(page, 'toy').getByRole('button', { name: '12', exact: true }).click()
  await expect(tab(page, 'ready')).toContainText('Drawn again', LONG)
  await expect(her(page)).toContainText('drew the sheets again')
  await tab(page, 'ready').click()
  await expect(isOpen(page, 'ready')).toContainText('Small gear, 12 teeth')
  await expect(margin(page)).toContainText('Version 2 of 2')
  await still(page)
  await press(page, 'The version before')
  await expect(isOpen(page, 'ready')).toContainText('Small gear, 10 teeth')
  await send(page, 'Show me the calendar')
  await expect(isOpen(page, 'week').locator('[data-b="make"]')).toContainText('10:00 to 13:30')
})

test('what she finds out goes into what she made', async ({ context }) => {
  const page = await open(context, 'self=table')
  await built(page)
  await send(page, 'Make the small one red and the big one yellow')
  await expect(margin(page)).toContainText('The small one in red, and the big one in yellow', LONG)
  await done(page)
  await send(page, 'Which paint is safe for him?')
  await expect(now(page).last()).toContainText('so I took it off them.', LONG)
  await done(page)
  // The toy is beside what was found, with room for both.
  await expect(isOpen(page, 'paint')).toBeVisible()
  await expect(page.locator('.self-thing[data-id="toy"]:not([data-mini])')).toBeVisible()
  await still(page)
  await send(page, 'Show me the toy')
  await expect(margin(page)).toContainText('No paint on its teeth')
})

test('what is cut short is gone on with, and two of the ways are compared as they turn', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, 'Build me the wood one')
  await expect(her(page)).toContainText('is putting on the big gear', LONG)
  await send(page, 'Explain how gears turn')
  await expect(isOpen(page, 'gears')).toBeVisible(LONG)
  await expect(her(page)).toContainText('is going on with the toy', LONG)
  await expect(now(page).last()).toContainText('Try it yourself', LONG)
  await done(page)
  await expect(isOpen(page, 'toy')).toBeVisible()
  await send(page, 'Which is better, wood or card?')
  await expect(page.locator('.self-way')).toHaveCount(2)
  await expect(her(page)).toContainText('waits for your answer', LONG)
  await still(page)
  await press(page, 'Card')
  await expect(margin(page)).toContainText('In card', LONG)
  await expect(page.locator('.self-way')).toHaveCount(0)
})

test('what can’t be taken is said to be so', async ({ context }) => {
  const page = await open(context, 'self=table')
  await page.evaluate(() => {
    const data = new DataTransfer()
    data.items.add(new File(['a plan'], 'Plan.pdf', { type: 'application/pdf' }))
    const at = { bubbles: true, cancelable: true, clientX: 700, clientY: 400, dataTransfer: data }
    document.querySelector('.self')?.dispatchEvent(new DragEvent('drop', at))
  })
  await expect(her(page)).toContainText('I can’t take “Plan.pdf” yet')
  await still(page)
})
