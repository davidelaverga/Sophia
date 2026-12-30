// The browser of the app (docs/plans/she-goes-out.md). It is kept in the bar of every page, in its middle; pressed, it is drawn out into where the address is, and the page
// falls from it over all there is under the bar. One goes about it alone, or with Sophia: then the page makes room for her at its left, and she uses the same
// one, with her light for a hand. Pages stay where they were left; they are seen one at a time, some side by side, or all at once. It knows nothing of
// pages: whoever drives them hands them over (driver.ts). Outside React, for it moves at every frame and outlives the page one is at.
import { now } from '../self/store.ts'
import { All } from './all.ts'
import { Bar } from './bar.ts'
import { Beside } from './beside.ts'
import { driverNow, UNKNOWN, type Driver, type FileOut, type Known, type Order, type PageOut } from './driver.ts'
import { glyph, isStill, make } from './el.ts'
import { HerLight, type Stands } from './her.ts'
import { hearsIt, type Heard, type Stays } from './hears.ts'
import { listens } from './keys.ts'
import { comesDown, drop, falls, folds, grows, rises } from './moves.ts'
import { bandsOf, placeOf, tilesOf, type Bands, type Tile } from './places.ts'
import { keptUp, sizeOf, toSleep, type Stayed } from './rest.ts'
import { Start } from './start.ts'
import { zoomed } from './under.ts'

export interface Tab {
  page: PageOut
  pane: HTMLElement
  tile: HTMLButtonElement
  is: Known
  /** When it was last seen. */
  seen: number
}
type View = 'one' | 'side' | 'all'
/** So long a page takes to go: as the sheet's own (theme/browser.css). */
const GOES = 460
/** How often it is seen whether the bar it is kept in is another. */
const LOOKS = 400
/** Over all of them there is a line that says what there is. */
const SUM = 62
/** Narrower than this a page needs all the width there is. */
const NARROW = 760
/** From this on three of them have room. */
const WIDE = 1500

const px = (n: number) => `${n.toFixed(1)}px`

export class Browser {
  readonly el = make('div', { class: 'br', 'data-is': 'closed', 'data-view': 'one' })
  readonly start: Start
  readonly driver: Driver
  private readonly bar: Bar
  private readonly sheet = make('div', { class: 'br-sheet' })
  private readonly beside: Beside
  private readonly light = new HerLight(() => this.herAt())
  private readonly all = new Map<string, Tab>()
  private isOpen = false
  private isWith = false
  private view: View = 'one'
  private here: string | null = null
  private sides: readonly string[] = []
  private readonly went: string[] = []
  /** What was closed at once, for it to be brought back. */
  private closed: readonly Tab[] = []
  private readonly every = new All({
    sleeps: () => this.sleeps([...this.all.keys()]),
    shuts: () =>
      this.shutsAll(
        this.stayed()
          .filter(({ is }) => is.asleep)
          .map(({ id }) => id),
      ),
    back: () => this.back(),
  })
  private nth = -1
  /** There are so many at once that each has only its name. */
  private isMany = false
  /** How far down the page one was at. */
  private wasAt = 0
  private looks: ReturnType<typeof setInterval> | undefined
  private away: ReturnType<typeof setTimeout> | undefined
  private stops: (() => void) | null = null

  constructor(driver: Driver) {
    this.driver = driver
    const goes = { driver, goes: this.goes.bind(this), asks: (text: string) => this.asks(text) }
    this.start = new Start(goes, () => this.room())
    this.beside = new Beside(driver, (id) => this.turns(() => this.shows(id)))
    this.bar = new Bar({
      ...goes,
      opens: () => this.open(),
      closes: () => this.close(),
      steps: (by) => this.steps(by),
      shows: (id) => this.turns(() => this.shows(id)),
      shuts: (id) => this.turns(() => this.shuts(id)),
      begins: () => this.turns(() => this.begins()),
      sees: () => this.turns(() => this.sees(this.view === 'all' ? 'one' : 'all')),
      sides: () => this.turns(() => this.stands(this.view === 'side' ? [] : this.lastSeen())),
      with: () => (this.isWith ? this.alone() : this.withHer()),
      orders: (id, order) => this.orders(id, order),
    })
    this.sheet.hidden = true
    this.sheet.append(this.every.el)
    this.el.append(make('div', { class: 'br-ground' }), this.sheet, this.beside.el, this.bar.el, this.light.el)
    // Only a hand of the person's: hers presses too, and isn't one.
    for (const what of ['pointerdown', 'wheel', 'keydown'] as const)
      this.sheet.addEventListener(what, (e) => e.isTrusted && this.isTouched(), { passive: true })
  }
  /** The ones one was at last: as many as can be read side by side. */
  private lastSeen(): readonly string[] {
    const last = this.stayed().toSorted((a, b) => b.seen - a.seen)
    return last.slice(0, window.innerWidth < WIDE ? 2 : 3).map(({ id }) => id)
  }
  private isTouched(): void {
    this.bar.isLeft()
    if (this.view !== 'all') this.driver.touched()
  }
  /** It is there, kept in the bar. */
  mounts(): () => void {
    document.body.append(this.el)
    const look = () => this.looksAbout()
    this.looks = setInterval(look, LOOKS)
    window.addEventListener('resize', look)
    look()
    this.light.begins()
    return () => {
      this.stops?.()
      clearInterval(this.looks)
      window.removeEventListener('resize', look)
      this.light.ends()
      this.beside.ends()
      this.el.remove()
      delete document.documentElement.dataset['browses']
    }
  }
  private looksAbout(): void {
    placeOf(this.el)
    const at = this.seenNow()
    for (const id of at) this.isLooked(id)
    this.sleeps(toSleep(this.stayed(), at, performance.now()))
    this.bar.tells(this.tabs(), this.here, this.view, this.isOpen)
    if (this.isOpen) this.lays()
  }
  /** Those one sees now, and the one she is at. */
  private seenNow(): ReadonlySet<string> {
    if (this.view === 'side') return new Set(this.sides)
    return new Set(this.here !== null && (this.isOpen || this.isBusy()) ? [this.here] : [])
  }
  /** It is seen: it wakes, if it was asleep. */
  private isLooked(id: string): void {
    const tab = this.all.get(id)
    if (!tab) return
    tab.seen = performance.now()
    if (!tab.is.asleep) return
    tab.is = { ...tab.is, asleep: false }
    this.driver.orders(id, { is: 'sleep', on: false })
  }
  private tabs(): readonly Tab[] {
    return [...this.all.values()]
  }
  /** The person turned to another: what she was at waits. */
  private turns(does: () => void): void {
    this.driver.touched()
    does()
  }

  /* ── Open, and kept ── */
  open(): void {
    if (this.isOpen) return
    this.isOpen = true
    clearTimeout(this.away)
    this.sheet.hidden = false
    // The bar of the page is the browser's too: it is in sight, however far down one was.
    this.wasAt = window.scrollY
    window.scrollTo({ top: 0, behavior: 'instant' })
    placeOf(this.el)
    this.el.dataset['is'] = 'open'
    document.documentElement.dataset['browses'] = ''
    if (this.all.size === 0) this.begins()
    this.beside.begins()
    this.stops ??= listens({
      finds: () => this.bar.finds(),
      writes: () => this.piece('address').focus({ preventScroll: true }),
      steps: (by) => this.steps(by),
      zooms: (by) => this.zooms(by),
      rests: () => this.bar.rests(),
    })
    this.lays()
    // A page falls from the bar; with none yet, it is the words in it that come down.
    if (this.here === 'start') comesDown(this.bar.address('start'), this.start.field)
    else falls(this.sheet, this.bar.el)
  }
  close(): void {
    if (!this.isOpen) return
    this.isOpen = false
    this.stops?.()
    this.stops = null
    this.bar.isLeft()
    folds(this.sheet, this.bar.el)
    this.el.dataset['is'] = 'closed'
    delete document.documentElement.dataset['browses']
    window.scrollTo({ top: this.wasAt, behavior: 'instant' })
    this.beside.ends()
    this.lays()
    // What is put away isn't anywhere on the page: nobody goes to a place of it.
    this.away = setTimeout(() => (this.sheet.hidden = true), GOES)
  }
  get isSeen(): boolean {
    return this.isOpen
  }
  /** With her: the page makes room, and she is beside it. */
  withHer(): void {
    this.isWith = true
    this.el.toggleAttribute('data-with', true)
    this.bar.isWith(true)
    this.lays()
  }
  alone(): void {
    this.isWith = false
    this.el.toggleAttribute('data-with', false)
    this.bar.isWith(false)
    this.lays()
  }
  /** She is asked for something from here. */
  private asks(text: string): void {
    this.bar.rests()
    this.withHer()
    this.driver.asks(text)
  }

  /* ── The pages ── */
  /** One with nothing on it yet. */
  begins(): void {
    this.start.begins()
    this.opens(this.start)
    this.start.field.focus({ preventScroll: true })
  }
  goes(text: string, picture?: HTMLElement): void {
    this.bar.rests()
    this.turns(() => {
      const written = this.here === 'start' ? this.start.field.value.trim() : ''
      const at = picture?.getBoundingClientRect()
      const to = this.bar.address('start').getBoundingClientRect()
      const page = this.driver.goes(text)
      this.opens(page)
      const pane = this.all.get(page.id)?.pane
      if (at && pane) grows(pane, at, this.sheet.getBoundingClientRect())
      if (written !== '') rises(this.start.field, this.bar.address(page.id), { at: to, says: written })
    })
  }
  /** That page has a place among the others: one goes there, or it is opened behind the one that is seen. */
  opens(page: PageOut, isBehind = false): void {
    if (!this.isOpen && !isBehind) this.open()
    if (!this.all.has(page.id)) this.comes(page)
    // What was only to begin from is over once one is somewhere.
    if (page.id !== 'start' && this.all.has('start')) this.shuts('start')
    if (isBehind) this.lays()
    else this.shows(page.id)
  }
  private comes(page: PageOut): void {
    const tile = make('button', { type: 'button', class: 'br-tile', 'aria-label': page.title })
    tile.addEventListener('click', () => this.turns(() => this.shows(page.id)))
    const pane = make('section', { class: 'br-pane', 'data-page': page.id, 'aria-label': page.title }, page.el)
    this.sheet.append(pane, tile)
    this.all.set(page.id, {
      page,
      pane,
      tile,
      is: { ...UNKNOWN, ...this.driver.knows(page.id) },
      seen: performance.now(),
    })
  }
  shows(id: string, isAgain = false): void {
    if (!this.all.has(id)) return
    if (!isAgain && this.went[this.nth] !== id) {
      this.went.length = this.nth + 1
      this.went.push(id)
      this.nth += 1
    }
    this.here = id
    this.view = 'one'
    this.isLooked(id)
    this.lays()
  }
  private steps(by: number): void {
    const to = this.went[this.nth + by]
    if (to === undefined || !this.all.has(to)) return
    this.turns(() => {
      this.nth += by
      this.shows(to, true)
    })
  }
  shuts(id: string): void {
    const tab = this.all.get(id)
    if (!tab) return
    this.all.delete(id)
    this.forgets(id)
    this.sides = this.sides.filter((one) => one !== id)
    if (this.here === id) this.here = this.went[this.nth] ?? [...this.all.keys()].at(-1) ?? null
    tab.tile.remove()
    tab.pane.inert = true
    tab.pane.toggleAttribute('data-gone', true)
    setTimeout(() => tab.pane.remove(), isStill() ? 0 : GOES)
    if (this.all.size === 0) this.close()
    this.lays()
  }
  /** Some at once: they can be brought back, and one that would lose something stays. */
  shutsAll(ids: readonly string[]): readonly Stays[] {
    const gone = this.stayed().filter(({ id, is }) => ids.includes(id) && !is.isWritten)
    this.closed = gone.flatMap(({ id }) => this.all.get(id) ?? [])
    for (const { id } of gone) this.shuts(id)
    // It is said where one looks: by her, while she is there, and else in the bar; with all of them seen, over them.
    const back = () => void this.back()
    if (this.closed.length > 1 && this.isWith) this.beside.offers('Bring them back', back)
    else if (this.closed.length > 1 && this.view === 'one') this.bar.says(this.closed.length, back)
    return this.staying(ids.filter((id) => this.all.has(id)))
  }
  /** Those that were closed, each as it was; and how many. */
  back(): number {
    const all = this.closed
    this.beside.offers(null)
    this.closed = []
    for (const { page, is } of all) {
      this.opens(page, true)
      this.tells(page.id, is)
    }
    return all.length
  }
  /** Those that can sleep do; which don't, and why, is what it gives. */
  sleeps(ids: readonly string[]): readonly Stays[] {
    const at = this.seenNow()
    const can = this.stayed().filter((one) => ids.includes(one.id) && !one.is.asleep && keptUp(one, at) === null)
    for (const { id } of can) {
      // It is so from now; whoever has it says so if it couldn't be.
      this.tells(id, { asleep: true })
      this.driver.orders(id, { is: 'sleep', on: true })
    }
    return this.staying(ids.filter((id) => !this.isOf(id).asleep))
  }
  /** Each that stays as it is, by its name, with why. */
  private staying(ids: readonly string[]): readonly Stays[] {
    const at = this.seenNow()
    return this.stayed()
      .filter(({ id }) => ids.includes(id))
      .map((one) => ({ title: one.title, why: keptUp(one, at) ?? 'it’s in use' }))
  }
  stayed(): readonly Stayed[] {
    return this.tabs()
      .filter(({ page }) => page.id !== 'start')
      .map(({ page: { id, title }, is, seen }) => ({ id, title, is, seen }))
  }
  /** Whether what was said is about the pages; and then what it does, and what is said of it. */
  hears(text: string): Heard | null {
    if (this.all.size === 0) return null
    return hearsIt(
      {
        stayed: () => this.stayed(),
        here: this.here,
        isOf: (id) => this.isOf(id),
        // It may be put away: what was asked for is seen.
        shows: (id) => {
          this.open()
          this.shows(id)
        },
        stands: (ids) => {
          this.open()
          this.stands(ids)
        },
        sees: (view) => {
          this.open()
          this.sees(view)
        },
        sleeps: (ids) => this.sleeps(ids),
        shutsAll: (ids) => this.shutsAll(ids),
        back: () => this.back(),
        finds: (what) => this.here && this.driver.orders(this.here, { is: 'find', text: what, by: 0 }),
        zooms: (by) => this.zooms(by),
        steps: (by) => this.steps(by),
        begins: () => this.begins(),
        orders: (is) => this.here && this.driver.orders(this.here, is === 'keep' ? { is, on: true } : { is }),
      },
      text,
    )
  }
  /** One can't go back to it any more. */
  private forgets(id: string): void {
    this.nth -= this.went.slice(0, this.nth + 1).filter((one) => one === id).length
    this.went.splice(0, this.went.length, ...this.went.filter((one) => one !== id))
  }
  /** Those side by side, each as it is; none: the one that was seen has all of it again. */
  stands(ids: readonly string[]): void {
    this.sides = ids.filter((id) => this.all.has(id))
    this.sees(this.sides.length > 1 ? (window.innerWidth < NARROW ? 'all' : 'side') : 'one')
  }
  sees(view: View): void {
    this.view = view
    this.lays()
  }
  /* ── What is known of each ── */
  /** Something of it is another, or it went on to another address. */
  tells(id: string, some: Partial<Known> & Partial<Pick<PageOut, 'title' | 'address' | 'icon'>>): void {
    const tab = this.all.get(id)
    if (!tab) return
    const { title = tab.page.title, address = tab.page.address, icon = tab.page.icon, ...is } = some
    tab.page = { id, title, address, icon, el: tab.page.el }
    tab.is = { ...tab.is, ...is }
    this.fails(tab)
    if (is.marked !== undefined) this.beside.marks(is.marked)
    this.lays()
  }
  isOf(id: string): Known {
    return this.all.get(id)?.is ?? UNKNOWN
  }
  /** What she learned of it. */
  notes(id: string, says: string): void {
    this.tells(id, { note: says })
  }
  files(all: readonly FileOut[]): void {
    this.bar.has(all)
    this.lays()
  }
  private orders(id: string, order: Order): void {
    this.driver.touched()
    this.driver.orders(id, order)
  }
  private zooms(by: number): void {
    const tab = this.all.get(this.showing ?? '')
    if (tab && tab.page.id !== 'start') this.orders(tab.page.id, { is: 'zoom', to: zoomed(tab.is.zoom, by) })
  }
  /** It isn't there: why is said where it would be, and one can try again. */
  private fails({ pane, page, is }: Tab): void {
    const was = pane.querySelector<HTMLElement>('.br-fails')
    if (is.fails === '' || was?.dataset['is'] === is.fails) {
      if (is.fails === '') was?.remove()
      return
    }
    was?.remove()
    const again = make('button', { type: 'button' }, glyph('again'), 'Try again')
    again.addEventListener('click', () => this.orders(page.id, { is: 'again' }))
    const el = make('div', { class: 'br-fails', role: 'alert', 'data-is': is.fails })
    el.append(make('strong', {}, is.fails), make('p', {}, page.address), again)
    pane.append(el)
  }
  /** What is written where the address is, as she writes it. */
  types(text: string): void {
    if (this.here === 'start') this.start.field.value = text
    else this.bar.types(this.here, text)
  }
  /** Something was pressed there: it gives way, as water does. */
  gives(x: number, y: number): void {
    drop(this.el, x, y)
  }
  isYours(on: boolean): void {
    this.el.toggleAttribute('data-yours', on)
  }
  get showing(): string | null {
    return this.isOpen && this.view === 'one' ? this.here : null
  }
  has(id: string): boolean {
    return this.all.has(id)
  }
  /** Where something of it is, for her to go to. */
  piece(what: 'address' | 'view'): HTMLElement {
    if (what === 'view') return this.sheet
    return this.here === 'start' ? this.start.field : this.bar.address(this.here)
  }
  tabOf(id: string): HTMLElement | null {
    return this.bar.chip(id)
  }

  /* ── Where each stands ── */
  private lays(): void {
    const ids = [...this.all.keys()]
    const seen = this.view === 'side' ? this.sides : ids.filter((id) => id === this.here)
    const at = ids.indexOf(this.here ?? '')
    this.isMany = false
    const tiles = this.view === 'all' ? this.tiles(ids, Math.max(0, at)) : []
    this.el.dataset['view'] = this.view
    this.el.toggleAttribute('data-starts', this.view === 'one' && this.here === 'start')
    for (const [i, id] of ids.entries()) {
      const tab = this.all.get(id)
      if (!tab) continue
      tab.pane.toggleAttribute('data-asleep', tab.is.asleep)
      tab.tile.toggleAttribute('data-asleep', tab.is.asleep)
      const nth = seen.indexOf(id)
      if (this.view === 'all') this.tiled(tab, tiles[i])
      else
        this.stood(tab, {
          nth: nth >= 0 ? nth : i < at ? -1 : seen.length,
          many: Math.max(1, seen.length),
          isSeen: nth >= 0,
        })
    }
    this.bar.tells(this.tabs(), this.here, this.view, this.isOpen)
    this.bar.steps(this.nth > 0, this.nth < this.went.length - 1)
    this.beside.keeps(this.tabs(), this.here)
  }
  /** A few of them round the one that was seen; more, or of more than one thing, each by what it is for. */
  private tiles(ids: readonly string[], at: number): readonly Tile[] {
    const { w, h } = this.room()
    const room = { w, h: h - SUM }
    const by = Map.groupBy(ids, (id) => this.isOf(id).about)
    const isMany = ids.length > 4 || by.size > 1
    this.isMany = isMany
    const groups = [...by].toSorted(([a], [b]) => Number(a === '') - Number(b === ''))
    const { tiles, heads }: Bands = isMany
      ? bandsOf(
          groups.map(([, those]) => those.length),
          room,
        )
      : { tiles: tilesOf(ids.length, room, at), heads: [] }
    const order = isMany ? groups.flatMap(([, those]) => those) : ids
    this.every.tells({
      all: this.stayed(),
      heads: heads.map((head, i) => ({ x: head.x, y: head.y + SUM, says: groups[i]?.[0] || 'The rest' })),
      idle: this.stayed().filter((one) => !one.is.asleep && keptUp(one, new Set(this.here ? [this.here] : [])) === null)
        .length,
      closed: this.closed.length,
    })
    // The page keeps its shape: it is the room under the line that is less high.
    return ids.map((id) => {
      const tile = tiles[order.indexOf(id)]
      return tile ? { ...tile, y: tile.y + SUM } : { x: 0, y: 0, s: 0.05, w: 0, h: 0 }
    })
  }
  /** So large the pages are once all of it is there. */
  private room(): { w: number; h: number } {
    const style = getComputedStyle(this.el)
    const [left, top] = ['--br-left', '--br-top'].map((name) => Number.parseFloat(style.getPropertyValue(name)) || 0)
    const edge = window.innerWidth < NARROW ? 6 : 12
    return {
      w: window.innerWidth - (this.isWith && window.innerWidth >= NARROW ? (left ?? 0) : edge) - edge,
      h: window.innerHeight - (top ?? 0) - edge,
    }
  }
  private stood(tab: Tab, { nth, many, isSeen }: { nth: number; many: number; isSeen: boolean }): void {
    const { pane, tile } = tab
    const width = `calc((100% - ${String((many - 1) * 10)}px) / ${String(many)})`
    pane.toggleAttribute('data-on', isSeen)
    pane.inert = !isSeen
    pane.style.width = width
    pane.style.transform = `translateX(calc(${String(nth)} * (100% + 10px)))`
    pane.style.removeProperty('border-radius')
    // Side by side each has its name over it, and what is known of it.
    tile.hidden = !isSeen || many < 2
    if (!tile.hidden)
      this.named(tab, {
        left: `calc(${String(nth)} * (100% + 10px) / ${String(many)})`,
        top: '0',
        width,
        height: '44px',
      })
  }
  private tiled(tab: Tab, at?: Tile): void {
    if (!at) return
    const { pane, tile } = tab
    pane.toggleAttribute('data-on', true)
    pane.inert = true
    pane.style.width = '100%'
    pane.style.transform = `translate(${px(at.x)}, ${px(at.y)}) scale(${at.s.toFixed(4)})`
    pane.style.borderRadius = `${(18 / at.s).toFixed(0)}px`
    tile.hidden = false
    this.named(tab, { left: px(at.x), top: px(at.y), width: px(at.w), height: px(at.h + 54) })
  }
  /** Its name; and with it that it sleeps, what she learned of it while it has the room, or what it uses. */
  private named({ tile, page, is: { note, asleep, uses } }: Tab, at: Partial<CSSStyleDeclaration>): void {
    Object.assign(tile.style, at)
    const learned = this.isMany ? '' : note
    const more = asleep ? 'Asleep' : learned || (uses > 0 ? sizeOf(uses) : '')
    const says = `${page.title}|${more}`
    if (tile.dataset['is'] === says) return
    tile.dataset['is'] = says
    const words = [make('img', { src: page.icon, alt: '' }), make('strong', {}, page.title), make('span', {}, more)]
    tile.replaceChildren(make('span', { class: 'br-label' }, ...words))
  }

  /* ── Sophia ── */
  /** On what she reads or presses; beside the page; in the bar while one goes about alone; and where it is kept, while she is at it. */
  private herAt(): Stands | null {
    const { her } = now()
    if (!this.isOpen) return this.isBusy() ? this.bar.herAt('kept') : null
    if (!this.isWith) return this.bar.herAt('open')
    const at = her?.at?.()
    if (at) return { ...at, r: 9.5 }
    const { left, top } = this.beside.el.getBoundingClientRect()
    return { x: left + 38, y: top + 36, r: 21 }
  }
  private isBusy(): boolean {
    const is = now().her?.is
    return this.isWith && this.all.size > 0 && (is === 'check' || is === 'wait' || is === 'speak')
  }
  /** So large a page of it is, for whoever has to draw one. */
  roomOf(): { w: number; h: number } {
    return this.room()
  }
}

let one: Browser | null = null
export const browserNow = (): Browser | null => one
/** It is there as long as somebody drives it. */
export function begins(): () => void {
  const driver = driverNow()
  if (!driver) return () => undefined
  // Another one drives it: it is begun anew, for its pages are others.
  if (one?.driver !== driver) one = new Browser(driver)
  return one.mounts()
}
