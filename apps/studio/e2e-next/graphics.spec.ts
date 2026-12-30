// How much of the room is drawn (docs/plans/graphics.md): it is chosen in Settings and seen at once; left to it, it goes to less by itself and says so
// with the way back; and whoever chose is only offered another. Simulated: every account and word is made up.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { ON, PROJECT, signedIn } from './support.ts'

test.setTimeout(60_000)
const FX = 'work=lost&demo=1&clean=1&scene=1&people=5&fx=map,map=many,map=here,knows,map=at-11,graphics'
const SLOW = { is: 'went', slow: true, took: 40 }

async function open(context: BrowserContext) {
  const page = await signedIn(context, ON)
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${ON}/p/${PROJECT}/studio?${FX}`)
  await expect(page.locator('#root .dock .pill.primary')).toBeVisible({ timeout: 25_000 })
  await page.waitForTimeout(1500)
  // However this machine is at it, from here it is told.
  await tells(page, { is: 'starts', card: 'quick' })
  return page
}
const tells = (page: Page, detail: object) =>
  page.evaluate((d) => window.dispatchEvent(new CustomEvent('fixture.graphics', { detail: d })), detail)
const kept = (page: Page) => page.evaluate(() => localStorage.getItem('sophia.graphics.v1'))
const said = (page: Page) => page.locator('.toast[data-shown]')
const press = (page: Page, name: string) => said(page).getByRole('button', { name, exact: true }).click()

async function settings(page: Page) {
  await page.getByRole('button', { name: 'Account', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Settings' }).click()
  return page.getByRole('group', { name: 'Graphics' })
}

test('it is chosen in Settings, says what it is, and is kept', async ({ context }) => {
  const page = await open(context)
  const all = await settings(page)
  await expect(page.getByText('High now. It changes by itself, and says so.')).toBeVisible()
  await all.getByRole('button', { name: 'Low' }).click()
  await expect(page.getByText('No reflections. Uses the least battery.')).toBeVisible()
  expect(await kept(page)).toBe('low')
  // Of what they chose themselves nothing is said over it.
  await expect(said(page)).toHaveCount(0)
  await all.getByRole('button', { name: 'Automatic' }).click()
  await expect(page.getByText('High now. It changes by itself, and says so.')).toBeVisible()
  expect(await kept(page)).toBeNull()
})

test('left to it, it goes to less when it is slow and says so; what there was is one press away, and stays', async ({
  context,
}) => {
  const page = await open(context)
  await tells(page, SLOW)
  await expect(said(page)).toContainText('Lighter graphics, to keep it smooth')
  await press(page, 'Undo')
  await expect(said(page)).toHaveCount(0)
  expect(await kept(page)).toBe('high')
})

test('whoever chose keeps it: another is offered, and once', async ({ context }) => {
  const page = await open(context)
  await (await settings(page)).getByRole('button', { name: 'High' }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('group', { name: 'Graphics' })).toHaveCount(0)
  await page.waitForTimeout(900)
  await tells(page, SLOW)
  await expect(said(page)).toContainText('High graphics are slow here')
  expect(await kept(page)).toBe('high')
  await press(page, 'Use Medium')
  expect(await kept(page)).toBe('medium')
})
