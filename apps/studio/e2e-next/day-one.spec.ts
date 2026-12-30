// What a real first day has and the fixture page hadn't, found on the local stack (docs/plans/on-the-real-stack.md): nobody has made
// a figure, there is one meeting and no more, it is late, and the way in may never come. Simulated.
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'
import { lowContrast } from '../e2e/contrast.ts'
import { home, ON, PROJECT, signedIn } from './support.ts'
import { MORNING } from './self-support.ts'

test.use(MORNING)

/** What is painted between the window and the canvas: whatever fills the window with a ground of its own and is not under it. */
const over = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector('.vw canvas')
    if (!canvas) return ['no canvas']
    const fills = [...document.querySelectorAll<HTMLElement>('body, body *')].filter((el) => {
      const { width, height } = el.getBoundingClientRect()
      return !el.contains(canvas.parentElement) || el === document.body
        ? width >= window.innerWidth && height >= window.innerHeight * 0.9 && el !== canvas
        : false
    })
    return fills
      .filter((el) => {
        const { backgroundColor, backgroundImage, opacity, visibility } = getComputedStyle(el)
        const clear = backgroundColor === 'transparent' || backgroundColor.endsWith(', 0)')
        return opacity !== '0' && visibility === 'visible' && (!clear || backgroundImage !== 'none')
      })
      .map((el) => `${el.tagName}.${el.className}`)
  })

// The ground the page painted for the way in is over the canvas: whoever has no way in to go on from it takes it away.
for (const [when, blocked] of [
  ['it is there', false],
  ['its file never comes', true],
] as const)
  test(`the way in, when ${when}: the room behind a project is seen`, async ({ context }) => {
    const page = await signedIn(context, ON)
    if (blocked) await context.route(/\/way-in\/WayIn\.tsx/u, (route) => route.abort())
    await page.goto(`${ON}/p/${PROJECT}/goals?work=lost&clean=1&scene=1&fx=map,map=many,map=at-11`)
    await expect(page.locator('.land-name').first()).toBeVisible({ timeout: 20_000 })
    await expect.poll(() => over(page)).toEqual([])
    await expect(page.locator('html')).not.toHaveAttribute('data-way')
  })

const LATE = `${ON}/p/${PROJECT}/studio?work=lost&demo=1&clean=1&scene=1&people=3&fx=map,map=many,map=here,map=at-21`
for (const [where, width, height] of [
  ['a desk', 1280, 800],
  ['a small window', 1024, 700],
] as const)
  test(`with no figure made, everyone has a seat at the table and a name that is read, at ${where}`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width, height })
    // By day, whatever the hour of whoever runs it: at night the card is a night's.
    await page.addInitScript(() => localStorage.setItem('sophia.theme', 'light'))
    await page.goto(LATE)
    await page.locator('.dock .pill.primary').click({ timeout: 20_000 })
    await expect(page.locator('.gathered-seat[data-table]')).toHaveCount(4, { timeout: 20_000 })
    await expect(page.locator('.presences')).toHaveCount(0)
    await expect(page.locator('.gathered-seat canvas.face')).toHaveCount(0)
    // Each name is written on the table, with nothing under it (docs/plans/room-on-a-phone.md).
    const grounds = await page
      .locator('.gathered-seat .name')
      .evaluateAll((all) => all.map((el) => getComputedStyle(el).backgroundColor))
    expect(new Set(grounds)).toEqual(new Set(['rgba(0, 0, 0, 0)']))
  })

const WORLD = `/@fs/${fileURLToPath(new URL('../src/features/map/world/world.ts', import.meta.url))
  .replaceAll('\\', '/')
  .replace(/^\//u, '')}`
/** How many of those at the table the room draws up on their seats: nobody it doesn't. */
const drawn = (page: Page): Promise<number> =>
  page.evaluate<number>(`import('${WORLD}').then(({ roomNow }) =>
    [...document.querySelectorAll('.gathered-seat')].filter(
      (li) => li.querySelector('canvas.face') && (roomNow()?.scene.sits(li.dataset.actor) ?? 0) > 0.5,
    ).length)`)

test('whoever’s figure is heard of once they are at the table is drawn in the room, and is their light again without it', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(LATE)
  await page.locator('.dock .pill.primary').click({ timeout: 20_000 })
  await expect(page.locator('.gathered-seat[data-table]')).toHaveCount(4, { timeout: 20_000 })
  expect(await drawn(page)).toBe(0)
  const look = { skin: 1, hair: 'part', hairColour: 3, top: 'blazer', colour: 7, glasses: 'none', beard: false }
  await page.evaluate(`window.call.figure(1, ${JSON.stringify(look)})`)
  await expect.poll(() => drawn(page), { timeout: 15_000 }).toBe(1)
  // And the others are where they were, as they were.
  await expect(page.locator('.gathered-seat .orbit')).toHaveCount(3)
  await page.evaluate('window.call.figure(1, null)')
  await expect(page.locator('.gathered-seat .orbit')).toHaveCount(4)
  await expect.poll(() => drawn(page)).toBe(0)
})

const DEMO = 'work=lost&demo=1&clean=1&scene=1&fx=map,map=many'
test('while the one meeting we are told of stands first, nobody says there are no others', async ({ page }) => {
  await page.goto(`${ON}/?${DEMO},map=alone,map=here,map=soon,map=at-11,empty`)
  await expect(home(page).locator('.hb-lead h2')).toHaveText('Rollout review', { timeout: 20_000 })
  await expect(home(page).locator('.hb-today .hb-date')).toBeVisible()
  await expect(home(page).getByText('No meetings planned')).toHaveCount(0)
})

test('in the evening, when the meeting one can get ready for begins is read', async ({ page }) => {
  await page.goto(`${ON}/personal?${DEMO},map=at-21,self=new`)
  const note = page.locator('.c3-way-note').first()
  await expect(note).toBeVisible({ timeout: 20_000 })
  const [size, light] = await note.evaluate((el) => {
    const [r = 0, g = 0, b = 0] = (/\d+, \d+, \d+/u.exec(getComputedStyle(el).color)?.[0] ?? '').split(', ').map(Number)
    return [parseFloat(getComputedStyle(el).fontSize), 0.2126 * r + 0.7152 * g + 0.0722 * b]
  })
  expect(size).toBeGreaterThanOrEqual(14)
  // On what is dark by then: its ink is of the hour, and not of the page's theme.
  expect(light).toBeGreaterThan(150)
})

// Home and one's own space are dark in the evening: so is all that is opened over them, and it is read.
test('in the evening the menu, the keys, the palette and one’s privacy are read as the page is', async ({ page }) => {
  await page.goto(`${ON}/?demo=1&clean=1&fx=map,map=many,map=at-21,shown=off`)
  await expect(home(page)).toHaveAttribute('data-evening', '')
  await page.locator('.account-btn').click()
  await expect(page.getByRole('menu', { name: 'Account' })).not.toHaveAttribute('data-moves')
  expect(await lowContrast(page, '.account-menu')).toEqual([])
  await page.getByRole('menuitem', { name: 'Keyboard shortcuts' }).click()
  const keys = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(keys).toBeVisible()
  // Where it stands, and no longer on its way: until then what is under its words is the paper that moves with it.
  await expect(keys).not.toHaveAttribute('data-moves')
  expect(await lowContrast(page, '.sheet')).toEqual([])
  await page.keyboard.press('Escape')
  await page.goto(`${ON}/personal?demo=1&clean=1&fx=map,map=many,map=at-21,shown=off`)
  await page.locator('.chip-private').click()
  expect(await lowContrast(page, '.chip-pop')).toEqual([])
})

test('from Home one shuts what is only theirs, and can open it again', async ({ page }) => {
  await page.goto(`${ON}/?demo=1&clean=1&fx=map,map=many,shown=off`)
  await expect(home(page).locator('.hb')).toBeVisible({ timeout: 20_000 })
  await page.keyboard.press('ControlOrMeta+k')
  const palette = page.getByRole('dialog', { name: 'Commands' })
  await palette.getByRole('combobox').fill('lock')
  await page.keyboard.press('Enter')
  await expect(home(page).locator('[data-notice="locked"]')).toBeVisible()
  await expect(home(page).locator('.hb')).toHaveCount(0)
  // And opens it again: what asks that it's them comes over Home.
  await home(page).getByRole('button', { name: 'Open Personal to unlock it' }).click()
  await expect(page.getByRole('dialog', { name: 'Unlock your personal space' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await home(page).getByRole('button', { name: 'Personal', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Unlock your personal space' })).toBeVisible()
})

test('what a new project is called has room to be written', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`${ON}/work?${DEMO}`)
  await page.getByRole('button', { name: 'New project' }).click({ timeout: 20_000 })
  const field = page.locator('.c3-newproj input')
  await expect(field).toBeVisible()
  await expect.poll(async () => (await field.boundingBox())?.width ?? 0).toBeGreaterThan(180)
})

const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
// A guest has no account: their knock signs them in without one, and that is another person to the page as it happens.
test('a guest who asks to come in is told they are waiting', async ({ context }) => {
  const claims = { sub: '00000000-0000-4000-8000-00000000b0b1', role: 'authenticated', is_anonymous: true }
  const exp = Math.floor(Date.now() / 1000) + 3600
  await context.route('**/synthetic-auth/auth/v1/signup**', (route) =>
    route.fulfill({
      json: {
        access_token: `${part({ alg: 'none', typ: 'JWT' })}.${part({ ...claims, exp })}.synthetic`,
        refresh_token: 'synthetic-guest',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: exp,
        user: { id: claims.sub, aud: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {} },
      },
    }),
  )
  const page = await context.newPage()
  await page.goto(`${ON}/join#fixtureInvitationTokenAbcdefghijklmnopqrstu`)
  await page.getByLabel('Your name').fill('Ana', { timeout: 20_000 })
  await page.getByRole('button', { name: 'Ask to come in' }).click()
  await expect(page.getByLabel('Your name')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Stop waiting' })).toBeVisible()
})
