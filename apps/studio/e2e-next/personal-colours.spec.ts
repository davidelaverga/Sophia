// The page takes the colours of the artifact that is open, which it finds there by itself (src/next/self/sees.ts): of any, also one nobody thought of; only of
// the artifact, and not of what it is used by; and never at a blow, however many are opened and however much is changed in them.
import { expect, test, type Page } from '@playwright/test'
import { her, now, open, readsOnPage, send, SIZES } from './self-support.ts'

test.setTimeout(110_000)
const LONG = { timeout: 45_000 }
const done = (page: Page) => expect(her(page)).toContainText(/is here|is listening/u, LONG)
interface Tint {
  opacity: number
  up: readonly number[]
  low: readonly number[]
}
const tint = (page: Page): Promise<Tint> =>
  page.locator('.self-tint').evaluate((el) => {
    const { opacity, backgroundImage } = getComputedStyle(el)
    const [up = [], low = []] = [...backgroundImage.matchAll(/rgb\(([^)]+)\)/gu)].map(([, c = '']) =>
      c.split(',').map(Number),
    )
    return { opacity: Number(opacity), up, low }
  })
const opacity = (page: Page) => expect.poll(async () => (await tint(page)).opacity, { timeout: 9000 })
/** Something nobody thought of comes to be on what is open. */
const adds = (page: Page, html: string) =>
  page.locator('.self-thing[data-open] .self-in').evaluate((el, is) => el.insertAdjacentHTML('afterbegin', is), html)
const takes = (page: Page) => page.locator('[data-test-piece]').evaluateAll((all) => all.forEach((el) => el.remove()))
const TALL = 'data-test-piece style="height:420px;'

test('it is found in whatever is on the artifact, and not in what that is used by', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, 'Which paint is safe for him?')
  await expect(now(page).last()).toContainText('no paint on the teeth', LONG)
  await done(page)
  // White, with words on it: the page is as it was.
  await opacity(page).toBeLessThan(0.02)
  // Buttons and controls of any colour are no part of it.
  await adds(page, `<div class="self-controls" ${TALL}background:#d00;opacity:1"></div><input ${TALL}background:#d00">`)
  await page.waitForTimeout(1500)
  expect((await tint(page)).opacity).toBeLessThan(0.02)
  await takes(page)
  const PIECES = [
    ['a wash', `<div ${TALL}background:linear-gradient(#1f8f5a, #2aa56b)"></div>`, 1],
    ['a drawing', `<svg ${TALL}width:100%" viewBox="0 0 10 10"><rect width="10" height="10" fill="#2f62c8"/></svg>`, 2],
    [
      'a picture',
      `<img ${TALL}width:100%" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='90' height='90'%3E%3Crect width='90' height='90' fill='%23d23b2f'/%3E%3C/svg%3E">`,
      0,
    ],
  ] as const
  for (const [what, html, most] of PIECES) {
    await adds(page, html)
    await expect
      .poll(async () => (await tint(page)).up.indexOf(Math.max(...(await tint(page)).up)), {
        message: what,
        timeout: 9000,
      })
      .toBe(most)
    await opacity(page).toBeGreaterThan(0.12)
    await takes(page)
  }
  await opacity(page).toBeLessThan(0.02)
  // What one brings is one’s own, and no artifact.
  await page.evaluate(async () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 80, height: 60 })
    const pen = canvas.getContext('2d')
    if (!pen) throw new Error('Nothing to draw with')
    pen.fillStyle = '#e8b020'
    pen.fillRect(0, 0, 80, 60)
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok))
    const data = new DataTransfer()
    data.items.add(new File(blob ? [blob] : [], 'Mine.png', { type: 'image/png' }))
    const at = { bubbles: true, cancelable: true, clientX: 900, clientY: 400, dataTransfer: data }
    document.querySelector('.self')?.dispatchEvent(new DragEvent('drop', at))
  })
  await expect(page.locator('.self-brought')).toBeVisible()
  await page.waitForTimeout(1500)
  expect((await tint(page)).opacity).toBeLessThan(0.02)
})

test('many opened one after the other, and changed at once: the page is never quick', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, 'Explain how gears turn')
  await expect(now(page).last()).toContainText('even halfway', LONG)
  await done(page)
  await send(page, 'Build me the wood one')
  await expect(now(page).last()).toContainText('Try it yourself', LONG)
  await done(page)
  await opacity(page).toBeGreaterThan(0.12)
  const quickest = await page.evaluate(async () => {
    const el = document.querySelector<HTMLElement>('.self-tint')
    if (!el) throw new Error('Nothing takes a colour')
    /** What it adds to a white page, of each of the three. */
    const is = () => {
      const { opacity: much, backgroundImage } = getComputedStyle(el)
      return (/rgb\(([^)]+)\)/u.exec(backgroundImage)?.[1] ?? '255,255,255')
        .split(',')
        .map((c) => (255 - Number(c)) * Number(much))
    }
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- it runs in the page
    const tabs = () => [...document.querySelectorAll<HTMLElement>('.self-tab:not([hidden])')]
    const [began, all]: [number, { t: number; c: number[] }[]] = [performance.now(), []]
    let pressed = 0
    await new Promise<void>((ok) => {
      const step = () => {
        const t = performance.now() - began
        all.push({ t, c: is() })
        // Another one every quarter of a second, for two seconds.
        if (t < 2000 && t > pressed * 250) tabs()[(pressed += 1) % tabs().length]?.click()
        if (t < 4500) requestAnimationFrame(step)
        else ok()
      }
      requestAnimationFrame(step)
    })
    // Over a tenth of a second, so that one slow frame isn’t taken for a jump.
    return Math.max(
      ...all.map(({ t, c }) => {
        const then = all.find((one) => one.t >= t + 100)
        return then ? Math.max(...c.map((x, i) => Math.abs(x - (then.c[i] ?? x)))) / ((then.t - t) / 100) : 0
      }),
    )
  })
  // Of 255: a change of light one doesn’t see happen.
  expect(quickest).toBeLessThan(6)
})

/** One side of a card, seen from where it is turned to. */
const side = (turned: number, colour: string): string =>
  `<div style="position:absolute;inset:0;backface-visibility:hidden;transform:rotateY(${String(turned)}deg);background:${colour}"></div>`
test('of a card it is the side one sees, whichever way it is turned', async ({ context }) => {
  const page = await open(context, 'self=table')
  await send(page, 'Which paint is safe for him?')
  await expect(now(page).last()).toContainText('no paint on the teeth', LONG)
  await done(page)
  const card = (turned: number) =>
    `<div ${TALL}position:relative;transform-style:preserve-3d;transform:rotateY(${String(turned)}deg)">${side(180, '#2f62c8')}${side(0, '#fff')}</div>`
  // Its written side is white, with the picture behind it.
  await adds(page, card(0))
  await page.waitForTimeout(1500)
  expect((await tint(page)).opacity).toBeLessThan(0.02)
  await takes(page)
  await adds(page, card(180))
  await opacity(page).toBeGreaterThan(0.12)
  const { up } = await tint(page)
  expect(up.indexOf(Math.max(...up))).toBe(2)
})

for (const hour of [11, 21])
  test(`all that is written on the page can be read over any of them, at ${String(hour)}`, async ({ context }) => {
    const page = await open(context, 'self=table', SIZES[0], hour)
    await send(page, 'Build me the wood one')
    await expect(now(page).last()).toContainText('Try it yourself', LONG)
    await done(page)
    const canBeRead = async (what: string) => {
      // It goes there little by little: it is read as it is by then.
      await page.waitForTimeout(3000)
      const { least, where } = await readsOnPage(page)
      expect(least, `${what}: “${where}”`).toBeGreaterThanOrEqual(4.5)
    }
    await canBeRead('Of wood')
    for (const colour of ['yellow', 'blue', 'black', 'white']) {
      await send(page, `Make both ${colour}`)
      await expect(page.locator('.self-margin:not([inert], [inert] *)')).toContainText(`in ${colour}`, LONG)
      await done(page)
      await canBeRead(colour)
    }
  })
