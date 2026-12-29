// One's own figure is with what happens on Home (docs/plans/figure-at-home.md). What it does is seen by how it is drawn. Simulated: every account and word is made up.
import { expect, test, type Page } from '@playwright/test'
import { ON, signedIn } from './support.ts'

test.setTimeout(60_000)
const FX = 'map,map=many,map=here,map=at-11,figures,knows,self=tonight'

/** The figure as it is drawn just now. */
const drawn = (page: Page) =>
  page.locator('.hb-figure').evaluate((el) => (el instanceof HTMLCanvasElement ? el.toDataURL('image/webp', 0.4) : ''))
/** How far it is lifted off its place: it only is as it does something. */
const lifted = (page: Page) => page.locator('.hb-figure').evaluate((el: HTMLElement) => el.style.transform)

async function opened(page: Page): Promise<Page> {
  await page.evaluate(() => localStorage.setItem('sophia.theme', 'light'))
  await page.goto(`${ON}/?work=lost&demo=1&clean=1&scene=1&people=6&fx=${FX}`)
  await expect(page.locator('.hb-figure')).toBeVisible({ timeout: 20_000 })
  return page
}
/** It has greeted, and is still. */
async function greeted(page: Page): Promise<void> {
  await expect.poll(() => lifted(page), { timeout: 15_000 }).toContain('translateY(-')
  await expect.poll(() => lifted(page), { timeout: 15_000 }).toContain('translateY(0.00%)')
}

test('it greets as the app opens, claps for what one finishes, and laughs as it is touched', async ({ context }) => {
  const page = await opened(await signedIn(context, ON))
  await greeted(page)
  await page.locator('.hb-tick').first().click()
  await expect.poll(() => lifted(page)).toContain('translateY(-')
  await expect.poll(() => lifted(page), { timeout: 15_000 }).toContain('translateY(0.00%)')
  await page.locator('.hb-figure').click({ position: { x: 90, y: 70 } })
  await expect.poll(() => lifted(page)).toContain('translateY(-')
})

test('it is another while one talks, and it hears her out', async ({ context }) => {
  const page = await opened(await signedIn(context, ON))
  await greeted(page)
  const still = await drawn(page)
  await page.getByRole('button', { name: /^(?:Talk or w|W)rite to Sophia$/ }).click()
  await page.getByRole('button', { name: 'Talk', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Talking with Sophia' })).toContainText('is listening', {
    timeout: 20_000,
  })
  const faces = new Set<string>()
  for (let i = 0; i < 12; i += 1) {
    faces.add(await drawn(page))
    await page.waitForTimeout(120)
  }
  // Its mouth goes with one's voice: it is never the same for long.
  expect(faces.size).toBeGreaterThan(3)
  expect(faces.has(still)).toBe(false)
})

test('with less motion it is still, whatever happens', async ({ context }) => {
  const page = await signedIn(context, ON)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await opened(page)
  const still = await drawn(page)
  await page.locator('.hb-tick').first().click()
  await page.waitForTimeout(600)
  expect(await drawn(page)).toBe(still)
  expect(await lifted(page)).toBe('')
})
