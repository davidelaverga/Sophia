// What was still of the app before the pilot (docs/plans/old-look.md): all of a section, what is said for a moment, and every page there is before
// anyone is in. Simulated.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { OFF, ON, PROJECT, signedIn } from './support.ts'

test.setTimeout(90_000)
const FX = 'work=lost&demo=1&clean=1&scene=1&fx=map,map=many,map=at-11,knows,admin'
const VIEWS = ['goals', 'work', 'knowledge', 'updates'] as const
const DESK = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 844 }

const full = (page: Page) => page.getByRole('region', { name: /, full view$/ })
const opens = (page: Page) => page.getByRole('button', { name: 'Full view', exact: true })
async function listed(context: BrowserContext, view: string, size = DESK): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(`${ON}/p/${PROJECT}/${view}?${FX}`)
  await page.getByRole('button', { name: 'As a list' }).click()
  await expect(opens(page)).toBeVisible()
  return page
}
/** Whether it is where it goes, and still. */
const rests = (page: Page) => expect(full(page)).not.toHaveAttribute('data-moves')
/** What of the canvas behind can be read or pressed. */
const readBehind = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.map-roll :is(button, a, p, span), .map-top :is(h2, h3, p, button)')]
      .filter(
        (el) => el.innerText.trim() !== '' && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
      )
      .map((el) => el.innerText.trim().slice(0, 40)),
  )

// ── All of a section
for (const view of VIEWS)
  test(`${view}: is one paper over its room, out of the press and back into it`, async ({ context }) => {
    const page = await listed(context, view)
    await opens(page).click()
    await rests(page)
    // The room is the same one, and says nothing under it; the foot is where it was.
    await expect(page.locator('.map')).toHaveCount(1)
    await expect(page.locator('.ws')).toHaveCount(0)
    await expect.poll(() => readBehind(page)).toEqual([])
    await expect(opens(page)).toHaveAttribute('aria-expanded', 'true')
    const [paper, foot] = await Promise.all([full(page).boundingBox(), opens(page).boundingBox()])
    expect((paper?.y ?? 0) + (paper?.height ?? 0)).toBeLessThan(foot?.y ?? 0)
    await page.keyboard.press('Escape')
    await expect(full(page)).toHaveCount(0)
    await expect(opens(page)).toBeFocused()
    await expect.poll(async () => (await readBehind(page)).length).toBeGreaterThan(0)
  })

test('whoever waits at the door is beside it, and not over it', async ({ context }) => {
  for (const size of [DESK, PHONE]) {
    const page = await listed(context, 'work', size)
    await opens(page).click()
    await rests(page)
    const [paper, door] = await Promise.all([full(page).boundingBox(), page.locator('.lobby').boundingBox()])
    if (!paper || !door) throw new Error('nobody is at the door')
    expect(door.y + door.height <= paper.y + 1 || door.y >= paper.y + paper.height - 1).toBe(true)
    await page.close()
  }
})

test('its search has its key, a filter leaves as much paper as there is to read, and a new task is written on it', async ({
  context,
}) => {
  const page = await listed(context, 'work')
  await opens(page).click()
  await rests(page)
  const tall = (await full(page).boundingBox())?.height ?? 0
  await page.keyboard.press('/')
  await expect(full(page).getByRole('searchbox')).toBeFocused()
  await full(page)
    .getByRole('button', { name: /^Waits on you/ })
    .click()
  await expect.poll(async () => (await full(page).boundingBox())?.height ?? 0).toBeLessThan(tall)
  await full(page).getByRole('button', { name: 'New task' }).click()
  await expect(full(page).getByRole('textbox', { name: 'What needs doing?' })).toBeFocused()
})

test('a goal opened from it is over it and Esc is that one’s first; a report stands beside it', async ({ context }) => {
  const page = await listed(context, 'goals')
  await opens(page).click()
  await rests(page)
  await full(page)
    .getByRole('button', { name: /^Keep teams through/ })
    .click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(full(page)).toBeVisible()
  await page.getByRole('link', { name: 'Knowledge', exact: true }).click()
  await expect(full(page)).toHaveCount(0)
  await opens(page).click()
  await rests(page)
  await full(page)
    .getByRole('button', { name: /^Pilot readout/ })
    .click()
  const report = page.locator('.report-pane:not([data-leaves] *)')
  await expect(report).toBeVisible()
  await expect
    .poll(async () => {
      const [paper, beside] = await Promise.all([full(page).boundingBox(), report.boundingBox()])
      return (beside?.x ?? 0) - ((paper?.x ?? 0) + (paper?.width ?? 0))
    })
    .toBeGreaterThanOrEqual(0)
})

test('gone to from a task of the board, it is under that task, and each Esc puts one of them away', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await page.setViewportSize(DESK)
  await page.goto(`${ON}/p/${PROJECT}/work?${FX}`)
  await page.getByRole('button', { name: /Try the new help panel/ }).click()
  await page.getByRole('button', { name: 'Review it in the full view' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await expect(full(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(full(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(full(page)).toHaveCount(0)
  // The bar and the foot are there again.
  await expect(page.locator('html')).not.toHaveAttribute('data-panel')
  await expect(page.locator('html')).not.toHaveAttribute('data-full')
  await expect(page.getByRole('link', { name: 'Knowledge', exact: true })).toHaveCSS('opacity', '1')
})

test('from all of a section to another Sophia is there all along', async ({ context }) => {
  const page = await listed(context, 'knowledge')
  await opens(page).click()
  await rests(page)
  await page
    .getByRole('link', { name: /^Tasks/ })
    .first()
    .click()
  await expect(page.locator('.map[data-order="work"]')).toBeVisible()
  await page.waitForTimeout(1200)
  // Her place on the page is one she can be drawn at (map/world/lamp.ts).
  expect(await page.locator('.map-lamp').evaluate((el) => getComputedStyle(el).visibility)).toBe('visible')
})

// ── What is said for a moment
test('a notice comes out of the foot of the page, with no line under it, and its time is told by its press', async ({
  context,
}) => {
  const page = await signedIn(context, ON)
  await page.setViewportSize(DESK)
  await page.goto(`${ON}/personal?${FX},self`)
  await page.getByRole('button', { name: 'Who can see your personal space' }).click()
  await page.getByRole('button', { name: /^Lock now/ }).click()
  const said = page.locator('.toast[data-shown]')
  await expect(said).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('data-rise')
  await expect(page.locator('.rise')).toHaveCount(1)
  await expect(said.locator('.toast-time')).toBeHidden()
  expect(await said.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('0px')
})

// ── The pages before anyone is in
const LINK = '#fixtureInvitationTokenAbcdefghijklmnopqrstu'
const piece = (page: Page) => page.locator('.wi .hb-lead:not([inert] *)')
const herLight = (page: Page) => page.locator('.wi-her:not([inert])')

test('an invitation is the one piece of the way in, and stays it until one is let in', async ({ context }) => {
  const page = await signedIn(context, ON)
  await page.goto(`${ON}/join?fx=map&door=admitted${LINK}`)
  await expect(piece(page).getByRole('heading', { name: 'Mara invited you to the room' })).toBeVisible()
  await expect(page.locator('main.screen')).toHaveCount(0)
  await expect(herLight(page)).toHaveCount(1)
  // It comes out of her first, and then it is where it stays.
  const box = async () => JSON.stringify(await piece(page).boundingBox())
  await expect
    .poll(async () => {
      const was = await box()
      await page.waitForTimeout(150)
      return was === (await box())
    })
    .toBe(true)
  const at = await piece(page).boundingBox()
  await page.getByRole('textbox', { name: 'Your name' }).fill('Ana')
  await page.getByRole('button', { name: 'Ask to come in' }).click()
  await expect(piece(page).getByRole('heading', { name: 'Waiting to be let in, Ana' })).toBeVisible()
  const then = await piece(page).boundingBox()
  expect([then?.x, then?.y]).toEqual([at?.x, at?.y])
  await expect(herLight(page)).toHaveCount(1)
  await expect(piece(page).getByRole('heading', { name: 'You’ve been let in' })).toBeVisible({ timeout: 15_000 })
  // The room comes under it, and it is gone once that has her.
  await expect(page.locator('.guest-tag')).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('.wi')).toHaveCount(0, { timeout: 8_000 })
  await expect(page.getByRole('button', { name: 'Join the call' }).first()).toBeVisible()
})

const DOORS: [string, string][] = [
  ['member', 'Mara invited you to “Clinic launch”'],
  ['expired', 'This door is closed'],
  ['revoked', 'This door is closed'],
  ['used_up', 'This door is closed'],
]
for (const [door, title] of DOORS)
  test(`a link that is ${door} is said on the same piece, on a desk and on a phone`, async ({ context }) => {
    for (const size of [DESK, PHONE]) {
      const page = await signedIn(context, ON)
      await page.setViewportSize(size)
      await page.goto(`${ON}/join?fx=map&door=${door}${LINK}`)
      await expect(piece(page).getByRole('heading', { name: title })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await page.close()
    }
  })

for (const [path, title] of [
  ['terms', 'Terms of use'],
  ['privacy', 'Privacy notice'],
] as const)
  test(`the ${path} are a paper to read on Home’s ground, with the ways on from it`, async ({ context }) => {
    const page = await signedIn(context, ON)
    await page.goto(`${ON}/${path}`)
    await expect(page.locator('.wi-paper').getByRole('heading', { level: 1, name: title })).toBeVisible()
    await expect(page.locator('html')).not.toHaveAttribute('data-way')
    await expect(page.getByRole('link', { name: 'Back to Sophia' })).toHaveAttribute('href', '/')
  })

test('without the pilot they are today’s', async ({ context }) => {
  for (const app of [OFF, ON]) {
    const page = await signedIn(context, app, undefined, false)
    await page.goto(`${app}/terms`)
    await expect(page.locator('main.legal-doc')).toBeVisible()
    await page.goto(`${app}/join?fx=map${LINK}`)
    await expect(page.locator('main.screen')).toBeVisible()
    await expect(page.locator('.wi')).toHaveCount(0)
    await page.close()
  }
})
