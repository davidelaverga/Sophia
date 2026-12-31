// What is said has a place of its own in the page, and is over nothing (docs/plans/nothing-over-the-page.md). Simulated: every account and word is made up.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { lowContrast } from '../e2e/contrast.ts'
import { ON, PROJECT, signedIn } from './support.ts'

const at = (path: string, more = '') =>
  `${ON}${path}?work=lost&demo=1&clean=1&scene=1&fx=map,map=many,map=here,knows,self,self=table${more}`
const IN = `/p/${PROJECT}`
const DESK = { width: 1440, height: 900 }
const NARROW = { width: 1024, height: 700 }
const PHONE = { width: 390, height: 844 }

async function opened(context: BrowserContext, path: string, size = DESK, more = ''): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(at(path, more))
  await expect(app(page).locator('.map-as, .dock, .c3-proj').first()).toBeVisible({ timeout: 20_000 })
  return page
}

/** What is written or pressed in the page that is under something else: by its words. */
const under = (page: Page) =>
  page.evaluate(() => {
    const hidden = '[aria-hidden="true"], [inert], .sr-only, .tip, [data-fixture], .tale'
    const isSeen = (el: HTMLElement) =>
      !el.closest(hidden) &&
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      getComputedStyle(el).clipPath === 'none'
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- it runs in the page
    const says = (el: Element) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim() !== '')
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- it runs in the page
    const isPaper = (el: Element) => {
      const parts = /rgba?\(([^)]+)\)/u.exec(getComputedStyle(el).backgroundColor)?.[1]?.split(',').map(Number)
      return parts !== undefined && (parts[3] ?? 1) > 0.5
    }
    const isCovered = (el: HTMLElement) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      const own = (o: Element) => o === el || o.contains(el) || el.contains(o)
      const over = document.elementsFromPoint(x + width / 2, y + height / 2).find((o) => own(o) || isPaper(o))
      return over !== undefined && !own(over)
    }
    return [...document.querySelectorAll<HTMLElement>('button, a, h1, h2, h3, p, span, b')]
      .filter((el) => says(el) && isSeen(el) && isCovered(el))
      .map((el) => el.textContent.trim().slice(0, 40))
  })
/** What is there: a page that goes is seen for a moment more, out of it. */
const app = (page: Page) => page.locator('#root')
const door = (page: Page) => app(page).getByRole('group', { name: 'Waiting to come in' })

for (const [name, size] of [
  ['a desk', DESK],
  ['a small window', NARROW],
] as const)
  test(`whoever is at the door is on the foot, by the call, and nothing is under them: ${name}`, async ({
    context,
  }) => {
    const page = await opened(context, `${IN}/work`, size)
    for (const place of ['work', 'map', 'updates']) {
      if (place !== 'work') await app(page).locator(`.view-nav [data-thumb="${place}"]`).click()
      await expect(door(page)).toBeVisible()
      const [line, foot] = [await door(page).boundingBox(), await app(page).locator('.map-as').boundingBox()]
      // On the same line as how it is seen.
      expect(
        Math.abs((line?.y ?? 0) + (line?.height ?? 0) / 2 - ((foot?.y ?? 0) + (foot?.height ?? 0) / 2)),
      ).toBeLessThan(6)
      await expect.poll(() => under(page), { message: place }).toEqual([])
    }
  })

test('@phone over the chat, which has all of the window, they are let in too', async ({ context }) => {
  const page = await opened(context, `${IN}/studio`, PHONE)
  await expect(door(page)).toBeVisible()
  await page.getByRole('button', { name: 'More of the room' }).click()
  await page.locator('.panel-toggles [data-panel="chat"]').click()
  await expect(page.locator('.lobby').getByRole('button', { name: 'Let in' })).toBeVisible()
})

test('let in from the foot, they are gone from it', async ({ context }) => {
  const page = await opened(context, `${IN}/work`)
  await expect(door(page)).toContainText('Ana Ruiz wants to join')
  // Its press is filled, and what it says is read on that.
  expect(await lowContrast(page, '.door')).toEqual([])
  await door(page).getByRole('button', { name: 'Let in' }).click()
  await expect(door(page)).toHaveCount(0)
})

test('several are answered together, or each on their own', async ({ context }) => {
  const page = await opened(context, `${IN}/work`, DESK, ',door=three')
  await expect(door(page)).toContainText('3 people want to join')
  await door(page).getByRole('button', { name: 'See who' }).click()
  const rosa = door(page).getByRole('listitem').filter({ hasText: 'Rosa Medina' })
  await expect(rosa).toContainText('asked 3 times')
  await expect(rosa.getByRole('button', { name: 'Block' })).toBeVisible()
  await door(page).getByRole('listitem').filter({ hasText: 'Ana Ruiz' }).getByRole('button', { name: 'Let in' }).click()
  await expect(door(page)).toContainText('2 people want to join')
  await page.keyboard.press('Escape')
  await expect(door(page).getByRole('list')).toHaveCount(0)
  await door(page).getByRole('button', { name: 'Let in all' }).click()
  await expect(door(page)).toHaveCount(0)
})

test('a project one is invited to stands with the others, and is accepted there', async ({ context }) => {
  const page = await opened(context, '/work')
  const invited = app(page).getByRole('article').filter({ hasText: 'Brand refresh' })
  await expect(invited).toContainText('Noor invited you as an editor')
  // On its own ground, clear of every other's name, once all of them are where they stand.
  const over = () =>
    app(page).evaluate((root) => {
      const all = [...root.querySelectorAll('.c3-proj')].map((el) => el.getBoundingClientRect())
      const own = root.querySelector('.c3-proj[data-invited]')?.getBoundingClientRect()
      if (!own) return -1
      const meets = (o: DOMRect) => o.left < own.right && own.left < o.right && o.top < own.bottom && own.top < o.bottom
      return all.filter(meets).length - 1
    })
  await expect.poll(over, { timeout: 12_000 }).toBe(0)
  await invited.getByRole('button', { name: 'Accept' }).click()
  await expect.poll(() => new URL(page.url()).pathname).toMatch(/^\/p\//u)
})

test('what is new is said by the section’s name, and what is no piece is on the ledge with the rest', async ({
  context,
}) => {
  const page = await opened(context, `${IN}/updates`, DESK, ',map=away')
  await expect(app(page).locator('.map-news')).toContainText(/^\d+ new since you last looked/u)
  const note = app(page).locator('.land-note')
  await expect(note).toContainText('Admins open the checklist twice')
  const card = app(page).locator('.map .piece').first()
  await expect(card).toBeVisible()
  // Once both are set down: the piece is still growing as it comes.
  const apart = async () => {
    const [n, c] = [await note.boundingBox(), await card.boundingBox()]
    return n && c ? Math.abs(n.y + n.height - (c.y + c.height)) : Infinity
  }
  await expect.poll(apart).toBeLessThan(14)
  await page.getByRole('button', { name: 'Mark as seen' }).click()
  await expect(app(page).locator('.map-news')).toHaveText('Nothing new since you last looked. These came last')
  await expect(note).toHaveCount(0)
})
