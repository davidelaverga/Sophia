// What Home has is asked of Sophia, aloud or in writing (docs/plans/talk-on-home.md): the piece that has it comes first, she goes to it and says it from there,
// line by line; and what she is asked to do she does by the person's own button, once they said yes. Simulated.
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { home, ON, signedIn } from './support.ts'
import { MORNING, SIZES } from './self-support.ts'

test.use(MORNING)

test.setTimeout(90_000)
async function open(context: BrowserContext, more = 'self=day', size = { width: 1280, height: 800 }, hour = 11) {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(`${ON}/?work=lost&demo=1&people=6&clean=1&scene=1&fx=map,map=many,map=at-${String(hour)},${more}`)
  await expect(home(page).locator('.hb-lead h2')).toBeVisible({ timeout: 20_000 })
  return page
}
const says = (page: Page) => page.getByRole('region', { name: 'Talking with Sophia' }).getByRole('status')
const calls = (page: Page) => page.getByRole('button', { name: /^(?:Talk or w|W)rite to Sophia$/ }).click()
async function talks(page: Page) {
  await calls(page)
  await page.getByRole('button', { name: 'Talk', exact: true }).click()
}
async function asks(page: Page, words: string) {
  await page.keyboard.type(words)
  await page.keyboard.press('Enter')
}
const spoken = (page: Page) => home(page).locator('[data-spoken]')
const front = (page: Page, piece: string) => home(page).locator(`[data-front="${piece}"]`)
/** How far she is from what she is said to be by: from the nearest of its edge. */
const herTo = (page: Page, name: string) =>
  page.evaluate((is) => {
    const [her, one] = ['.ht-her', is].map((at) => document.querySelector(at)?.getBoundingClientRect())
    if (!her || !one) return Infinity
    const [x, y] = [Math.max(one.left - her.x, 0, her.x - one.right), Math.max(one.top - her.y, 0, her.y - one.bottom)]
    return Math.hypot(x, y)
  }, name)
const PLACE = '.ht-place'
/** From here until the talk is gone: how near she comes to her place, and how much is seen of where one writes. */
const seenUntilGone = (page: Page) =>
  page.evaluate(
    (is) =>
      new Promise<{ near: number; field: number }>((done) => {
        let [near, field] = [Infinity, 0]
        const look = () => {
          const [her, one] = ['.ht-her', is].map((at) => document.querySelector(at)?.getBoundingClientRect())
          const box = document.querySelector('.ht-field')
          if (!her || !one || !box) return done({ near, field })
          near = Math.min(near, Math.hypot(her.x - one.x - one.width / 2, her.y - one.y - one.height / 2))
          field = Math.max(field, Number(getComputedStyle(box).opacity))
          requestAnimationFrame(look)
        }
        look()
      }),
    PLACE,
  )
/** Whether all of it is seen: in the window, under its bar, and over what is said. */
const inSight = (page: Page, name: string) =>
  page.evaluate((is) => {
    const [one, foot] = [is, '.ht'].map((at) => document.querySelector(at)?.getBoundingClientRect())
    return one !== undefined && foot !== undefined && one.top >= 0 && one.bottom <= foot.top
  }, name)

/** The least contrast between what is written on the line she is at and what it is on, with whatever is under that. */
const litReads = (page: Page) =>
  page.evaluate(async () => {
    const line = document.querySelector('.hb [data-spoken]')
    // As it is once it is lit, and not on its way.
    await Promise.all((line?.getAnimations() ?? []).map(({ finished }) => finished))
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    if (!line || !pen) return 0
    /** One over another, as they are painted. */
    const painted = (...over: string[]) => {
      for (const css of over) {
        pen.fillStyle = css
        pen.fillRect(0, 0, 1, 1)
      }
      const [r = 0, g = 0, b = 0] = pen.getImageData(0, 0, 1, 1).data
      const [x = 0, y = 0, z = 0] = [r, g, b].map((v) => (v <= 10 ? v / 3295 : ((v / 255 + 0.055) / 1.055) ** 2.4))
      return 0.2126 * x + 0.7152 * y + 0.0722 * z
    }
    const written = [line, ...line.querySelectorAll('*')].filter((el) =>
      [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue?.trim() !== ''),
    )
    const each = written.map((el) => {
      const grounds: string[] = []
      for (let e: Element | null = el; e; e = e.parentElement) grounds.unshift(getComputedStyle(e).backgroundColor)
      const [on, ink] = [painted('white', ...grounds), painted('white', ...grounds, getComputedStyle(el).color)]
      return (Math.max(on, ink) + 0.05) / (Math.min(on, ink) + 0.05)
    })
    return Math.min(...each)
  })

for (const size of SIZES)
  test(`the day comes first as it is asked for, and is read from there, at ${String(size.width)}`, async ({
    context,
  }) => {
    const page = await open(context, 'self=day', size)
    const first = (await home(page).locator('.hb-lead h2').textContent()) ?? ''
    const was = await page.evaluate(() => scrollY)
    await talks(page)
    await expect(front(page, 'today').locator('.hb-today')).toBeVisible({ timeout: 20_000 })
    // What led is the first of the lines under it, and can still be pressed.
    await expect(home(page).locator('.hb-line').first()).toContainText(first.slice(0, 24))
    // Each as she names it, lit where it is, with her by it, and seen.
    for (const [item, words] of [
      ['meets:0', 'Weekly sync'],
      ['meets:1', 'Rollout review'],
      ['task:0', 'five customers'],
      ['task:1', 'invoices'],
      ['task:2', 'Write to each'],
    ] as const) {
      await expect(home(page).locator(`[data-item="${item}"][data-spoken]`)).toContainText(words, { timeout: 20_000 })
      await expect(spoken(page)).toHaveCount(1)
      if (item === 'meets:0') await expect.poll(() => herTo(page, '[data-spoken]')).toBeLessThan(60)
      if (item === 'task:2') await expect.poll(() => inSight(page, '[data-spoken]')).toBe(true)
    }
    // And then she is with whoever asked, and the day is still first.
    await expect(says(page)).toContainText('is listening', { timeout: 20_000 })
    await expect(spoken(page)).toHaveCount(0)
    await expect(front(page, 'today')).toBeVisible()
    await expect.poll(() => herTo(page, PLACE)).toBeLessThan(4)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('button', { name: 'Hang up' }).click()
    // The board is as it was, and one is where one was.
    await expect(home(page).locator('.hb-lead h2')).toHaveText(first, { timeout: 9000 })
    await expect(home(page).locator('[data-front]')).toHaveCount(0)
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(was)
  })

for (const hour of [11, 21])
  test(`the line she is at is read as well as any other, at ${String(hour)}`, async ({ context }) => {
    const page = await open(context, 'self=tonight', SIZES[0], hour)
    await asks(page, 'What’s my schedule today?')
    for (const item of ['meets:0', 'meets:1']) {
      await expect(home(page).locator(`[data-item="${item}"][data-spoken]`)).toBeVisible({ timeout: 15_000 })
      expect(await litReads(page)).toBeGreaterThanOrEqual(4.5)
    }
    await expect(says(page)).toContainText('is here', { timeout: 20_000 })
    await asks(page, 'Read me my notes')
    await expect(home(page).locator('[data-item="note:0"][data-spoken]')).toBeVisible({ timeout: 15_000 })
    expect(await litReads(page)).toBeGreaterThanOrEqual(4.5)
  })

test('hung up as she reads, she is back at once, nothing is left lit, and no field comes for it', async ({
  context,
}) => {
  const page = await open(context)
  await talks(page)
  await expect(spoken(page)).toHaveCount(1, { timeout: 20_000 })
  await page.getByRole('button', { name: 'Hang up' }).click()
  await expect(spoken(page)).toHaveCount(0)
  // She is there for a moment, and the talk goes with her: it is looked at all along, and not now and then.
  const { near, field } = await seenUntilGone(page)
  expect(near).toBeLessThan(4)
  expect(field).toBe(0)
  await expect(home(page).locator('.hb-lead h2')).toBeVisible({ timeout: 9000 })
})

test('she is cut in on as she reads: it stops there, and the day stays first', async ({ context }) => {
  const page = await open(context)
  await talks(page)
  await expect(home(page).locator('[data-item="meets:1"][data-spoken]')).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Cut in' }).click()
  await expect(says(page)).toContainText('is listening')
  await expect(front(page, 'today')).toBeVisible()
  await expect(spoken(page)).toHaveCount(0)
})

test('written, it is the same: the day, then the notes, and of anything else nothing of the board', async ({
  context,
}) => {
  const page = await open(context, 'self=tonight')
  await asks(page, 'What’s my schedule today?')
  await expect(front(page, 'today')).toBeVisible({ timeout: 15_000 })
  await expect(says(page)).toContainText('is here', { timeout: 20_000 })
  // It is there to be read, and isn't said twice.
  await expect(page.locator('.ht-said')).toHaveCount(0)
  await asks(page, 'Read me my notes')
  await expect(front(page, 'notes').locator('[data-spoken]')).toContainText('Moving to the new flat', {
    timeout: 15_000,
  })
  await expect(says(page)).toContainText('is here', { timeout: 20_000 })
  await asks(page, 'I want to write to my sister')
  await expect(home(page).locator('[data-front]')).toHaveCount(0)
  await expect(home(page).locator('.hb-lead h2')).toBeVisible()
})

test('what can’t be taken back she asks for first; and said yes, it is pressed there, and said once it is so', async ({
  context,
}) => {
  const page = await open(context, 'self=tonight')
  await asks(page, 'About the checklist: send it by itself')
  await expect(home(page).locator('.hb-lead button[data-spoken]')).toHaveText('Send it by itself', { timeout: 15_000 })
  await expect(page.getByText('it can’t be changed after', { exact: false })).toBeVisible()
  await expect(home(page).locator('.hb-receipt')).toHaveCount(0)
  // Not now: nothing was sent, and it is still there to be answered.
  await page.getByRole('button', { name: 'Not now' }).click()
  await expect(home(page).getByRole('button', { name: 'Send it by itself', exact: true })).toBeVisible()
  await expect(home(page).locator('.hb-receipt')).toHaveCount(0)
  await asks(page, 'About the checklist: send it by itself')
  await page.getByRole('button', { name: 'Yes, send it' }).click({ timeout: 20_000 })
  await expect(home(page).locator('.hb-receipt')).toContainText('Send it by itself', { timeout: 20_000 })
  await expect(page.getByText('It’s sent', { exact: false })).toBeVisible({ timeout: 10_000 })
})

for (const [how, words] of [
  ['denied', 'couldn’t send it'],
  ['lost', 'couldn’t confirm it was sent'],
] as const)
  test(`it isn’t sent, or isn’t known to be (${how}): she says so, and never that it is`, async ({ context }) => {
    const page = await open(context, `self=tonight,decide=${how}`)
    await asks(page, 'About the checklist: send it by itself')
    await page.getByRole('button', { name: 'Yes, send it' }).click({ timeout: 20_000 })
    await expect(says(page)).toContainText(words, { timeout: 20_000 })
    await expect(home(page).locator('.hb-lead .vd-said')).not.toBeEmpty()
    await expect(home(page).locator('.hb-receipt')).toHaveCount(0)
    await expect(page.getByText('It’s sent', { exact: false })).toHaveCount(0)
  })

test('in a talk one writes only as one asks to: until then there is no field', async ({ context }) => {
  const page = await open(context)
  await talks(page)
  const field = page.locator('.ht-field')
  await expect(field).toHaveCSS('opacity', '0')
  await page.getByRole('button', { name: 'Or write' }).click()
  await expect(field).toHaveCSS('opacity', '1')
  await expect(page.getByRole('textbox', { name: 'Message Sophia' })).toBeFocused()
  await page.locator('.ht').focus()
  await expect(field).toHaveCSS('opacity', '0')
})
