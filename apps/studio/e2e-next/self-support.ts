// What the tests of the person's own space have in common (personal-face.spec.ts, personal-evening.spec.ts).
import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { ON, signedIn } from './support.ts'

/** A place where it is ten in the morning now: the simulated day begins from now, and near midnight the half of it would be tomorrow's. */
const isMorning = (): string => {
  const by = ((10 - new Date().getUTCHours() + 36) % 24) - 12
  // These are named the other way round.
  return `Etc/GMT${by > 0 ? '-' : '+'}${String(Math.abs(by))}`
}
export const MORNING = { timezoneId: isMorning() }
export const SIZES = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
] as const
type Size = (typeof SIZES)[number]
export const FX = '?work=lost&clean=1&scene=1&fx=map,map=many,map=at-11'

/** `hour`: that of the page, for the evening is another set of colours. */
export async function open(context: BrowserContext, more: string, size: Size = SIZES[0], hour = 11): Promise<Page> {
  const page = await signedIn(context, ON)
  await page.setViewportSize(size)
  await page.goto(`${ON}/personal${FX.replace('at-11', `at-${String(hour)}`)},${more}`)
  await expect(page.locator('.self-said[data-now]').last()).toBeVisible({ timeout: 20_000 })
  return page
}
export const her = (page: Page): Locator => page.locator('.self-her:not([inert], [inert] *)')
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
  '.self-thing[data-open], .self-tab:not([hidden]), .self-turn, .message-bar, .c3-ai-line, .c3-find-toggle, .c3-over, .self-rest:not([hidden])',
].join()
const seen = (page: Page): Promise<Seen[]> =>
  page.evaluate(
    (parts) =>
      [...document.querySelectorAll(parts)]
        .filter(
          (el) => !el.closest('[inert]') && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
        )
        .map((el) => {
          const { left, top, right, width, bottom: foot } = el.getBoundingClientRect()
          // In what rolls, only what is in it is seen.
          const bottom = Math.min(foot, el.closest('[data-rolls]')?.getBoundingClientRect().bottom ?? foot)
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
    const all = (await seen(page)).filter(({ left, right, top, bottom }) => right > left && bottom > top)
    const is = all.map(({ name, left, top }) => `${name} ${left.toFixed()} ${top.toFixed()}`).join()
    const moves = is !== was
    was = is
    return moves ? ['it still moves'] : amiss(all, size)
  }
  await expect.poll(look, { timeout: 12_000, intervals: [300] }).toEqual([])
}

export interface Read {
  /** The least contrast there is between what is written and what it is on, and what that is. */
  least: number
  where: string
  /** The smallest letters, in pixels. */
  small: number
}
/* oxlint-disable unicorn/consistent-function-scoping -- it runs in the page, where there is nothing of here */
/** How well all that is written on what is open is read, by its own colours and those of what is under each of its words. */
export const reads = (page: Page): Promise<Read> =>
  page.evaluate(() => {
    const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
    const thing = document.querySelector<HTMLElement>('.self-thing[data-open]')
    if (!pen || !thing) throw new Error('Nothing is open')
    type Rgba = [number, number, number, number]
    const colorOf = (css: string): Rgba => {
      pen.clearRect(0, 0, 1, 1)
      pen.fillStyle = css
      pen.fillRect(0, 0, 1, 1)
      const [r = 0, g = 0, b = 0, a = 0] = pen.getImageData(0, 0, 1, 1).data
      return [r, g, b, a / 255]
    }
    const laid = ([r, g, b, a]: Rgba, [x, y, z]: Rgba): Rgba => [
      r * a + x * (1 - a),
      g * a + y * (1 - a),
      b * a + z * (1 - a),
      1,
    ]
    const line = (x: number) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)
    const light = ([r, g, b]: Rgba) => 0.2126 * line(r) + 0.7152 * line(g) + 0.0722 * line(b)
    const ratio = (a: Rgba, b: Rgba) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05)
    const has = (name: string) => colorOf(getComputedStyle(thing).getPropertyValue(name).trim() || '#fff')
    const paper = [has('--self-top'), has('--self-low')]
    /** All that it may be on: its own ground, or the paper's, at its top and at its foot. */
    const grounds = (el: Element): Rgba[] => {
      for (let e: Element | null = el; e && e !== thing; e = e.parentElement) {
        const ground = colorOf(getComputedStyle(e).backgroundColor)
        if (ground[3] > 0.01) return paper.map((one) => laid(ground, one))
        if (e.matches('.self-blocks')) return paper.map((one) => laid(has('--self-day'), one))
      }
      return paper
    }
    const all = [...thing.querySelectorAll<HTMLElement>('*')]
      .filter((el) => [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.nodeValue?.trim() !== ''))
      .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((el) => {
        const { color, fontSize } = getComputedStyle(el)
        const least = Math.min(...grounds(el).map((ground) => ratio(laid(colorOf(color), ground), ground)))
        return { least, small: parseFloat(fontSize), where: el.innerText.trim().slice(0, 30) }
      })
    if (all.length === 0) throw new Error('Nothing is written on it')
    const worst = all.reduce((a, b) => (b.least < a.least ? b : a))
    return { least: worst.least, where: worst.where, small: Math.min(...all.map(({ small }) => small)) }
  })
/** What is written on the page itself, over whatever colour the page has by then: as it is seen, from a picture of it. */
export async function readsOnPage(page: Page): Promise<Omit<Read, 'small'>> {
  const picture = `data:image/png;base64,${(await page.screenshot({ animations: 'allow' })).toString('base64')}`
  return page.evaluate(async (src) => {
    const image = new Image()
    image.src = src
    await image.decode()
    const pen = Object.assign(document.createElement('canvas'), {
      width: image.width,
      height: image.height,
    }).getContext('2d', { willReadFrequently: true })
    if (!pen) throw new Error('Nothing to look at it with')
    pen.drawImage(image, 0, 0)
    const k = image.width / window.innerWidth
    const line = (x: number) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)
    const light = ([r = 0, g = 0, b = 0]: readonly number[]) => 0.2126 * line(r) + 0.7152 * line(g) + 0.0722 * line(b)
    const at = (x: number, y: number) => [...pen.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data]
    const words =
      '.self-said, .self-line, .self-short, .self-margin p, .self-margin button, .self-rest, .self-controls span'
    const all = [...document.querySelectorAll<HTMLElement>(words)]
      .filter((el) => !el.closest('[inert], [data-mini]') && el.innerText.trim() !== '')
      .filter((el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
      .map((el) => {
        const { left, top, height } = el.getBoundingClientRect()
        // Beside its first letter, where there is only the page.
        const ground = light(at(Math.max(0, left - 3), top + height / 2))
        const ink = light((getComputedStyle(el).color.match(/[\d.]+/gu) ?? []).slice(0, 3).map(Number))
        const least = (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05)
        return { least, where: el.innerText.trim().slice(0, 30) }
      })
    if (all.length === 0) throw new Error('Nothing is written on the page')
    return all.reduce((a, b) => (b.least < a.least ? b : a))
  }, picture)
}
/* oxlint-enable unicorn/consistent-function-scoping */
