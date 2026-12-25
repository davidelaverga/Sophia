import { expect, test, type Page } from '@playwright/test'

// Map is the room from over it (docs/plans/map-from-above.md): what waits for this person is in front on its table, by its name;
// a press goes down to it, it is answered there, and from it one goes on to the next. Nothing is over anything else, nothing is
// under the foot of the window, and no letter is smaller than 14 px. Simulated.
const MAP = '/p/00000000-0000-4000-8000-0000000000aa/map'
const QUERY = 'work=lost&demo=1&clean=1&scene=1&people=6&fx=map,map=many,map=here,figures,make,map=at-11'
const goalAt = (n: number) => `#goal-00000000-0000-4000-8000-00000000a1${String(n).padStart(2, '0')}`
const SIZES = [
  { width: 390, height: 844 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]
/** One that asks a question; one a command; one that only moves; one with no plan; and one with thirty tasks. */
const GOALS = { asked: 1, command: 3, moving: 0, unplanned: 7, long: 8 }

async function open(page: Page, fx = '', hash = '') {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(`${MAP}?${QUERY}${fx}${hash}`)
  await expect(page.locator(hash ? '.above-card' : '.above-name').first()).toBeVisible({ timeout: 20_000 })
  await page.evaluate(() => document.fonts.ready)
}
const goalNamed = (page: Page, name: string) => page.locator('.above-goal', { hasText: name })
const QUESTION = 'Keep teams through an admin change'
const COMMAND = 'Cut setup tickets in half'

/** What is written: what of it is on something else, what is out of the window or under its foot, and the least letter. */
const measured = (page: Page) =>
  page.evaluate(() => {
    const gone = '0'
    const seen = (el: Element) => {
      const { width, height } = el.getBoundingClientRect()
      return width > 1 && height > 1 && getComputedStyle(el).opacity !== gone
    }
    const written =
      '.above-over > *, .above-card :is(h3, p, code, .pill), .above-on button, .above-head :is(h2, button, span)'
    const words = [
      ...document.querySelectorAll<HTMLElement>(`.above-goal[data-named] .above-name > b, ${written}`),
    ].filter(seen)
    const boxes = [
      ...document.querySelectorAll<HTMLElement>(
        '.above-goal[data-named] .above-name, .above-behind > span, .above-over, .above-card',
      ),
    ]
      .filter(seen)
      .map((el) => ({ at: el.getBoundingClientRect(), is: el.innerText.slice(0, 40) }))
    const foot = Math.min(
      ...[...document.querySelectorAll('.dock, .map-field')].filter(seen).map((el) => el.getBoundingClientRect().top),
    )
    return {
      over: boxes.flatMap((a, i) =>
        boxes
          .slice(i + 1)
          .filter(
            (b) =>
              Math.min(a.at.right, b.at.right) - Math.max(a.at.left, b.at.left) > 1 &&
              Math.min(a.at.bottom, b.at.bottom) - Math.max(a.at.top, b.at.top) > 1,
          )
          .map((b) => `${a.is} / ${b.is}`),
      ),
      out: boxes
        .filter(({ at }) => at.left < 0 || at.right > innerWidth || at.bottom > foot + 1 || at.top < 48)
        .map(({ is }) => is),
      least: Math.min(...words.map((el) => Number.parseFloat(getComputedStyle(el).fontSize))),
      count: boxes.length,
    }
  })

for (const size of SIZES)
  test(`at ${String(size.width)}×${String(size.height)} nothing is on anything else, from over it nor from near`, async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await page.setViewportSize(size)
    for (const goals of ['', ',map=goals-1', ',map=away,map=goals-20']) {
      await open(page, goals)
      const is = await measured(page)
      expect(is.over, goals).toEqual([])
      expect(is.out, goals).toEqual([])
      expect(is.least, goals).toBeGreaterThanOrEqual(14)
      expect(is.count, goals).toBeGreaterThan(0)
    }
    for (const [name, goal] of Object.entries(GOALS)) {
      await open(page, ',map=goals-20', goalAt(goal))
      const is = await measured(page)
      expect(is.over, name).toEqual([])
      expect(is.out, name).toEqual([])
      expect(is.least, name).toBeGreaterThanOrEqual(14)
    }
  })

test('says what waits for this person, and has it in front', async ({ page }) => {
  await open(page)
  await expect(page.locator('.map-top h2')).toHaveText('2 goals wait for your answer')
  await expect(page.locator('.above-goal[data-named]')).toHaveCount(2)
  await expect(page.locator('.above-goal[data-named][data-pace="yours"]')).toHaveCount(2)
})

test('a goal is pressed on its pile, and Esc and Back go up again', async ({ page }) => {
  test.setTimeout(60_000)
  await open(page)
  const { x, y, width, height } = (await goalNamed(page, QUESTION).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
  await page.mouse.click(x + width / 2, y + height / 2)
  await expect(page.locator('.above-head h2')).toHaveText(QUESTION)
  await page.keyboard.press('Escape')
  await expect(page.locator('.above-goal')).not.toHaveCount(0)
  await goalNamed(page, COMMAND).click()
  await expect(page.locator('.above-card code')).toBeVisible()
  await page.goBack()
  await expect(page.locator('.above-goal')).not.toHaveCount(0)
})

test('is gone through by the keyboard, and what one comes from has the focus again', async ({ page }) => {
  await open(page)
  await goalNamed(page, QUESTION).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.above-head')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(goalNamed(page, QUESTION)).toBeFocused()
})

test('a question is answered there, and from it one goes on to the next and up', async ({ page }) => {
  test.setTimeout(60_000)
  await open(page)
  await goalNamed(page, QUESTION).click()
  await expect(page.locator('.above-over')).toContainText('Can begin after this')
  await page.getByRole('button', { name: 'Send it by itself' }).click()
  await expect(page.locator('.above-card')).toContainText('Sophia is on it', { timeout: 10_000 })
  await expect(page.locator('.above-over')).toContainText('Can begin after this')
  await page.locator('.above-next').click()
  await expect(page.locator('.above-head h2')).toHaveText(COMMAND)
  await page.locator('.above-head button').click()
  await expect(page.locator('.map-top h2')).toHaveText('1 goal waits for your answer')
  // What was answered is where it was: nothing goes from under a hand.
  await expect(page.locator('.above-goal[data-named]')).toHaveText([
    new RegExp(QUESTION, 'u'),
    new RegExp(COMMAND, 'u'),
  ])
})

test('a command is read whole, says it hasn’t run, and is allowed in Tasks', async ({ page }) => {
  await open(page, '', goalAt(GOALS.command))
  const card = page.locator('.above-card')
  await expect(card).toContainText('It hasn’t run')
  await expect(card.locator('code')).toContainText('pnpm --filter')
  await card.getByRole('button', { name: 'Review it in Tasks' }).click()
  await expect(page).toHaveURL(/\/work/u)
})

test('its board is Tasks, its table Goals and its shelves Knowledge', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1440, height: 900 })
  const places = [
    { at: [720, 150], to: /\/work/u, name: 'Tasks' },
    { at: [720, 560], to: /\/goals/u, name: 'Goals' },
    { at: [215, 450], to: /\/knowledge/u, name: 'Knowledge' },
  ] as const
  for (const { at, to, name } of places) {
    await open(page)
    await page.mouse.move(at[0] + 6, at[1])
    await page.mouse.move(at[0], at[1])
    await expect(page.locator('.room-place')).toHaveText(name)
    await page.mouse.down()
    await page.mouse.up()
    await expect(page, name).toHaveURL(to)
  }
})

test('a report that is looked for from there is opened on the shelves', async ({ page }) => {
  test.setTimeout(90_000)
  await open(page)
  await page.keyboard.press('/')
  await page.keyboard.type('Pilot readout')
  await page.locator('.map-field').getByText('Pilot readout', { exact: false }).first().click()
  await expect(page).toHaveURL(/\/knowledge.*#on-/u)
  await expect(page.locator('.map')).toHaveAttribute('data-at', 'piece')
})

test('says how much is new and where it is, and only Updates has it as seen', async ({ page }) => {
  await open(page, ',map=away')
  const news = page.locator('.above-head').getByRole('button', { name: '6 new since you last looked' })
  await expect(news).toBeVisible()
  await expect(page.locator('.above-behind[data-new]')).toHaveText('1 new report')
  // The notice that says it as one arrives in the project would be a second one.
  await expect(page.locator('.arrival-band')).toBeHidden()
  // To see on Map that there is something new isn't to have seen it: how the project stood is kept as it was, until Updates.
  const stood = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((key) => key.startsWith('sophia.map.stood.'))
        .map((key) => localStorage.getItem(key))
        .join(),
    )
  const before = await stood()
  expect(before).toBeTruthy()
  await news.click()
  await expect(page).toHaveURL(/\/updates/)
  await expect.poll(stood).not.toBe(before)
  await page.getByRole('button', { name: 'Mark as seen' }).click()
  await expect(page.getByText('Nothing new since you last looked').first()).toBeVisible()
  await page.getByRole('link', { name: 'Map', exact: true }).click()
  await expect(
    page.locator('.above-head').getByRole('button', { name: 'Nothing new since you last looked' }),
  ).toBeVisible()
  await expect(page.locator('.above-behind[data-new]')).toHaveCount(0)
})

test('says how many goals its table has no room for, and goes to them', async ({ page }) => {
  await open(page, ',map=goals-20')
  await page.getByRole('button', { name: '12 more in Goals' }).click()
  await expect(page).toHaveURL(/\/goals/u)
})
