// The night, in all of the pilot at once, and what is said for a moment (docs/plans/night.md). Simulated: every account and word is made up.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { ON, PROJECT, signedIn } from './support.ts'

const root = (page: Page) => page.locator('html')
const kept = (page: Page) => page.evaluate(() => localStorage.getItem('sophia.theme'))
const FX = 'fx=map,map=many,map=here,self,self=table,map=at-'
const at = (path: string, hour: number) => `${ON}${path}?work=lost&demo=1&clean=1&scene=1&${FX}${String(hour)}`

async function opened(context: BrowserContext, path: string, hour: number): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.goto(at(path, hour))
  // The first page of all has everything still to come.
  await expect(root(page)).toHaveAttribute('data-next-room', '', { timeout: 20_000 })
  return page
}
/** How light a colour of the page is, 0…1, by the name it has. */
const light = (page: Page, sel: string, name: string) =>
  page
    .locator(sel)
    .first()
    .evaluate((el, of) => {
      const pen = document.createElement('canvas').getContext('2d')
      if (!pen) return -1
      pen.fillStyle = getComputedStyle(el).getPropertyValue(of).trim()
      pen.fillRect(0, 0, 1, 1)
      const [r = 0, g = 0, b = 0] = pen.getImageData(0, 0, 1, 1).data
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
    }, name)

test.describe('one night for all of it', () => {
  for (const view of ['studio', 'map', 'goals', 'work', 'knowledge', 'updates'])
    test(`by the hour: ${view} is dark at nine in the evening, and its words are light`, async ({ context }) => {
      const page = await opened(context, `/p/${PROJECT}/${view}`, 21)
      await expect(root(page)).toHaveAttribute('data-night', '')
      expect(await light(page, '.shell', '--text')).toBeGreaterThan(0.9)
      expect(await light(page, '.shell', '--surface-raised')).toBeLessThan(0.2)
      expect(await light(page, 'body', '--panel-paper')).toBeLessThan(0.2)
    })

  test('by day it is light, with nothing of the night left on it', async ({ context }) => {
    const page = await opened(context, `/p/${PROJECT}/studio`, 11)
    await expect(root(page)).not.toHaveAttribute('data-night')
    expect(await light(page, '.shell', '--text')).toBeLessThan(0.2)
    expect(await light(page, '.shell', '--surface-raised')).toBeGreaterThan(0.9)
  })

  test('it is chosen in Settings, kept, and given back to the hour', async ({ context }) => {
    const page = await opened(context, '/', 11)
    await page.getByRole('button', { name: 'Account' }).click()
    await page
      .getByRole('menuitem', { name: 'Settings' })
      .or(page.getByRole('button', { name: 'Settings' }))
      .click()
    const light1 = page.getByRole('group', { name: 'Appearance' })
    await expect(page.getByText('Dark from 7 in the evening until 6 in the morning.')).toBeVisible()
    await light1.getByRole('button', { name: 'Dark', exact: true }).click()
    // As ink, that runs from what was pressed and dries into the page.
    await expect(root(page)).toHaveAttribute('data-turns', 'ink')
    await expect(page.locator('.turn-ink')).toBeAttached()
    await expect(root(page)).toHaveAttribute('data-night', '')
    // The light has gone out over all of it, and nothing of that is left.
    await expect(root(page)).not.toHaveAttribute('data-turns')
    await expect(page.locator('.turn-ink')).toHaveCount(0)
    expect(await kept(page)).toBe('dark')
    await page.reload()
    await expect(root(page)).toHaveAttribute('data-night', '')

    await page.getByRole('button', { name: 'Account' }).click()
    await page
      .getByRole('menuitem', { name: 'Settings' })
      .or(page.getByRole('button', { name: 'Settings' }))
      .click()
    await light1.getByRole('button', { name: 'By the hour', exact: true }).click()
    await expect(root(page)).not.toHaveAttribute('data-night')
    expect(await kept(page)).toBeNull()
  })

  test('its key turns it, and with less motion it is there at once', async ({ context }) => {
    const page = await opened(context, `/p/${PROJECT}/studio`, 11)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect(page.getByRole('button', { name: /^Join the/ }).first()).toBeVisible()
    // All that opens the page has been said: its keys are the page's from then on.
    await expect(root(page)).toHaveAttribute('data-world', '')
    await expect(root(page)).not.toHaveAttribute('data-said')
    await page.keyboard.press('ControlOrMeta+Shift+L')
    await expect(root(page)).toHaveAttribute('data-night', '')
    await expect(root(page)).not.toHaveAttribute('data-turns')
    await page.keyboard.press('ControlOrMeta+Shift+L')
    await expect(root(page)).not.toHaveAttribute('data-night')
    expect(await kept(page)).toBe('light')
  })
})

/** Where each is in the window. */
const boxOf = async (page: Page, sel: string) => {
  const box = await page.locator(sel).first().boundingBox()
  if (!box) throw new Error(`${sel} isn’t there`)
  return box
}
const NOTICE = '.toast[data-shown]'
async function copied(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Account' }).click()
  await page.getByRole('menuitem', { name: /^Your (personal )?data/ }).click()
  await page.getByRole('button', { name: 'Copy everything as text' }).click()
  await expect(page.locator(NOTICE)).toBeVisible()
}

test.describe('what is said for a moment comes out of the page', () => {
  test.beforeEach(({ context }) => context.grantPermissions(['clipboard-read', 'clipboard-write']))

  test('out of the page’s edge, beside a panel and never under it, and back into it', async ({ context }) => {
    const page = await opened(context, '/', 21)
    await copied(page)
    await expect(root(page)).toHaveAttribute('data-rise', 'edge')
    const [notice, panel] = [await boxOf(page, NOTICE), await boxOf(page, '.sheet-backdrop .sheet')]
    const { height } = page.viewportSize() ?? { height: 0 }
    expect(notice.y + notice.height).toBeGreaterThan(height - 12)
    expect(notice.x + notice.width).toBeLessThanOrEqual(panel.x)
    await expect(page.locator('.rise')).toHaveCount(1)
    // Once it has been said nothing of it is left on the page.
    await expect(page.locator(NOTICE)).toHaveCount(0, { timeout: 12_000 })
    await expect(page.locator('.rise')).toHaveCount(0)
    await expect(root(page)).not.toHaveAttribute('data-rise')
  })

  test('in one’s own space, out of the field: over it, in its middle, and what lay behind it makes way', async ({
    context,
  }) => {
    const page = await opened(context, '/personal', 21)
    await expect(page.locator('.self-tab').first()).toBeVisible()
    await copied(page)
    await page.keyboard.press('Escape')
    await expect(root(page)).toHaveAttribute('data-rise', 'field')
    const [notice, bar] = [await boxOf(page, NOTICE), await boxOf(page, '.self .message-bar')]
    expect(Math.abs(notice.y + notice.height - bar.y)).toBeLessThan(6)
    expect(Math.abs(notice.x + notice.width / 2 - (bar.x + bar.width / 2))).toBeLessThan(2)
    await expect(page.locator('.self-tabs')).toHaveCSS('opacity', '0')
    await expect(page.locator(NOTICE)).toHaveCount(0, { timeout: 12_000 })
    await expect(page.locator('.self-tabs')).toHaveCSS('opacity', '1')
  })

  test('in a project, out of its foot, and never past the end of that', async ({ context }) => {
    const page = await opened(context, `/p/${PROJECT}/studio`, 21)
    await expect(page.locator('.room-stage[data-ledge]')).toBeVisible()
    await page.getByRole('button', { name: 'Account' }).click()
    await page.getByRole('menuitem', { name: /^Your (personal )?data/ }).click()
    await page.getByRole('button', { name: 'Copy everything as text' }).click()
    await expect(page.locator(NOTICE)).toBeVisible()
    await expect(root(page)).not.toHaveAttribute('data-rise')
    const from = await page.evaluate(() => parseFloat(document.documentElement.style.getPropertyValue('--ledge-left')))
    const notice = await boxOf(page, NOTICE)
    expect(from).toBeGreaterThan(0)
    expect(notice.x).toBeGreaterThanOrEqual(from - 1)
  })
})
