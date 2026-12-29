import { expect, test, type Page } from '@playwright/test'
import { lowContrast } from '../e2e/contrast.ts'

// Every panel is one surface (docs/plans/panels-grow.md): it grows out of what was pressed, one goes on and back in it, and it goes back into
// what was pressed. Everyone and everything here is simulated.

type Box = [x: number, y: number, w: number, h: number]
declare global {
  interface Window {
    panelSeen?: Box[]
    offPaper?: string[]
    titleSeen?: number[]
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
      const paper = document.querySelector('.panel-paper > path')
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
    await expect(panel(page, 'Settings')).toBeVisible()
    await page.keyboard.press('Escape')
  })
  // The menu and the page, each only where it stands.
  expect(new Set(seen.map(([, , w]) => Math.round(w)))).toEqual(new Set([292, 420]))
  await expect(account(page)).toBeFocused()
  await nothingLeft(page)
})

/** What can be read of the page, outside whatever panel is over it. */
const wordsBehind = (page: Page) =>
  page.evaluate(() => {
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends only this function to the page
    const seen = (el: Element, words: Node) => {
      const range = document.createRange()
      range.selectNodeContents(words)
      const { right, bottom, left, top } = range.getBoundingClientRect()
      if (right <= 0 || bottom <= 0 || left >= window.innerWidth || top >= window.innerHeight) return false
      let there = 1
      for (let up: Element | null = el; up; up = up.parentElement) {
        // Only to be heard: a box of a pixel.
        if (up.clientWidth === 1 && up.clientHeight === 1) return false
        // One without a box of its own hides nothing.
        const { opacity, display } = getComputedStyle(up)
        if (display !== 'contents') there *= Number(opacity)
      }
      return there > 0.05 && el.checkVisibility({ visibilityProperty: true })
    }
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const read: string[] = []
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      const [el, words] = [node.parentElement, node.nodeValue?.trim()]
      if (el && words && !el.closest('.sheet, .menu, .sr-only, script, style') && seen(el, node)) read.push(words)
    }
    return read
  })
/** The name of the app, the day it is and an initial are known by sight. */
const bySight = (words: string) => words === 'Sophia' || words.length <= 2

for (const [place, where] of [
  ['Home', '/'],
  ['one’s own space', '/personal'],
  ['the room', `/p/${P}/studio`],
  ['Goals', `/p/${P}/goals`],
  ['Tasks', `/p/${P}/work`],
  ['Knowledge', `/p/${P}/knowledge`],
] as const) {
  test(`panels · in ${place} the page makes way: there is one thing to read, and all of it is back after`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await at(page, where)
    await expect.poll(async () => (await wordsBehind(page)).length).toBeGreaterThan(8)
    await page.waitForTimeout(600)
    const before = await wordsBehind(page)
    await account(page).click()
    await row(page, 'Settings').click()
    await expect(panel(page, 'Settings')).toBeVisible()
    await expect.poll(async () => (await wordsBehind(page)).filter((w) => !bySight(w))).toEqual([])
    await page.keyboard.press('Escape')
    await expect.poll(async () => (await wordsBehind(page)).length).toBeGreaterThanOrEqual(before.length - 1)
  })
}

test('panels · Home steps aside, each piece of it, and is where it was after', async ({ page }) => {
  await at(page, '/')
  const pieces = () =>
    page.locator('.hb [data-moves]').evaluateAll((all) =>
      all.map((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return [x, y, width, height].map(Math.round)
      }),
    )
  await page.waitForTimeout(1500)
  await page.mouse.move(640, 400)
  await page.waitForTimeout(600)
  const before = await pieces()
  await account(page).click()
  await row(page, 'Settings').click()
  await isWhole(page, 'Settings')
  await page.waitForTimeout(900)
  const box = await panel(page, 'Settings').boundingBox()
  const under = (await pieces()).filter(([x = 0, , w = 0]) => x + w > (box?.x ?? 0))
  expect(under).toEqual([])
  await page.keyboard.press('Escape')
  await page.mouse.move(640, 400)
  await expect.poll(pieces, { timeout: 4000 }).toEqual(before)
  // Where it was, to the pixel, it still settles for a moment; then nothing of the way is left on it.
  await expect(page.locator('.hb [data-moves][style*="scale"]')).toHaveCount(0)
})

test('panels · what one pressed becomes the title: it sets out from its row', async ({ page }) => {
  await at(page, '/')
  await account(page).click()
  await expect(page.getByRole('menu', { name: 'Account' })).not.toHaveAttribute('data-moves')
  const from = await row(page, 'Settings').boundingBox()
  await page.evaluate(() => {
    const seen: number[] = []
    window.titleSeen = seen
    const look = () => {
      const title = document.querySelector('.sheet:not(.panel-words) .sheet-head h2')
      if (title) seen.push(title.getBoundingClientRect().y)
      if (seen.length < 60) requestAnimationFrame(look)
    }
    look()
  })
  await row(page, 'Settings').click()
  await page.waitForTimeout(900)
  const all = await page.evaluate(() => window.titleSeen ?? [])
  expect(Math.abs((all.at(0) ?? 0) - (from?.y ?? 0))).toBeLessThan(30)
  expect(all.at(-1)).toBeLessThan(40)
})

test('panels · as it goes nothing is read off its paper', async ({ page }) => {
  await at(page, '/')
  await account(page).click()
  await row(page, 'Settings').click()
  await isWhole(page, 'Settings')
  await page.evaluate(() => {
    const off: string[] = []
    window.offPaper = off
    let frames = 0
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends only this function to the page
    const there = (el: Element) => {
      let is = 1
      for (let up: Element | null = el; up && !up.matches('.panel-goes'); up = up.parentElement)
        is *= Number(getComputedStyle(up).opacity)
      return is > 0.3
    }
    // They are cut by the paper's own edge, and gone long before that is.
    const look = () => {
      const words = [...document.querySelectorAll('.panel-goes .panel-words *')].filter(
        (el) => el.children.length === 0,
      )
      const paper = document.querySelector('.panel-goes .panel-paper > path')
      if (!paper || frames > 12)
        for (const el of words) if (el.textContent.trim().length > 1 && there(el)) off.push(el.textContent)
      if ((frames += 1) < 60) requestAnimationFrame(look)
    }
    look()
  })
  await page.keyboard.press('Escape')
  await page.waitForTimeout(1100)
  expect(await page.evaluate(() => window.offPaper)).toEqual([])
  await nothingLeft(page)
})

test('panels · from a project one’s own pages are over the room, and go back to Settings', async ({ page }) => {
  await at(page, `/p/${P}/studio`)
  for (const [press, title] of [
    ['How privacy works', 'How privacy works'],
    ['Your data', 'Your data'],
  ] as const) {
    await account(page).click()
    await row(page, 'Settings').click()
    await panel(page, 'Settings').getByRole('button', { name: press }).click()
    await expect(panel(page, title)).toBeVisible()
    expect(new URL(page.url()).pathname).toBe(`/p/${P}/studio`)
    await panel(page, title).getByRole('button', { name: 'Back', exact: true }).click()
    await expect(panel(page, 'Settings').getByRole('button', { name: press })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  }
})

test('panels · a key goes down as it is pressed, and what would be deleted is seen going', async ({ page }) => {
  await at(page, '/')
  await page.keyboard.press('Control+/')
  await expect(panel(page, 'Keyboard shortcuts')).toBeVisible()
  await page.keyboard.down('Control')
  await expect(page.locator('.panel-keys kbd[data-down]').first()).toHaveText('Ctrl')
  await page.keyboard.up('Control')
  await expect(page.locator('.panel-keys kbd[data-down]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await account(page).click()
  await row(page, 'Your personal data').click()
  const all = await page.locator('.kept-pile i:not([data-none])').count()
  expect(all).toBeGreaterThan(1)
  await page.getByRole('button', { name: 'Delete all personal data' }).click()
  await page.keyboard.type('del')
  await expect(page.locator('.kept-pile i[data-goes]')).toHaveCount(Math.ceil(all / 2))
  await page.keyboard.type('x')
  await expect(page.locator('.kept-pile i[data-goes]')).toHaveCount(0)
  await page.keyboard.press('Backspace')
  await page.keyboard.type('ete')
  await expect(page.locator('.kept-pile i[data-goes]')).toHaveCount(all)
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
