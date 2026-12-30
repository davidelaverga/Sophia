import { expect, test, type Page } from '@playwright/test'

// The foot of the call on the pilot (docs/plans/call-thread.md), with everything on at once: a camera, a shared screen and someone speaking. At
// each width and in every section, who speaks and what is shown are seen, and nothing lies over what is pressed, seen or not: the field
// that folds to its mark once kept its old width, and Leave under it couldn't be pressed. Simulated: the call is the fixture's.
const PROJECT = '/p/00000000-0000-4000-8000-0000000000aa/studio'
const QUERY = 'work=lost&demo=1&clean=1&scene=1&people=6&fx=map,map=many,map=here,figures,make,stays,map=at-11'
const SIZES = [
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
]
const PLACES = ['work', 'goals', 'knowledge', 'studio'] as const

/** What can't be pressed all along its width, by its name and what is over it there. */
const covered = (page: Page) =>
  page.evaluate(() => {
    const all = '.now button, .ways button, .mini-dock .round, .dock .round, .dock .pill, .map-as > button'
    return [...document.querySelectorAll<HTMLElement>(all)].flatMap((el) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      if (width === 0 || getComputedStyle(el).visibility === 'hidden') return []
      const over = [0.1, 0.5, 0.9]
        .map((at) => document.elementFromPoint(x + width * at, y + height / 2))
        .find((hit) => !hit || !(el.contains(hit) || hit.contains(el)))
      if (over === undefined) return []
      return [`${el.getAttribute('aria-label') ?? el.innerText}: ${over?.className ?? 'nothing'}`]
    })
  })

for (const size of SIZES)
  test(`all of it can be pressed at ${String(size.width)} by ${String(size.height)}`, async ({ page }) => {
    test.setTimeout(120_000)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize(size)
    await page.goto(`${PROJECT}?${QUERY}`)
    await page.locator('.dock .pill.primary').click()
    await page.locator('.dock').getByRole('button', { name: 'Camera', exact: true }).click()
    await page.evaluate('window.call.shares(1); window.call.speaks(4)')
    for (const place of PLACES) {
      await page.locator(`.view-nav a[href*="/${place}"]`).click()
      const now = page.locator('.now')
      await expect(now.locator('.now-screen')).toBeVisible()
      await expect(now.locator('.now-face[data-speaking]')).toBeVisible()
      await expect.poll(() => covered(page), { message: `in ${place}` }).toEqual([])
    }
    // And it is left from where one is.
    await page.locator('.view-nav a[href*="/knowledge"]').click()
    await page.locator('.map-room .leave').click()
    await expect(page.locator('.now')).toHaveCount(0)
  })

const HERE = 'map=here,'
/** The room before one joins: `who` is what the server says of it. */
const before = async (page: Page, width: number, who: string) => {
  await page.setViewportSize({ width, height: 800 })
  await page.goto(`${PROJECT}?${QUERY.replace(HERE, who)}`)
  // The foot is fitted for good once the switch is on it, which comes with the room.
  // On a phone it is with the rest of the room, a press away (docs/plans/room-on-a-phone.md).
  await page.locator(width > 600 ? '.ways' : '.foot-more').waitFor({ timeout: 20_000 })
  return page.locator('.dock .pill.primary')
}

/** How one would go in: in words, or on a phone as the mark that is lit. */
const micSaid = async (page: Page, width: number) => {
  const mic = page.locator('.dock-before').getByRole('button', { name: 'Microphone when you join' })
  await expect(mic).toHaveAttribute('aria-pressed', 'true')
  await expect(mic.getByText('Mic on')).toBeVisible({ visible: width > 600 })
}

test('before one joins, the button says what one joins and with whom, and how one would go in is in words', async ({
  page,
}) => {
  test.setTimeout(90_000)
  for (const [width, says] of [
    [1440, 'Join the call with Lucía and 2 more'],
    // Their names give way before the words of the microphone do.
    [1024, 'Join the call with 3 people'],
    [390, 'Join the call'],
  ] as const) {
    const join = await before(page, width, HERE)
    await expect(join).toHaveAccessibleName(says)
    await micSaid(page, width)
    await expect.poll(() => covered(page), { message: `at ${String(width)}` }).toEqual([])
  }
})

test('with nobody in, that is said, and that nobody is told; and never when it isn’t known', async ({ page }) => {
  test.setTimeout(90_000)
  const nobody = page.locator('.dock-before').getByText('Nobody’s in yet.')
  for (const width of [1440, 1024, 390]) {
    await expect(await before(page, width, 'map=nobody,')).toHaveAccessibleName('Join the call')
    await expect(nobody).toBeVisible()
    await expect(page.getByText('Joining doesn’t notify anyone.')).toBeVisible({ visible: width !== 1024 })
    await micSaid(page, width)
    await expect.poll(() => covered(page), { message: `at ${String(width)}` }).toEqual([])
  }
  await expect(await before(page, 1440, '')).toHaveAccessibleName('Join the call')
  await expect(nobody).toHaveCount(0)
  // The same from another section, where the small dock has it.
  await page.locator('.view-nav a[href*="/goals"]').click()
  await expect(page.locator('.mini-dock [data-call-anchor]')).toContainText('Join the call')
})
