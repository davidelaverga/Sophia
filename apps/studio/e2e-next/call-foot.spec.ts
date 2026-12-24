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
