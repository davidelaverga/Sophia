import { expect, test, type Page } from '@playwright/test'
import { lowContrast } from '../e2e/contrast.ts'

// Every panel is one surface (docs/plans/panels-grow.md): it grows out of what was pressed, one goes on and back in it, and it goes back into
// what was pressed. Everyone and everything here is simulated.

type Box = [x: number, y: number, w: number, h: number]
declare global {
  interface Window {
    panelSeen?: Box[]
  }
}

const P = '00000000-0000-4000-8000-0000000000aa'
const fx = (hour: number) =>
  `work=lost&demo=1&clean=1&scene=1&people=4&fx=map,map=many,map=here,map=at-${String(hour)},knows,admin`

const panel = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name })
const account = (page: Page) => page.getByRole('button', { name: 'Account', exact: true })
const row = (page: Page, name: string) => page.getByRole('menuitem', { name })

async function at(page: Page, path: string, hour = 11) {
  await page.goto(`${path}?${fx(hour)}`)
  await expect(account(page)).toBeVisible()
}

/** Whatever it left as it went is gone too: nothing stays over the page. */
const nothingLeft = (page: Page) => expect(page.locator('.panel-goes, .panel-paper')).toHaveCount(0)

/** All of it is in the window, and it is what one presses there. */
async function isWhole(page: Page, name: string | RegExp) {
  const it = panel(page, name)
  await expect(it).toBeVisible()
  await expect(it).not.toHaveAttribute('data-moves')
  const seen = await it.evaluate((el) => {
    const { left, top, right, bottom } = el.getBoundingClientRect()
    const inside = left >= 0 && top >= 0 && right <= window.innerWidth && bottom <= window.innerHeight
    const on = document.elementFromPoint((left + right) / 2, top + 30)
    return { inside, over: el.contains(on), wide: el.scrollWidth <= el.clientWidth }
  })
  expect(seen).toEqual({ inside: true, over: true, wide: true })
}

/** Where its surface was at each frame, from the press on. */
async function moves(page: Page, press: () => Promise<void>) {
  await page.evaluate(() => {
    const seen: Box[] = []
    window.panelSeen = seen
    const look = () => {
      const paper = document.querySelector<HTMLElement>('.panel-paper:not([hidden])')
      const box = paper?.getBoundingClientRect()
      if (box) seen.push([box.x, box.y, box.width, box.height])
      if (seen.length < 400) requestAnimationFrame(look)
    }
    look()
  })
  await press()
  await page.waitForTimeout(700)
  return page.evaluate(() => window.panelSeen ?? [])
}

test('panels · the account’s menu grows out of the picture, and goes back into it', async ({ page }) => {
  await at(page, '/')
  const from = await account(page).boundingBox()
  const grown = await moves(page, () => account(page).click())
  const [first, last] = [grown.at(0), grown.at(-1)]
  expect(first?.[2]).toBeLessThan(120)
  expect(last?.[2]).toBeGreaterThan(280)
  const gone = await moves(page, () => page.keyboard.press('Escape'))
  const end = gone.at(-1)
  expect(Math.abs((end?.[0] ?? 0) - (from?.x ?? 0))).toBeLessThan(12)
  expect(end?.[2]).toBeLessThan(60)
  await expect(account(page)).toBeFocused()
  await nothingLeft(page)
})

test('panels · one goes on to a page and back, always in the same one', async ({ page }) => {
  await at(page, '/')
  await account(page).click()
  await expect(page.getByRole('menu', { name: 'Account' })).not.toHaveAttribute('data-moves')
  // It takes over from the menu: it begins as large as that was, not from nothing.
  const on = await moves(page, () => row(page, 'Settings').click())
  expect(on.at(0)?.[2]).toBeGreaterThan(250)
  await isWhole(page, 'Settings')
  for (const [press, title] of [
    ['Your data', 'Your data'],
    ['How privacy works', 'How privacy works'],
    ['Keyboard shortcuts', 'Keyboard shortcuts'],
    ['Change your name', 'Your name'],
  ] as const) {
    await panel(page, 'Settings').getByRole('button', { name: press }).click()
    await isWhole(page, title)
    await expect(page.getByRole('dialog')).toHaveCount(1)
    await panel(page, title).getByRole('button', { name: 'Back', exact: true }).click()
    // At what one had pressed, to go on from there.
    await expect(panel(page, 'Settings').getByRole('button', { name: press })).toBeFocused()
  }
  await panel(page, 'Settings').getByRole('button', { name: 'Back', exact: true }).click()
  await expect(row(page, 'Settings')).toBeFocused()
  await page.keyboard.press('Escape')
  await nothingLeft(page)
})

test('panels · closed from any page, it closes: nothing of it opens again', async ({ page }) => {
  await at(page, '/')
  for (const close of [
    () => page.keyboard.press('Escape'),
    () => panel(page, 'Your data').getByRole('button', { name: 'Close', exact: true }).click(),
    () => page.mouse.click(30, 700),
  ]) {
    await account(page).click()
    await row(page, 'Settings').click()
    await panel(page, 'Settings').getByRole('button', { name: 'Your data' }).click()
    await expect(panel(page, 'Your data')).toBeVisible()
    await close()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(account(page)).toBeFocused()
    await nothingLeft(page)
  }
})

test('panels · one opened from somewhere else has nowhere to go back to', async ({ page }) => {
  await at(page, '/')
  await page.keyboard.press('Control+/')
  await isWhole(page, 'Keyboard shortcuts')
  await expect(panel(page, 'Keyboard shortcuts').getByRole('button', { name: 'Back', exact: true })).toHaveCount(0)
  // Nor is there a key for what the look has none of.
  await expect(panel(page, 'Keyboard shortcuts')).not.toContainText('dark room')
})

test('panels · with less motion it is there at once, and nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await at(page, '/')
  const seen = await moves(page, async () => {
    await account(page).click()
    await row(page, 'Settings').click()
    await page.keyboard.press('Escape')
  })
  expect(seen).toEqual([])
  await expect(account(page)).toBeFocused()
})

test('panels · what one asks before leaving a project is one question, in place', async ({ page }) => {
  await at(page, `/p/${P}/studio`)
  const name = page.getByRole('button', { name: 'Onboarding pilot' })
  await name.click()
  await row(page, 'Leave project').click()
  await isWhole(page, 'Leave “Onboarding pilot”?')
  await expect(page.getByRole('button', { name: 'Stay', exact: true })).toBeFocused()
  await page.getByRole('button', { name: 'Stay', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await nothingLeft(page)
})

test('panels · in Invite a role opens where it is, and a time is a press', async ({ page }) => {
  await at(page, `/p/${P}/studio`)
  await page.getByRole('button', { name: 'Invite', exact: true }).click()
  await page.getByRole('tab', { name: 'To the project' }).click()
  const role = page.getByRole('button', { name: 'Role of Lucía: Viewer' })
  await role.click()
  await expect(role).toHaveAttribute('aria-expanded', 'true')
  await expect(panel(page, 'Invite')).toContainText('Sees what is there')
  await isWhole(page, 'Invite')
  await page.getByRole('tab', { name: 'A time' }).click()
  const times = panel(page, 'Invite').getByRole('group', { name: 'When', exact: true })
  await expect(times.getByRole('button')).toHaveCount(4)
  await expect(page.getByLabel('Date', { exact: true })).toHaveCount(0)
  await times.getByRole('button', { name: 'Another time' }).click()
  await expect(page.getByLabel('Date', { exact: true })).toBeVisible()
  await isWhole(page, 'Invite')
})

test('panels · on a phone each comes up from the foot, whole and with room to press', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await at(page, '/')
  await account(page).click()
  await row(page, 'Settings').click()
  await isWhole(page, 'Settings')
  const box = await panel(page, 'Settings').boundingBox()
  expect(box?.x).toBe(8)
  expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(836)
  const low = await panel(page, 'Settings')
    .getByRole('button')
    .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height).filter((h) => h < 36))
  expect(low).toEqual([])
})

for (const [hour, when] of [
  [11, 'by day'],
  [21, 'in the evening'],
] as const) {
  test(`panels · each is read ${when}, on Home and in a project`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await at(page, '/', hour)
    await account(page).click()
    expect(await lowContrast(page, '.account-menu')).toEqual([])
    await row(page, 'Settings').click()
    expect(await lowContrast(page, '.sheet')).toEqual([])
    for (const name of ['Your data', 'How privacy works', 'Keyboard shortcuts', 'Change your name']) {
      await panel(page, 'Settings').getByRole('button', { name }).click()
      if (name === 'Your data') await page.getByRole('button', { name: 'Delete all personal data' }).click()
      expect(await lowContrast(page, '.sheet'), name).toEqual([])
      await page.getByRole('button', { name: 'Back', exact: true }).click()
    }
    await at(page, `/p/${P}/studio`, hour)
    await page.getByRole('button', { name: 'Invite', exact: true }).click()
    for (const name of ['To the call', 'To the project', 'A time']) {
      await page.getByRole('tab', { name }).click()
      expect(await lowContrast(page, '.sheet'), name).toEqual([])
    }
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Onboarding pilot' }).click()
    await row(page, 'Leave project').click()
    expect(await lowContrast(page, '.sheet'), 'Leave').toEqual([])
  })
}
