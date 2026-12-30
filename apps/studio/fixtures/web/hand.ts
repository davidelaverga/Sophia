// Her hand on a page out there (docs/plans/she-goes-out.md): she rolls it, goes along what she reads, presses and writes, and her light is where she is. As soon as
// the person touches the page it is theirs, and she waits until it is given back. A real browser is driven by the same few acts.
import { herTo, hers, note } from '../../src/next/self/acts.ts'
import { now } from '../../src/next/self/store.ts'
import type { Browser } from '../../src/next/browser/browser.ts'
import type { Point } from '../../src/next/self/types.ts'
import { check, pause, until, type Going } from '../self-act.ts'
import type { Site } from './site.ts'

/** Who has the page: hers until it is touched, or until it asks for a person; and whether it is her hand that presses just now. */
export const page = { isYours: false, isHers: false, says: 'is looking' }

const middle = (el: Element): Point | null => {
  const r = el.getBoundingClientRect()
  return r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
}
const cornerOf = (el: Element): Point | null => {
  const r = el.getBoundingClientRect()
  return r.width > 0 ? { x: r.right - Math.min(10, r.width / 5), y: r.bottom + 4 } : null
}
/** What she is doing there: said by her name, with her on the page. */
export function works(says: string, at: Element | null = null): void {
  page.says = says
  const where = at ? () => middle(at) : (now().her?.at ?? null)
  hers('check', says, { at: where })
}
/** The person has a hand on the page: she steps back, and says how she goes on. */
export async function waits(browser: Browser, a: Going): Promise<void> {
  if (!page.isYours) return check(a)
  browser.isYours(true)
  await until(a, (go) =>
    hers('wait', '', {
      name: 'You have the page.',
      short: 'She goes on from where you leave it.',
      acts: [{ label: 'Go on', run: go }],
    }),
  )
  page.isYours = false
  browser.isYours(false)
  note('You gave her the page back')
  works(page.says)
}

const ease = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2)
/** So long the page takes to roll by a window's height. */
const ROLLS = 760
export class Hand {
  private readonly browser: Browser
  private readonly a: Going
  constructor(browser: Browser, a: Going) {
    this.browser = browser
    this.a = a
  }
  private async turn(): Promise<void> {
    await waits(this.browser, this.a)
  }
  /** To that page: by its tab where it is open, or by its address, which she writes. */
  async goes(site: Site, says: string): Promise<void> {
    await this.turn()
    const { browser, a } = this
    if (browser.showing === site.id) return works(says)
    const tab = browser.tabOf(site.id)
    works(says, tab ?? browser.piece('address'))
    await pause(420, a)
    if (tab) browser.shows(site.id)
    else {
      for (let i = 1; i <= site.address.length; i += 1) {
        browser.types(site.address.slice(0, i))
        await pause(22, a)
      }
      await pause(160, a)
      browser.opens(site)
    }
    await pause(260, a)
    works(says, browser.piece('view'))
    await pause(560, a)
  }
  /** The page rolls under her until that is a third of the way down it. */
  async rolls(site: Site, to: string): Promise<void> {
    await this.turn()
    const [view, el] = [site.page, site.at(to)]
    const top = el.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop
    const from = view.scrollTop
    const most = view.scrollHeight - view.clientHeight
    const by = Math.max(0, Math.min(most, top - view.clientHeight * 0.34)) - from
    if (Math.abs(by) < 6) return
    const ms = ROLLS * Math.min(2.1, 0.55 + Math.abs(by) / view.clientHeight)
    const began = performance.now()
    for (let k = 0; k < 1 && !page.isYours;) {
      await pause(16, this.a)
      k = Math.min(1, (performance.now() - began) / ms)
      view.scrollTop = from + by * ease(k)
    }
    await this.turn()
  }
  async over(site: Site, what: string, ms = 420): Promise<void> {
    await this.turn()
    const el = site.at(what)
    herTo(() => middle(el))
    await pause(ms, this.a)
  }
  async pushes(site: Site, what: string): Promise<void> {
    // First by its corner, so that what it says is read; and then on it.
    await this.turn()
    const el = site.at(what)
    herTo(() => cornerOf(el))
    await pause(460, this.a)
    await this.turn()
    const at = middle(el)
    herTo(() => middle(el))
    await pause(150, this.a)
    if (at) this.browser.gives(at.x, at.y)
    el.toggleAttribute('data-down', true)
    await pause(130, this.a).finally(() => el.removeAttribute('data-down'))
    page.isHers = true
    el.click()
    page.isHers = false
    herTo(() => cornerOf(el))
    await pause(360, this.a)
  }
  /** She goes along it as she reads, and it is lit behind her. */
  async reads(site: Site, what: string): Promise<void> {
    await this.rolls(site, what)
    await this.turn()
    const el = site.at(what)
    const ms = 420 + el.textContent.length * 17
    const began = performance.now()
    herTo(() => {
      const [first, last] = [el.getClientRects()[0], [...el.getClientRects()].at(-1)]
      if (!first || !last) return null
      const k = ease(Math.min(1, (performance.now() - began) / ms))
      const line =
        k < 1 && first !== last ? (el.getClientRects()[Math.floor(k * el.getClientRects().length)] ?? last) : last
      const along = first === last ? k : (k * el.getClientRects().length) % 1
      // Under the line, and not on it: it is read by the person too.
      return { x: line.left + line.width * (k === 1 ? 1 : along), y: line.bottom + 7 }
    })
    el.style.setProperty('--reads', `${String(ms)}ms`)
    el.toggleAttribute('data-lit', true)
    await pause(ms + 260, this.a)
  }
  async writes(site: Site, field: string, text: string): Promise<void> {
    await this.over(site, `[name="${field}"]`, 260)
    const el = site.at(`[name="${field}"]`)
    if (!(el instanceof HTMLInputElement)) return
    for (let i = 1; i <= text.length; i += 1) {
      await this.turn()
      el.value = text.slice(0, i)
      await pause(26, this.a)
    }
  }
}
