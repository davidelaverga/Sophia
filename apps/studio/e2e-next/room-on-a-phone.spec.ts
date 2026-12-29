// The room on a phone (docs/plans/room-on-a-phone.md): its bar is one line and one height whatever is on it, each thing on it is its mark, and whoever waits at the
// door takes the place of something. And at any width the names are written on the table. Simulated: every account and word is made up.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { ON, PROJECT, signedIn } from './support.ts'

test.setTimeout(90_000)
const FX = 'work=lost&demo=1&clean=1&scene=1&people=5&fx=map,map=many,map=here,figures,knows,map=at-11'
const PHONES = [
  { width: 390, height: 844 },
  { width: 360, height: 740 },
]

async function open(context: BrowserContext, view: string, size: { width: number; height: number }, more = '') {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(`${ON}/p/${PROJECT}/${view}?${FX}${more}`)
  await expect(bar(page)).toBeVisible({ timeout: 25_000 })
  await page.waitForTimeout(1200)
  return page
}
const root = (page: Page) => page.locator('#root')
const bar = (page: Page) => root(page).locator('.ledge-goo > div').first()
const door = (page: Page) => root(page).getByRole('group', { name: 'Waiting to come in' })
const more = (page: Page) => root(page).getByRole('button', { name: 'More of the room' })
const press = (page: Page, name: string | RegExp) => door(page).getByRole('button', { name, exact: true }).click()

/** How high the bar is, from where, and what on it is out of the window or under something else. */
async function stands(page: Page) {
  // As it has come to rest.
  await page.mouse.move(195, 300)
  await page.waitForTimeout(700)
  return page.evaluate(() => {
    const surface = document.querySelector('#root .ledge-goo > div')?.getBoundingClientRect()
    const all =
      '.dock button, .door button, .panel-toggles button, .room-tools button, .map-as button, .map-room button'
    const amiss = [...document.querySelectorAll<HTMLElement>(all)].flatMap((el) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      const isSeen = el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      // What is only heard is a pixel wide.
      if (!isSeen || width < 4 || el.closest('[inert]')) return []
      const hit = document.elementFromPoint(x + width / 2, y + height / 2)
      const isFree = hit !== null && (el.contains(hit) || hit.contains(el))
      return isFree && x >= 0 && x + width <= innerWidth ? [] : [el.getAttribute('aria-label') ?? el.innerText]
    })
    return { at: [Math.round(surface?.top ?? 0), Math.round(surface?.height ?? 0)], amiss }
  })
}

for (const size of PHONES)
  test(`the bar is as high whatever is on it, at ${String(size.width)}`, async ({ context }) => {
    const page = await open(context, 'studio', size, ',door=three')
    const { at, amiss } = await stands(page)
    expect(at[1]).toBeLessThan(56)
    expect(amiss).toEqual([])
    const same = async (what: string) => expect(await stands(page), what).toEqual({ at, amiss: [] })
    await door(page).getByRole('button').click()
    await same('it asks')
    await page.keyboard.press('Escape')
    await more(page).click()
    await same('the rest of the room')
    await root(page).getByRole('button', { name: 'Back to the call’s controls' }).click()
    await root(page).locator('.dock .pill.primary').click()
    await expect(root(page).getByRole('button', { name: 'Leave the room' })).toBeVisible()
    await same('in the call')
    // Nothing on it is read: each is its mark, and has its name for who listens to the page.
    expect((await root(page).locator('.dock').innerText()).trim()).toBe('')
    await more(page).click()
    await same('the rest, in the call')
    await root(page).getByRole('button', { name: 'Back to the call’s controls' }).click()
    await door(page).getByRole('button').click()
    await same('it asks, in the call')
    await expect(root(page).locator('.dock').getByRole('button', { name: 'Microphone', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    await root(page).locator('.view-nav a[href*="/work"]').click()
    await expect(root(page).locator('.map-room .leave')).toBeVisible()
    await same('in the call, from another section')
  })

test('several at the door are asked one at a time, or answered together', async ({ context }) => {
  const page = await open(context, 'work', { width: 390, height: 844 }, ',door=three')
  await expect(door(page)).toContainText('3 waiting')
  await press(page, /waiting/u)
  await press(page, 'One by one')
  await expect(door(page)).toContainText('Ana Ruiz')
  await expect(door(page)).toContainText('1 of 3')
  await press(page, 'Let in')
  await expect(door(page)).toContainText('2 of 3')
  await press(page, 'Decline')
  await expect(door(page)).toContainText('3 of 3')
  await press(page, 'Decline')
  await expect(door(page)).toContainText('They can ask again in a minute')
  await press(page, 'Let in instead')
  await expect(door(page)).toHaveCount(0)
  // The bar is as it was.
  await expect(root(page).getByRole('radiogroup', { name: 'How the room looks' })).toBeVisible()
})

test('a press anywhere else puts the question away, and answers nobody', async ({ context }) => {
  const page = await open(context, 'goals', { width: 390, height: 844 })
  await press(page, /waiting/u)
  await expect(door(page)).toContainText('Ana Ruiz')
  await page.mouse.click(195, 160)
  await expect(door(page)).toContainText('1 waiting')
})

for (const size of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, ...PHONES])
  test(`each name is written on the table, clear of the others and of her, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'studio', size)
    await root(page).locator('.dock .pill.primary').click()
    const names = root(page).locator('.gathered-seat .gathered-name')
    await expect(names).toHaveCount(6)
    await expect(names.first()).toBeVisible({ timeout: 15_000 })
    await page.waitForTimeout(2500)
    const seen = await page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>('#root .gathered-seat .gathered-name, #root .her-name p')]
      const boxes = all.map((el) => el.getBoundingClientRect())
      // oxlint-disable-next-line unicorn/consistent-function-scoping -- it runs in the page
      const meets = (a: DOMRect, b: DOMRect) =>
        a.left < b.right && b.left < a.right && a.top + 3 < b.bottom - 3 && b.top + 3 < a.bottom - 3
      return {
        out: all
          .filter((_, i) => (boxes[i]?.left ?? 0) < 0 || (boxes[i]?.right ?? 0) > innerWidth)
          .map((el) => el.innerText),
        over: all
          .filter((_, i) => boxes.some((b, j) => i !== j && boxes[i] && meets(boxes[i], b)))
          .map((el) => el.innerText),
        put: all.filter((el) => {
          for (let up: HTMLElement | null = el; up && !up.matches('.gathered, .room-stage'); up = up.parentElement)
            if (!/rgba\(0, 0, 0, 0\)|transparent/u.test(getComputedStyle(up).backgroundColor)) return true
          return false
        }).length,
      }
    })
    expect(seen).toEqual({ out: [], over: [], put: 0 })
  })
