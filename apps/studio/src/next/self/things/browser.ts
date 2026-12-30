// A browser in the person's own space (docs/plans/she-goes-out.md). It is a place and nothing she made: whoever is there opens pages, rolls and presses, and Sophia
// uses the same one, with her light for a hand. A page stays where it was left. What she learned of one is a line under its name, and is lit on the page where she
// read it; to compare some, the pages themselves stand side by side. It knows nothing of the pages: whoever drives them hands them over.
import type { Space } from '../types.ts'
import { make, Sheet, type About } from './thing.ts'
import './browser.css'

/** A page, as whoever drives them has it. */
export interface PageOut {
  id: string
  title: string
  address: string
  el: HTMLElement
}
export interface BrowserContent extends About {
  /** What was written where the address is: the page there. */
  goes: (address: string) => PageOut
  /** The person has a hand on a page. */
  touched: () => void
  /** A page was turned to, or put away, by the person. */
  turned: () => void
  closes: () => void
}
interface Tab {
  page: PageOut
  pane: HTMLElement
  tab: HTMLElement
  note: HTMLElement
}
/** So long a tab takes to close: as the sheet's own (browser.css). */
const CLOSES = 420
const GROWS = 860
const icon = (path: string): HTMLElement => {
  const el = make('span', { class: 'self-icon', 'aria-hidden': 'true' })
  el.innerHTML = `<svg viewBox="0 0 20 20" width="20" height="20"><path d="${path}"/></svg>`
  return el
}
const ICONS = { back: 'M12 4.5 6.5 10l5.5 5.5', on: 'M8 4.5 13.5 10 8 15.5', close: 'M5.5 5.5l9 9m0-9-9 9' } as const

type Edges = Pick<DOMRect, 'left' | 'top' | 'right' | 'bottom'>
const part = (one: number, other: number, k: number) => one + (other - one) * k
/** Where it is on what it is on. */
const within = ({ left, top, right, bottom }: Edges, of: Edges) => ({
  left: `${(left - of.left).toFixed(1)}px`,
  top: `${(top - of.top).toFixed(1)}px`,
  width: `${(right - left).toFixed(1)}px`,
  height: `${(bottom - top).toFixed(1)}px`,
})

export class Browser extends Sheet<null> {
  readonly isPlace = true
  private readonly content: BrowserContent
  private readonly tabs = make('nav', { class: 'self-tabs-out', 'aria-label': 'Open pages' })
  private readonly view = make('div', { class: 'self-view' })
  private readonly address = make('input', {
    class: 'self-address',
    'aria-label': 'Address',
    spellcheck: 'false',
    autocomplete: 'off',
    placeholder: 'Where to?',
  })
  private readonly before: HTMLButtonElement
  private readonly after: HTMLButtonElement
  private readonly sides: HTMLButtonElement
  private readonly all = new Map<string, Tab>()
  /** The page one is at; and those that stand side by side, where they do. */
  private here: string | null = null
  private beside: readonly string[] = []
  /** Where one was, page after page. */
  private readonly went: string[] = []
  private nth = -1

  constructor(space: Space, content: BrowserContent) {
    super(space, content, 'self-browser', 1040)
    this.content = content
    this.before = this.button('The page before', ICONS.back, () => this.steps(-1))
    this.after = this.button('The page after', ICONS.on, () => this.steps(1))
    this.sides = make('button', { type: 'button', class: 'self-sides', 'aria-pressed': 'false' }, 'Side by side')
    this.sides.addEventListener('click', () => {
      content.turned()
      this.stands(this.beside.length > 0 ? [] : [...this.all.keys()].slice(-3))
    })
    const bar = make('form', { class: 'self-bar' }, this.before, this.after, this.address, this.sides)
    bar.append(this.button('Close the browser', ICONS.close, content.closes))
    bar.addEventListener('submit', (e) => {
      e.preventDefault()
      const to = this.address.value.trim()
      if (to === '') return
      content.turned()
      this.opens(content.goes(to))
      this.address.blur()
    })
    this.address.addEventListener('focus', () => this.address.select())
    // Only a hand of the person's: hers presses too, and isn't one.
    for (const what of ['pointerdown', 'wheel', 'keydown'] as const)
      this.view.addEventListener(what, (e) => e.isTrusted && content.touched(), { passive: true })
    this.el.append(bar, this.tabs, this.view)
    this.lays()
  }
  private button(says: string, path: string, does: () => void): HTMLButtonElement {
    const button = make('button', { type: 'button', 'aria-label': says, title: says }, icon(path))
    button.addEventListener('click', does)
    return button
  }

  /* ── The pages ── */
  /** That page has a tab: one goes there, or it is opened behind the one that is seen. */
  opens(page: PageOut, isBehind = false): void {
    if (!this.all.has(page.id)) this.comes(page)
    const tab = this.all.get(page.id)
    if (tab) tab.page = page
    if (isBehind) this.lays()
    else this.shows(page.id)
  }
  private comes(page: PageOut): void {
    const note = make('span', { class: 'self-tab-note' })
    const name = make('button', { type: 'button', class: 'self-tab-name' }, make('strong', {}, page.title), note)
    const shut = this.button(`Close ${page.title}`, ICONS.close, () => {
      this.content.turned()
      this.shuts(page.id)
    })
    shut.classList.add('self-tab-shut')
    const tab = make('div', { class: 'self-tab-out', 'data-page': page.id }, name, shut)
    name.addEventListener('click', () => {
      this.content.turned()
      this.shows(page.id)
    })
    const pane = make('section', { class: 'self-pane', 'data-page': page.id, 'aria-label': page.title }, page.el)
    this.tabs.append(tab)
    this.view.append(pane)
    this.all.set(page.id, { page, pane, tab, note })
  }
  shows(id: string, isAgain = false): void {
    if (!this.all.has(id)) return
    if (!isAgain && this.went[this.nth] !== id) {
      this.went.length = this.nth + 1
      this.went.push(id)
      this.nth += 1
    }
    this.here = id
    this.beside = []
    this.lays()
  }
  private steps(by: number): void {
    const to = this.went[this.nth + by]
    if (to === undefined || !this.all.has(to)) return
    this.content.turned()
    this.nth += by
    this.shows(to, true)
  }
  /** Those pages side by side, each as it is; none: the one that was seen has all of it again. */
  stands(ids: readonly string[]): void {
    this.beside = ids.filter((id) => this.all.has(id))
    this.lays()
  }
  shuts(id: string): void {
    const tab = this.all.get(id)
    if (!tab) return
    this.all.delete(id)
    for (let i = this.went.length - 1; i >= 0; i -= 1)
      if (this.went[i] === id) {
        this.went.splice(i, 1)
        if (i <= this.nth) this.nth -= 1
      }
    this.beside = this.beside.filter((one) => one !== id)
    if (this.here === id) this.here = this.went[this.nth] ?? [...this.all.keys()].at(-1) ?? null
    tab.tab.toggleAttribute('data-gone', true)
    tab.pane.toggleAttribute('data-gone', true)
    setTimeout(() => {
      tab.tab.remove()
      tab.pane.remove()
    }, CLOSES)
    if (this.all.size === 0) this.content.closes()
    this.lays()
  }
  /** It comes out of what one writes in: a drop of that is drawn up, holds on to it by its foot, lets go, and is all of this. */
  comesFrom(from: Element | null): void {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !from) return
    this.el.style.opacity = '0'
    requestAnimationFrame(() => {
      this.el.style.opacity = ''
      const on = this.el.parentElement
      const [a, b, of] = [from, this.el, on ?? this.el].map((el) => el.getBoundingClientRect())
      if (!on || !a || !b || !of || a.width === 0 || b.width === 0) return
      const drop = make('div', { class: 'self-drop', 'aria-hidden': 'true' })
      const is = (box: Edges, round: number, offset: number) => ({
        ...within(box, of),
        borderRadius: `${String(round)}px`,
        offset,
      })
      const [round, wide] = [a.height / 2, a.width * 0.16]
      const drawn = { left: a.left + wide, top: part(a.top, b.top, 0.34), right: a.right - wide, bottom: a.bottom - 6 }
      const lets = {
        left: part(a.left, b.left, 0.62),
        top: part(a.top, b.top, 0.9),
        right: part(a.right, b.right, 0.62),
        bottom: part(a.bottom, b.bottom, 0.55),
      }
      on.insertBefore(drop, this.el)
      const goes = drop.animate([is(a, round, 0), is(drawn, 64, 0.26), is(lets, 72, 0.58), is(b, 26, 1)], {
        duration: GROWS,
        easing: 'cubic-bezier(.36,.02,.2,1)',
        fill: 'forwards',
      })
      this.el.animate([{ opacity: 0 }, { opacity: 0, offset: 0.7 }, { opacity: 1 }], { duration: GROWS })
      goes.addEventListener('finish', () => drop.remove())
    })
  }
  /** What she learned of it, under its name. */
  notes(id: string, says: string): void {
    this.all.get(id)?.note.replaceChildren(make('span', {}, says))
  }
  /** What is written where the address is, as it is written. */
  types(text: string): void {
    this.address.value = text
  }
  /** Who has the page: the person, or she. */
  isYours(on: boolean): void {
    this.el.toggleAttribute('data-yours', on)
  }
  get showing(): string | null {
    return this.beside.length > 0 ? null : this.here
  }
  has(id: string): boolean {
    return this.all.has(id)
  }
  /** Where something of it is, for her to go to. */
  piece(what: 'address' | 'view'): HTMLElement {
    return what === 'address' ? this.address : this.view
  }
  tabOf(id: string): HTMLElement | null {
    return this.all.get(id)?.tab ?? null
  }

  /** Each page has its place in the window: the one that is seen, those before and after it, and those that stand side by side. */
  private lays(): void {
    const ids = [...this.all.keys()]
    const seen = this.beside.length > 0 ? this.beside : ids.filter((id) => id === this.here)
    const at = ids.indexOf(this.here ?? '')
    for (const [i, id] of ids.entries()) {
      const tab = this.all.get(id)
      const nth = seen.indexOf(id)
      if (tab) this.stand(tab, nth >= 0, nth >= 0 ? nth : i < at ? -1 : seen.length)
    }
    this.view.style.setProperty('--many', String(Math.max(1, seen.length)))
    this.tabs.toggleAttribute('data-any', ids.length > 1)
    this.el.toggleAttribute('data-beside', this.beside.length > 0)
    this.bars(ids.length)
  }
  private stand({ pane, tab }: Tab, isSeen: boolean, nth: number): void {
    pane.toggleAttribute('data-on', isSeen)
    pane.inert = !isSeen
    pane.style.setProperty('--nth', String(nth))
    tab.toggleAttribute('data-on', isSeen)
    tab.toggleAttribute('data-aside', this.beside.length > 0 && !isSeen)
    tab.querySelector('.self-tab-name')?.setAttribute('aria-current', isSeen ? 'page' : 'false')
  }
  private bars(open: number): void {
    const many = this.beside.length
    this.types(many > 0 ? '' : (this.all.get(this.here ?? '')?.page.address ?? ''))
    this.address.placeholder = many > 0 ? `${String(many)} pages side by side` : 'Where to?'
    this.before.disabled = this.nth <= 0
    this.after.disabled = this.nth >= this.went.length - 1
    this.sides.hidden = open < 2
    this.sides.setAttribute('aria-pressed', String(many > 0))
  }

  protected snapshot(): null {
    return null
  }
  protected puts(): void {
    // It has no versions: it is as it was left.
  }
}
