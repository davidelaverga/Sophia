// What the tests of the person's own space have in common (personal-face.spec.ts, personal-evening.spec.ts).
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { ON, signedIn } from './support.ts'

export const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
] as const
type Size = (typeof SIZES)[number]
export const FX = '?work=lost&clean=1&scene=1&fx=map,map=many,map=at-11'

export async function open(context: BrowserContext, more: string, size: Size = SIZES[0]): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(`${ON}/personal${FX},${more}`)
  await expect(page.locator('.self-said[data-now]').first()).toBeVisible({ timeout: 20_000 })
  return page
}
export const her = (page: Page): Locator => page.locator('.self-her:not([inert])')
/** What is said, seen now. */
export const now = (page: Page): Locator => page.locator('.self-said[data-kind="said"][data-now]')
export const press = (page: Page, name: string): Promise<void> =>
  page.getByRole('button', { name, exact: true }).click({ timeout: 40_000 })
export async function send(page: Page, words: string): Promise<void> {
  await page.getByRole('textbox', { name: 'Message Sophia' }).fill(words)
  await page.keyboard.press('Enter')
}

interface Seen {
  name: string
  left: number
  top: number
  right: number
  bottom: number
  /** In a line that rolls by itself, on a phone. */
  rolls: boolean
}
const PARTS = [
  '.self-orb, .self-line, .self-short, .self-why, .self-allow, .self-acts, .self-said, .self-choices button, .self-hints button, .self-margin > *',
  '.self-thing[data-open], .self-tab:not([hidden]), .self-turn, .message-bar, .c3-ai-line, .c3-find-toggle',
].join()
const seen = (page: Page): Promise<Seen[]> =>
  page.evaluate(
    (parts) =>
      [...document.querySelectorAll(parts)]
        .filter(
          (el) => !el.closest('[inert]') && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        )
        .map((el) => {
          const { left, top, right, bottom, width } = el.getBoundingClientRect()
          // Her canvas is larger than she is.
          const by = el.matches('.self-orb') ? width * 0.2 : 0
          const name = el.className || el.tagName
          const at = { left: left + by, top: top + by, right: right - by, bottom: bottom - by }
          return { name, ...at, rolls: el.closest('[data-row]') !== null }
        }),
    PARTS,
  )
/** At her work she is on what she works at. */
const works = (a: Seen, b: Seen) => a.name.includes('self-thing') && b.name === 'self-orb'
const over = (a: Seen, b: Seen) =>
  !works(a, b) &&
  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 3 &&
  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 3

/** What lies on what, or is out of the window: her, what is said and asked, what is open and put away. */
function amiss(all: readonly Seen[], size: { width: number; height: number }): string[] {
  const out = all.filter(
    (one) => !one.rolls && (one.left < -1 || one.right > size.width + 1 || one.bottom > size.height + 1),
  )
  const on = all.flatMap((a, i) =>
    all
      .slice(i + 1)
      .filter((b) => over(a, b))
      .map((b) => `${a.name} on ${b.name}`),
  )
  return [...out.map(({ name }) => `${name} is out`), ...on]
}

/** All of it is where it goes, and nothing of it is on anything else. */
export async function still(page: Page): Promise<void> {
  const size = page.viewportSize()
  if (!size) throw new Error('No window')
  let was = ''
  const look = async () => {
    const all = (await seen(page)).filter(({ left, right }) => right > left)
    const is = all.map(({ name, left, top }) => `${name} ${left.toFixed()} ${top.toFixed()}`).join()
    const moves = is !== was
    was = is
    return moves ? ['it still moves'] : amiss(all, size)
  }
  await expect.poll(look, { timeout: 12_000, intervals: [300] }).toEqual([])
}
