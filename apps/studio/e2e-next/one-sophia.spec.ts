// Sophia is one in all of the app, and one thing has one look (docs/plans/one-sophia.md). Simulated: every account and word is made up.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { ON, PROJECT, signedIn } from './support.ts'

const at = (path: string) =>
  `${ON}${path}?work=lost&demo=1&clean=1&scene=1&fx=map,map=many,map=here,self,self=table,map=at-11`
const PLACES = [
  ['on Home', '/', '.hb-her .her-orb'],
  ['in the person’s own space', '/personal', '.self-orb'],
  ['in the meeting', `/p/${PROJECT}/studio`, '.room-stage > .light .her-orb'],
  ['beside a section’s name', `/p/${PROJECT}/work`, ':is(.ws-lamp, .map-lamp) .her-orb'],
] as const

async function opened(context: BrowserContext, path: string): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.evaluate(() => localStorage.setItem('sophia.theme', 'light'))
  await page.goto(at(path))
  return page
}
/** How much colour there is at her heart, 0…1. */
async function colourAt(page: Page, sel: string): Promise<number> {
  const box = await page.locator(sel).last().boundingBox()
  if (!box) return -1
  const side = Math.max(4, box.width * 0.16)
  const clip = { x: box.x + box.width / 2 - side / 2, y: box.y + box.height / 2 - side / 2, width: side, height: side }
  const picture = Buffer.from(await page.screenshot({ clip })).toString('base64')
  return page.evaluate(async (of) => {
    const image = new Image()
    image.src = `data:image/png;base64,${of}`
    await image.decode()
    const canvas = document.createElement('canvas')
    const pen = canvas.getContext('2d')
    if (!pen) return -1
    canvas.width = canvas.height = 1
    pen.drawImage(image, 0, 0, 1, 1)
    const [r = 0, g = 0, b = 0] = pen.getImageData(0, 0, 1, 1).data
    return (Math.max(r, g, b) - Math.min(r, g, b)) / 255
  }, picture)
}

for (const [where, path, her] of PLACES)
  test(`with no connection she loses her colour ${where}, and has it again`, async ({ context }) => {
    const page = await opened(context, path)
    await expect(page.locator(her).last()).toBeVisible({ timeout: 20_000 })
    await expect.poll(() => colourAt(page, her), { timeout: 12_000 }).toBeGreaterThan(0.2)
    await context.setOffline(true)
    await expect.poll(() => colourAt(page, her), { timeout: 12_000 }).toBeLessThan(0.12)
    await context.setOffline(false)
    await expect.poll(() => colourAt(page, her), { timeout: 12_000 }).toBeGreaterThan(0.2)
  })

/** What a press looks like, all told. */
const look = (page: Page) =>
  page
    .getByRole('button', { name: 'Send it by itself' })
    .first()
    .evaluate((el) => {
      const is = getComputedStyle(el)
      const line = /, 0\)$|^rgba\(0, 0, 0, 0\)$/u.test(is.borderTopColor) || is.borderTopWidth === '0px'
      // One whose words go on two lines is higher, and as round as it is high.
      const height = parseFloat(is.height)
      const round = parseFloat(is.borderTopLeftRadius) >= 22
      return [height >= 46, round, is.fontSize, is.fontWeight, line].join(' ')
    })

test('an answer is the same press on Home, on its task and on the map', async ({ context }) => {
  const looks: string[] = []
  const page = await opened(context, '/')
  await expect(page.getByRole('button', { name: 'Send it by itself' })).toBeVisible()
  looks.push(await look(page))
  await page.goto(at(`/p/${PROJECT}/work`))
  await page.getByRole('button', { name: /^Task: Hand the checklist/ }).click()
  await expect(page.getByRole('button', { name: 'Send it by itself' })).toBeVisible()
  looks.push(await look(page))
  await page.goto(at(`/p/${PROJECT}/map`))
  await page
    .getByRole('button', { name: /Keep teams through/ })
    .first()
    .click()
  await expect(page.getByRole('button', { name: 'Send it by itself' })).toBeVisible()
  looks.push(await look(page))
  expect(new Set(looks), looks.join(' | ')).toHaveProperty('size', 1)
})

test('a pill is filled under the pointer outside the person’s own space too', async ({ context }) => {
  const page = await opened(context, `/p/${PROJECT}/work`)
  await page.getByRole('button', { name: /^Task: Hand the checklist/ }).click()
  const pill = page.getByRole('button', { name: 'Send it by itself' })
  await pill.hover()
  await expect(pill).toHaveAttribute('data-dropping', '')
  await page.mouse.move(4, 4)
  await expect(pill).not.toHaveAttribute('data-dropping')
})

/** Every read of a project is slow, or fails, for as long as the page is told so. */
type How = 'well' | 'slow' | 'down'
async function readsAre(page: Page, how: How): Promise<void> {
  await page.addInitScript((from) => {
    const held: { how: string } = Object.assign(window, { how: from })
    const wrapped = (real: typeof fetch): typeof fetch => {
      return async (to, init) => {
        const { pathname } = new URL(to instanceof Request ? to.url : String(to), location.href)
        const read =
          (init?.method ?? 'GET') === 'GET' && /\/projects\/[^/]+\/(snapshot|membership|plans)$/u.test(pathname)
        const waits = async (): Promise<void> => {
          if (held.how !== 'slow') return
          await new Promise((goes) => setTimeout(goes, 60))
          await waits()
        }
        if (read) await waits()
        if (!read || held.how === 'well') return real(to, init)
        const body = JSON.stringify({ code: 'dependency_unavailable', message: 'Not now', retry: 'safe_read' })
        return new Response(body, { status: 503, headers: { 'content-type': 'application/json' } })
      }
    }
    let real = window.fetch
    Object.defineProperty(window, 'fetch', {
      configurable: true,
      get: () => wrapped(real),
      set: (next: typeof fetch) => {
        real = next
      },
    })
  }, how)
}
const now = (page: Page, how: How) => page.evaluate((is) => void Object.assign(window, { how: is }), how)
/** How many of her there are to be seen, and what each feels. */
const seen = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('canvas[data-feels]')]
      .filter(
        (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.hasAttribute('data-out'),
      )
      .map((el) => `${el.parentElement?.classList[0] ?? ''} ${el.dataset['feels'] ?? ''}`),
  )

for (const [section, there] of [
  ['studio', 'light'],
  ['work', 'map-lamp'],
  ['knowledge', 'map-lamp'],
] as const)
  test(`while a project opens she is at it in the middle, once, and goes from there to her place: ${section}`, async ({
    context,
  }) => {
    test.setTimeout(60_000)
    const page = await signedIn(context, ON)
    await readsAre(page, 'slow')
    await page.goto(at(`/p/${PROJECT}/${section}`))
    await expect(page.locator('.opens')).toContainText('Opening your project', { timeout: 20_000 })
    await expect.poll(() => seen(page)).toEqual(['opens-her thinks'])
    // Nor does another come once the rest of the page has had its time to.
    await page.waitForTimeout(3000)
    expect(await seen(page)).toEqual(['opens-her thinks'])
    await now(page, 'well')
    await expect(page.locator('.opens')).toHaveCount(0)
    await expect.poll(() => seen(page), { timeout: 15_000 }).toEqual([`${there} calm`])
  })

test('one that couldn’t be opened says why and what to do, tries by itself, and she is glad once it is there', async ({
  context,
}) => {
  test.setTimeout(60_000)
  const page = await signedIn(context, ON)
  await readsAre(page, 'down')
  await page.goto(at(`/p/${PROJECT}/work`))
  const says = page.locator('.opens')
  await expect(says).toContainText('Couldn’t open your project', { timeout: 30_000 })
  await expect(says).toContainText('Nothing was changed. We try again every few seconds.')
  await expect(says.getByRole('button', { name: 'Try again' })).toBeVisible()
  await expect.poll(() => seen(page)).toEqual(['opens-her faint'])
  // It is said once, and not at the foot of the page too.
  await expect(page.locator('.goes-said')).toBeHidden()
  // It is tried again meanwhile, and what is said and what can be done stay as they are, with the bar over them.
  const bar = page.locator('#root header.topbar')
  const was = await bar.innerText()
  for (let i = 0; i < 30; i += 1) {
    await page.waitForTimeout(300)
    expect(await says.innerText()).toContain('Couldn’t open your project')
    expect(await bar.innerText()).toBe(was)
  }
  await now(page, 'well')
  // Nobody presses anything.
  await expect(says).toHaveCount(0, { timeout: 15_000 })
  await expect.poll(() => seen(page), { timeout: 15_000 }).toEqual(['map-lamp calm'])
})

/** How large a press is, how round, and what is drawn on it. */
const round = (el: Element) => {
  const [is, drawn] = [getComputedStyle(el), el.querySelector('svg')]
  return [is.width, is.height, is.borderTopLeftRadius, drawn && getComputedStyle(drawn).width].join(' ')
}

test('what she made is closed by the round press every panel has', async ({ context }) => {
  const page = await opened(context, '/personal')
  await page.locator('.self-tab').last().click()
  const closes = page.locator('.self-margin').getByRole('button', { name: 'Close', exact: true })
  const hers = await closes.evaluate(round)
  await closes.click()
  await expect(page.locator('.self[data-open]')).toHaveCount(0)
  await page.goto(at(`/p/${PROJECT}/work`))
  await page.getByRole('button', { name: /^Task: Hand the checklist/ }).click()
  expect(await page.locator('.map-side').getByRole('button', { name: 'Close', exact: true }).evaluate(round)).toBe(hers)
})

/** What is asked for from now on is lost, until the page is told that it is mended. */
const lose = (page: Page) =>
  page.evaluate(() => {
    const real = window.fetch
    const body = JSON.stringify({ code: 'dependency_unavailable', message: 'Not now', retry: 'same_operation' })
    window.fetch = (to, init) =>
      (init?.method ?? 'GET') === 'GET' || Object.hasOwn(window, 'mended')
        ? real(to, init)
        : Promise.resolve(new Response(body, { status: 503, headers: { 'content-type': 'application/json' } }))
  })

test('what a press lost stays with her until it is set right, on Home and in a panel, and is said in the same words', async ({
  context,
}) => {
  test.setTimeout(70_000)
  const page = await opened(context, '/')
  await expect(page.getByRole('button', { name: 'Send it by itself' })).toBeVisible()
  await lose(page)
  await page.getByRole('button', { name: 'Send it by itself' }).click()
  await expect(page.getByText('We couldn’t confirm your answer was saved. Try again: it’s safe.').first()).toBeVisible()
  // Longer than it is felt at first: it hasn't been set right.
  await page.waitForTimeout(3000)
  expect(await seen(page)).toEqual(['light troubled'])
  await page.evaluate(() => void Object.assign(window, { mended: true }))
  await page.getByRole('button', { name: 'Send it by itself' }).click()
  await expect.poll(() => seen(page), { timeout: 15_000 }).toEqual(['light calm'])

  await page.goto(at(`/p/${PROJECT}/studio`))
  await page.getByRole('button', { name: /^Brief/ }).click()
  await page.getByPlaceholder('Write a note').fill('Check the door plan')
  await lose(page)
  await page.getByRole('button', { name: 'Add note' }).click()
  await expect(page.locator('.unsure')).toHaveText('We couldn’t confirm it was saved. Try again: it’s safe.')
  await page.waitForTimeout(3000)
  expect(await seen(page)).toEqual(['light troubled'])
  // Tried again and refused, it is with her all the same.
  await page.evaluate(() => void Object.assign(window, { mended: true }))
  await page.locator('.unsure').getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.unsure')).toHaveText('That didn’t go through. Try again.')
  await page.waitForTimeout(3000)
  expect(await seen(page)).toEqual(['light troubled'])
  // Until it is set right, or one leaves it behind.
  await page
    .getByRole('button', { name: /^Close/ })
    .first()
    .click()
  await expect.poll(() => seen(page), { timeout: 15_000 }).toEqual(['light calm'])
})
