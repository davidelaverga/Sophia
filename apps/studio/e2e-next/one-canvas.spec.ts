import { expect, test, type Locator, type Page } from '@playwright/test'
import { ON, PROJECT, signedIn } from './support.ts'

// All of the app is one place (docs/plans/one-canvas.md): what one leaves is there until what one goes to is, Sophia goes from where she
// was, and what stands beside the page is the same paper as any panel. Looked at in each picture of the way. Simulated, all of it.

const FX = 'work=lost&demo=1&clean=1&scene=1&people=4&once=1&fx=map,map=many,map=here,map=at-11,knows,admin'
const P = `/p/${PROJECT}`

interface Seen {
  /** Which of the places are to be seen in this picture, what is left of the last among them. */
  places: string[]
  /** The rooms' names as a list, before there are rooms. */
  list: boolean
}
declare global {
  interface Window {
    byLink?: string[]
    wayThere?: Seen[]
    lamps?: [how: string, x: number | null][]
  }
}

async function at(page: Page, path: string) {
  await page.goto(`${ON}${path}?${FX}`)
  await expect(page.getByRole('button', { name: 'Account', exact: true })).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(1200)
}
const go = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).or(page.getByRole('link', { name })).first().click()
/** Its edges in the window. */
async function edges(it: Locator) {
  const { x, y, width, height } = (await it.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 }
  return { left: x, top: y, right: x + width, bottom: y + height, width, height }
}
const nothingLeft = (page: Page) => expect(page.locator('[data-leaves], .panel-goes, .self-leaves')).toHaveCount(0)

/** Each picture of the way, from the press until `there`. */
async function way(page: Page, press: () => Promise<void>, there: string): Promise<readonly Seen[]> {
  await page.evaluate(() => {
    const seen: Seen[] = []
    window.wayThere = seen
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends only this function to the page
    const isSeen = (el: Element) => {
      let much = el.checkVisibility() ? 1 : 0
      for (let up: Element | null = el; up; up = up.parentElement) much *= Number(getComputedStyle(up).opacity)
      return much > 0.04
    }
    const PLACES = ['main.vh-home', '.places[data-face]', '.places .ws', '.shell', '[data-leaves]', '.hb-goes-in']
    const look = () => {
      const list = document.querySelector('.places:not([data-face], [data-leaves]) .c3-projects')
      seen.push({
        places: PLACES.filter((one) => [...document.querySelectorAll(one)].some(isSeen)),
        list: list !== null && isSeen(list) && document.querySelector('.places .ws[data-shelf]') === null,
      })
      if (window.wayThere === seen) requestAnimationFrame(look)
    }
    look()
  })
  await press()
  await expect(page.locator(there).first()).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(1100)
  const all = await page.evaluate(() => {
    const seen = window.wayThere ?? []
    delete window.wayThere
    return seen
  })
  expect(all.length).toBeGreaterThan(5)
  return all
}

test('from one place to another there is always one of them to see, and nothing of the last is left', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await at(page, '/')
  const steps: [string, () => Promise<void>, string][] = [
    ['to one’s projects', () => go(page, 'Projects'), '.places .ws[data-shelf]'],
    ['back Home', () => page.locator('#root .bar-places').getByRole('button', { name: /^Home/ }).click(), '.hb-piece'],
    ['to a task', () => page.getByRole('button', { name: 'See the task it’s about' }).click(), '.map'],
    ['Home from there', () => page.goBack().then(() => undefined), '.hb-piece'],
  ]
  for (const [says, press, there] of steps) {
    const all = await way(page, press, there)
    expect(
      all.filter(({ places }) => places.length === 0),
      `${says}: a picture with no place in it`,
    ).toEqual([])
    expect(
      all.filter(({ list }) => list),
      `${says}: one’s projects as a list, before their rooms`,
    ).toEqual([])
    await nothingLeft(page)
  }
})

test('gone back at once, there is one of each place, and nothing of what was on its way', async ({ context }) => {
  const page = await signedIn(context, ON)
  await at(page, '/')
  await go(page, 'Personal')
  await expect(page.locator('.places[data-face]:not(.self-stays) .self-orb')).toBeAttached()
  await page.goBack()
  await expect(page.locator('main.vh-home:not(.self-leaves, [data-leaves])')).toBeVisible()
  expect(await page.locator('main.vh-home').count()).toBe(1)
  await page.waitForTimeout(700)
  await nothingLeft(page)
  await expect(page.locator('.self-stays')).toHaveCount(0)
})

test('from the Studio to the goals Sophia goes, and is not put out on the way', async ({ context }) => {
  const page = await signedIn(context, ON)
  await page.addInitScript(() => performance.setResourceTimingBufferSize(20_000))
  await at(page, `${P}/studio`)
  await expect(page.locator('.room-stage[data-set]')).toBeVisible({ timeout: 20_000 })
  await page.evaluate(async () => {
    const all = performance.getEntriesByType('resource').map(({ name }) => name)
    const url = all.find((name) => name.includes('/world/world.ts')) ?? ''
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the page's own module, by the address it asked for
    const world = (await import(url)) as {
      roomNow: () => { scene: { lamp: (to: { x: number } | null, how: string) => void } } | null
    }
    const scene = world.roomNow()?.scene
    if (!scene) throw new Error('no room is drawn')
    const [told, lamp] = [[] as [string, number | null][], scene.lamp]
    window.lamps = told
    scene.lamp = (to, how) => {
      told.push([how, to && to.x])
      lamp(to, how)
    }
  })
  await page.getByRole('link', { name: 'Goals' }).click()
  await expect(page.locator('.map-lamp')).toBeAttached()
  await page.waitForTimeout(700)
  const lamps = (await page.evaluate(() => window.lamps)) ?? []
  expect(lamps.some(([how, x]) => how === 'goes' && x !== null)).toBe(true)
  expect(lamps.filter(([, x]) => x === null)).toEqual([])
})

test('from one section to the next the bar and what is beside the page are never under what goes', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await at(page, `${P}/work`)
  await page.evaluate(() => {
    const over: string[] = []
    window.byLink = over
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- page.evaluate sends only this function to the page
    const depth = (el: Element) => Number(getComputedStyle(el).zIndex) || 0
    const look = () => {
      const bar = document.querySelector('#root .shell > .topbar')
      for (const one of document.querySelectorAll('[data-leaves]'))
        if (bar) over.push(depth(one) < depth(bar) ? 'under' : `${one.localName} ${String(depth(one))}`)
      requestAnimationFrame(look)
    }
    look()
  })
  await page.getByRole('link', { name: 'Goals' }).click()
  await expect.poll(() => page.evaluate(() => window.byLink?.length ?? 0)).toBeGreaterThan(0)
  await nothingLeft(page)
  expect(new Set(await page.evaluate(() => window.byLink))).toEqual(new Set(['under']))
})

test('into a room by its picture, it is of the room as one has it', async ({ context }) => {
  const page = await signedIn(context, ON)
  await at(page, '/')
  await page.getByRole('button', { name: /^Onboarding pilot/ }).click()
  await expect(page.locator('.hb-goes-in')).toHaveAttribute('src', /-plain/)
  await expect(page.locator('.hb-goes-in')).toHaveCount(0, { timeout: 20_000 })
  await expect(page.locator('.room-stage')).toHaveAttribute('data-clear', '')
})

test('the chat is a paper beside the room, that comes out of its control and goes back into it', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await at(page, `${P}/studio`)
  const [root, panel, stage] = [
    page.locator(':root'),
    page.locator('.side-panel:not(.panel-words)'),
    page.locator('.room-stage'),
  ]
  const wide = async () => (await edges(stage)).width
  const before = await wide()
  const chat = page.locator('.panel-toggles [data-panel="chat"]')
  await chat.click()
  await expect(panel).toBeVisible()
  await expect(panel).not.toHaveAttribute('data-moves')
  // The room goes aside for it, and goes on saying what it says.
  await expect.poll(wide).toBeLessThan(before - 300)
  await expect(root).not.toHaveAttribute('data-panel')
  const paper = await edges(panel)
  expect((await edges(stage)).right).toBeLessThanOrEqual(paper.left + 1)
  // Who is in the call is as high as they are; and pressed from the foot, it closes from there.
  await page.locator('.panel-toggles [data-panel="people"]').click()
  await expect.poll(async () => (await edges(panel)).height).toBeLessThan(paper.height - 200)
  await expect(panel.locator('.person .panel-someone')).toHaveCount(3)
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
  await nothingLeft(page)
  await expect.poll(wide).toBeGreaterThan(before - 2)
})

test('beside a report every section is read from the first of it on', async ({ context }) => {
  const page = await signedIn(context, ON)
  await at(page, `${P}/knowledge`)
  await page.getByRole('button', { name: /^Report: Sample reports/ }).click()
  await page.getByRole('button', { name: 'Read the report' }).click()
  const report = page.locator('.report-pane')
  await expect(report).toBeVisible()
  await expect(report).not.toHaveAttribute('data-moves')
  for (const section of ['Tasks', 'Goals']) {
    await page.getByRole('link', { name: section }).click()
    await expect(page.locator('.map .land-name, .map .ledge-said, .map .land-piece').first()).toBeVisible()
    await page.waitForTimeout(1500)
    const first = await page
      .locator('.map .land-name')
      .evaluateAll((all) => Math.min(...all.map((el) => el.getBoundingClientRect().left)))
    if (Number.isFinite(first)) expect(first, section).toBeGreaterThanOrEqual(0)
    const door = await edges(page.locator('.door'))
    expect(door.left, `${section}: who is at the door`).toBeGreaterThanOrEqual(0)
    expect(door.right, `${section}: who is at the door`).toBeLessThanOrEqual((await edges(report)).left)
  }
  await page.getByRole('button', { name: 'Close', exact: true }).last().click()
  await expect(report).toHaveCount(0)
  await nothingLeft(page)
})

test('asked by name, what the app does is in the middle, and the page says nothing meanwhile', async ({ context }) => {
  const page = await signedIn(context, ON)
  await at(page, `${P}/work`)
  await page.keyboard.press('Control+k')
  const palette = page.locator('.palette')
  await expect(palette).toBeVisible()
  await expect(palette).not.toHaveAttribute('data-moves')
  const box = await edges(palette)
  expect(Math.abs((box.left + box.right) / 2 - 640)).toBeLessThan(2)
  await expect.poll(() => page.locator('.map .lands').evaluate((el) => getComputedStyle(el).opacity)).toBe('0')
  // It stands over the middle: the room has no side to go to.
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--panel-left'))).toBe('')
  await page.keyboard.press('Escape')
  await expect(palette).toHaveCount(0)
  await nothingLeft(page)
  await expect.poll(() => page.locator('.map .lands').evaluate((el) => getComputedStyle(el).opacity)).toBe('1')
})

test('in the evening where one writes is as it is by itself, wherever one comes from', async ({ context }) => {
  const page = await signedIn(context, ON)
  const ground = () =>
    page.locator('.places .self-foot .message-bar').evaluate((el) => getComputedStyle(el).backgroundColor)
  await page.goto(`${ON}/personal?${FX.replace('at-11', 'at-21')}`)
  await expect(page.locator('.places .self-foot .message-bar')).toBeVisible({ timeout: 20_000 })
  const alone = await ground()
  await go(page, 'Projects')
  await expect(page.locator('.places .ws[data-shelf]')).toBeVisible({ timeout: 20_000 })
  await nothingLeft(page)
  await go(page, 'Personal')
  await nothingLeft(page)
  await expect.poll(ground).toBe(alone)
})

test('opened by a link, a section is there with its room: neither is seen without the other', async ({ context }) => {
  const page = await signedIn(context, ON)
  await page.addInitScript(() => {
    const seen: string[] = []
    window.byLink = seen
    const look = () => {
      const over = document.querySelector('.wi:not([data-goes])')
      const bare = document.querySelector('.shell') && !document.querySelector('.shell :is(main.mapped, .room-stage)')
      if (bare && !over) seen.push('a project without its room')
      requestAnimationFrame(look)
    }
    look()
  })
  await page.goto(`${ON}${P}/updates?${FX}`)
  await expect(page.locator('main.mapped')).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.wi')).toHaveCount(0, { timeout: 5000 })
  expect(await page.evaluate(() => window.byLink)).toEqual([])
})

test('with less motion one is there at once, and nothing is left on its way out', async ({ context }) => {
  const page = await signedIn(context, ON)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await at(page, '/')
  for (const [name, there] of [
    ['Projects', '.places .ws'],
    ['Personal', '.places[data-face]'],
  ] as const) {
    const all = await way(page, () => go(page, name), there)
    expect(all.filter(({ places }) => places.includes('[data-leaves]'))).toEqual([])
  }
})

test('@phone the chat is all of the window under the bar, and where one writes is in it', async ({ context }) => {
  const page = await signedIn(context, ON)
  await page.setViewportSize({ width: 390, height: 844 })
  await at(page, `${P}/studio`)
  await page.getByRole('button', { name: 'More of the room' }).click()
  await page.locator('.panel-toggles [data-panel="chat"]').click()
  const panel = page.locator('.side-panel')
  await expect(panel).not.toHaveAttribute('data-moves')
  const paper = await edges(panel)
  expect(paper.bottom).toBeLessThanOrEqual(844)
  expect((await edges(panel.locator('.message-bar'))).bottom).toBeLessThanOrEqual(paper.bottom)
  // Who is at the door is let in from over it, and covers nobody's words.
  const said = await edges(panel.locator('.contribution-text').first())
  expect((await edges(page.locator('.lobby'))).bottom).toBeLessThanOrEqual(said.top)
})
