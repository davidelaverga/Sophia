// What the pilot lets go of: the person's own words once they delete them, and today's Studio whole once the pilot is off
// (Codex's two P1 on #680). Simulated.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { home, OFF, ON, PROJECT, signedIn } from './support.ts'

const HOME = `${ON}/?work=lost&clean=1&scene=1&fx=map,map=many,map=at-11`
const SAID = 'I keep changing my mind about that one.'
const KEPT = 'Ask who loses out if the checklist goes by itself'

const theirs = (page: Page) => home(page).getByText(SAID).or(home(page).getByText(KEPT))

test.describe('what was deleted is not on Home', () => {
  test('nor while what was read of it is still fresh: gone back to at once, it says nothing of it', async ({
    context,
  }) => {
    const page = await signedIn(context, ON)
    await page.goto(HOME)
    await expect(theirs(page)).toHaveCount(2, { timeout: 20_000 })
    // She comes with where one writes to her.
    await page.getByRole('button', { name: 'Write to Sophia', exact: true }).click()
    const field = page.getByRole('textbox', { name: 'Message Sophia' })
    await field.fill('Not sent yet')
    await page.getByRole('button', { name: 'Account', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Your personal data' }).click()
    await page.getByRole('button', { name: 'Delete all personal data', exact: true }).click()
    await page.locator('#c-del').fill('delete')
    await page.getByRole('button', { name: 'Delete everything' }).click()
    await expect(page.locator('#c-del')).toHaveCount(0)
    await page.keyboard.press('Escape')
    // Home was under the sheet all along; and it says no more of it gone back to from another place.
    await expect(home(page).locator('.hb-piece').first()).toBeVisible()
    await expect(theirs(page)).toHaveCount(0)
    if (!(await field.isVisible())) await page.getByRole('button', { name: 'Write to Sophia', exact: true }).click()
    await expect(field).toHaveValue('', { timeout: 3000 })
    await page.getByRole('button', { name: 'Personal', exact: true }).click()
    await page.getByRole('button', { name: 'Home', exact: true }).last().click()
    await expect(home(page).locator('.hb-piece').first()).toBeVisible()
    await expect(theirs(page)).toHaveCount(0)
  })

  test('nor when it was deleted on another device: it goes as this page hears of it', async ({ context }) => {
    const page = await signedIn(context, ON)
    await page.goto(HOME)
    await expect(theirs(page)).toHaveCount(2, { timeout: 20_000 })
    // The other device's own request, and this window looked at again: the projects are read, and their list says it.
    await page.evaluate(() => fetch('/api/v1/personal/erasure', { method: 'POST' }).then(() => undefined))
    await page.evaluate(() => window.dispatchEvent(new Event('visibilitychange')))
    await expect(theirs(page)).toHaveCount(0)
  })
})

const SECTIONS = ['studio', 'goals', 'work', 'knowledge', 'updates', 'map'] as const

const goes = async (page: Page, app: string, path: string) => {
  await page.goto(`${app}${path}?work=lost&fx=map,map=many&next=off`)
  await expect(page.getByText('Fixture project').filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 })
  await page.waitForLoadState('networkidle')
}
/** What a page says, without what the hour changes and what only this build of the two reads (VITE_SOPHIA_LIVE_SOURCES). */
const says = async (page: Page) =>
  (await page.locator('body').innerText())
    .replaceAll(/\b\d+ (seconds?|minutes?|min|s)\b|\b\d{1,2}:\d{2}\b/gu, '#')
    .replaceAll(/What she read\s+Loading what she read…\s+/gu, '')

/** The same address in both builds, and what they say, once all of it is there. */
async function bothSay(context: BrowserContext, path: string): Promise<string[]> {
  const [here, today] = [await signedIn(context, ON), await signedIn(context, OFF)]
  const asked: string[] = []
  here.on('request', (r) => asked.push(new URL(r.url()).pathname))
  await Promise.all([goes(here, ON, path), goes(today, OFF, path)])
  await expect(async () => expect(await says(here)).toBe(await says(today))).toPass({ timeout: 10_000 })
  return asked
}

test.describe('with the pilot off for a page, today’s Studio is there whole', () => {
  for (const section of SECTIONS) {
    test(`${section} is what the build without the pilot has`, async ({ context }) => {
      const asked = await bothSay(context, `/p/${PROJECT}/${section}`)
      expect(asked.filter((path) => /^\/src\/features\/(map|figure)\/.*\.(tsx|css)$/.test(path))).toEqual([])
    })
  }
  test('and a person’s projects are called Work, as they always were', async ({ context }) => {
    await bothSay(context, '/work')
  })
})
