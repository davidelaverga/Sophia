// Where the address is, in the middle of the bar of every page. Put away it is a small thing: a mark, or those of the pages that are open, and Sophia's light with what she
// is doing where she is still at it. Pressed, it is drawn out: how to go back, the pages by their marks, the one that is seen with its address, all of them at
// once, and Sophia. It grows for one thing more at a time (under.ts).
import { now } from '../self/store.ts'
import type { Tab } from './browser.ts'
import { Chip, ring } from './chip.ts'
import type { Driver, FileOut, Order } from './driver.ts'
import { glyph, make, press } from './el.ts'
import type { Stands } from './her.ts'
import { pages } from './rest.ts'
import { rowsOf } from './start.ts'
import { asksUnder, filesUnder, findUnder, pageUnder, type Grown, type Under } from './under.ts'

interface Does {
  driver: Driver
  goes: (address: string, from?: HTMLElement) => void
  asks: (text: string) => void
  opens: () => void
  closes: () => void
  steps: (by: number) => void
  shows: (id: string) => void
  shuts: (id: string) => void
  begins: () => void
  sees: () => void
  sides: () => void
  with: () => void
  orders: (id: string, order: Order) => void
}
/** So many marks say that there are some open; and beside her, what she does. */
const MARKS = 3
/** A press on what is under it comes before it goes. */
const LEAVES = 160
const STAYS = 7000
/** As long as it takes to be small again. */
const LEFT = 480
/** So wide a page with its name is, only its mark, and the one that is seen with its address. */
const [NAMED, MARK, SEEN] = [124, 38, 236]
/** With more than this, how many there are is said where all of them are. */
const FEW = 4

/** What is at in it, in a few words: a page that asks for something goes before what she does; nothing where there is neither. */
function isAt(tabs: readonly Tab[]): string {
  const asks = tabs.find(({ is }) => is.asks !== '')
  if (asks) return `${asks.page.title} asks for something`
  const { her } = now()
  if (!her || !['check', 'wait', 'speak'].includes(her.is)) return ''
  return her.name === 'Sophia' ? `Sophia ${her.says}` : her.name
}

export class Bar {
  readonly el = make('div', { class: 'br-bar' })
  private readonly does: Does
  private readonly kept: HTMLButtonElement
  private readonly marks = make('span', { class: 'br-marks' })
  private readonly keptSays = make('span', { class: 'br-kept-says' })
  private readonly chips = make('div', { class: 'br-chips' })
  private readonly room = make('div', { class: 'br-under' })
  private readonly back: HTMLButtonElement
  private readonly on: HTMLButtonElement
  private readonly again: HTMLButtonElement
  private readonly down: HTMLButtonElement
  private readonly all: HTMLButtonElement
  private readonly side: HTMLButtonElement
  private readonly her: HTMLButtonElement
  private readonly by = new Map<string, Chip>()
  private under: Under | null = null
  private here: Tab | null = null
  private files: readonly FileOut[] = []
  private leaves: ReturnType<typeof setTimeout> | undefined

  constructor(does: Does) {
    this.does = does
    this.kept = make('button', { type: 'button', class: 'br-kept' }, this.marks, this.keptSays)
    this.kept.addEventListener('click', does.opens)
    this.back = press('The page before', 'back', () => does.steps(-1))
    this.on = press('The page after', 'on', () => does.steps(1))
    this.again = press('Load it again', 'again', () => this.orders({ is: this.here?.is.loads ? 'stop' : 'again' }))
    this.again.append(glyph('close'))
    this.again.classList.add('br-again')
    this.down = ring(() => (this.grown === 'files' ? this.rests() : this.showsFiles()))
    this.all = press('All pages', 'all', does.sees)
    this.side = press('Side by side', 'sides', does.sides)
    this.her = make('button', { type: 'button', class: 'br-with' }, glyph('wide'))
    this.her.addEventListener('click', does.with)
    this.isWith(false)
    const more = press('New page', 'new', does.begins)
    const away = press('Close the browser', 'close', does.closes)
    const tools = make('div', { class: 'br-tools' }, this.back, this.on, this.again, this.chips)
    tools.append(more, this.down, this.all, this.side, this.her, away)
    this.el.append(this.kept, make('div', { class: 'br-out' }, tools, this.room))
  }
  private orders(order: Order): void {
    if (this.here) this.does.orders(this.here.page.id, order)
  }

  /* ── What it grows for ── */
  private get grown(): string {
    return this.el.dataset['grown'] ?? ''
  }
  private grows(is: Grown, el: HTMLElement, under: Under | null = null): void {
    clearTimeout(this.leaves)
    this.under = under
    this.room.replaceChildren(el)
    this.room.inert = false
    this.el.dataset['grown'] = is
  }
  /** It is only the bar again; a page that asks for something still does. */
  rests(): void {
    clearTimeout(this.leaves)
    // What was looked for isn't any more.
    if (this.grown === 'find') this.orders({ is: 'find', text: '', by: 0 })
    delete this.el.dataset['grown']
    this.under = null
    // It is seen as it goes, and is nobody's to go to.
    this.room.inert = true
    this.leaves = setTimeout(() => this.room.replaceChildren(), LEFT)
    if (document.activeElement instanceof HTMLElement && this.el.contains(document.activeElement))
      document.activeElement.blur()
    if (this.here?.is.asks) this.wants(this.here)
  }
  private writes(text: string): void {
    this.grows('offers', make('div', {}, ...rowsOf(text, this.does)))
  }
  private pages(): void {
    if (this.grown === 'page' || !this.here) return this.rests()
    const { page } = this.here
    const does = {
      orders: (order: Order) => this.orders(order),
      finds: () => this.finds(),
      copies: () => void navigator.clipboard.writeText(page.address).catch(() => undefined),
    }
    const under = pageUnder(this.here, does)
    this.grows('page', under.el, under)
  }
  finds(): void {
    if (!this.here || this.here.page.id === 'start') return
    const under = findUnder(
      this.here,
      (order) => this.orders(order),
      () => this.rests(),
    )
    this.grows('find', under.el, under)
    under.el.querySelector('input')?.focus({ preventScroll: true })
  }
  private wants(tab: Tab): void {
    const under = asksUnder(tab, (order) => this.orders(order))
    this.grows('asks', under.el, under)
  }
  private showsFiles(): void {
    this.grows('files', filesUnder(this.files, this.does.driver.reads))
  }
  /** What came down: a ring closes as it does. */
  has(files: readonly FileOut[]): void {
    this.files = files
    const coming = files.filter(({ here }) => here < 1)
    const here = coming.length === 0 ? 1 : coming.reduce((sum, one) => sum + one.here, 0) / coming.length
    this.down.style.setProperty('--br-here', here.toFixed(3))
    this.down.toggleAttribute('data-comes', coming.length > 0)
    if (this.grown === 'files') this.showsFiles()
  }
  /** Some were closed at once: for as long as it takes to read, they can be brought back from here. */
  says(closed: number, back: () => void): void {
    const again = make('button', { type: 'button' }, 'Bring them back')
    again.addEventListener('click', () => {
      back()
      this.rests()
    })
    const el = make('div', { class: 'br-asks', role: 'status' }, make('p', {}, `Closed ${pages(closed)}`), again)
    this.grows('closed', el)
    this.leaves = setTimeout(() => this.grown === 'closed' && this.rests(), STAYS)
  }
  /** Something else is pressed: what it had grown for is over, unless one is still at it. */
  isLeft(): void {
    if (this.grown === 'page' || this.grown === 'files') this.rests()
  }

  /* ── What is open ── */
  /** With her or not: what is there is how to be in the other way. */
  isWith(on: boolean): void {
    const says = on ? 'On my own' : 'With Sophia'
    this.her.ariaLabel = says
    this.her.title = says
  }
  address(id: string | null): HTMLElement {
    return this.by.get(id ?? '')?.field ?? this.chips
  }
  chip(id: string): HTMLElement | null {
    return this.by.get(id)?.el ?? null
  }
  types(id: string | null, text: string): void {
    const chip = this.by.get(id ?? '')
    if (chip) chip.field.value = text
  }
  steps(back: boolean, on: boolean): void {
    this.back.disabled = !back
    this.on.disabled = !on
  }
  tells(tabs: readonly Tab[], here: string | null, view: string, isOpen: boolean): void {
    for (const [id, { el }] of this.by) {
      if (tabs.some(({ page }) => page.id === id)) continue
      this.by.delete(id)
      el.removeAttribute('data-on')
      el.inert = true
      el.toggleAttribute('data-gone', true)
      setTimeout(() => el.remove(), 420)
    }
    for (const tab of tabs) this.chipOf(tab).tells(tab, tab.page.id === here && view === 'one')
    this.all.hidden = tabs.length < 2
    this.all.dataset['many'] = tabs.length > FEW ? String(tabs.length) : ''
    this.all.ariaPressed = String(view === 'all')
    this.side.hidden = tabs.length < 2 || view === 'one'
    this.side.ariaPressed = String(view === 'side')
    this.down.hidden = this.files.length === 0
    this.isAt(view === 'one' ? (tabs.find(({ page }) => page.id === here) ?? null) : null)
    this.folds(tabs)
    this.keeps(tabs, isOpen)
  }
  /** The ones that were seen last have their names, as many as there is room for, and those before them are their marks; the others are where all of them are. */
  private folds(tabs: readonly Tab[]): void {
    let room = this.chips.clientWidth - SEEN
    for (const { page, is } of tabs.toSorted(
      (a, b) => Number(b.is.sound === 'on') - Number(a.is.sound === 'on') || b.seen - a.seen,
    )) {
      if (page.id === this.here?.page.id) continue
      const as = room >= NAMED ? 'named' : room >= MARK && !is.asleep ? 'mark' : 'away'
      room -= as === 'named' ? NAMED : as === 'mark' ? MARK : 0
      const el = this.chip(page.id)
      if (el && el.dataset['as'] !== as) el.dataset['as'] = as
    }
  }
  /** Another page is seen: what it had grown for was of the one before. */
  private isAt(tab: Tab | null): void {
    const was = this.here?.page.id
    this.here = tab
    const loads = tab?.is.loads === true
    this.again.disabled = tab === null || tab.page.id === 'start'
    this.again.toggleAttribute('data-loads', loads)
    this.again.ariaLabel = loads ? 'Stop' : 'Load it again'
    this.again.title = this.again.ariaLabel
    if (was !== tab?.page.id && ['page', 'find', 'asks'].includes(this.grown)) this.rests()
    this.hasAsked(tab)
  }
  private hasAsked(tab: Tab | null): void {
    const asks = tab !== null && tab.is.asks !== ''
    if (asks && this.grown !== 'asks') this.wants(tab)
    else if (!asks && this.grown === 'asks') this.rests()
    if (tab) this.under?.tells(tab)
  }
  private chipOf(tab: Tab): Chip {
    const is = this.by.get(tab.page.id)
    if (is) return is
    const { shows, shuts, goes, orders } = this.does
    const chip = new Chip(tab, {
      shows,
      shuts,
      goes,
      pages: () => this.pages(),
      hushes: (id, on) => orders(id, { is: 'hush', on }),
      writes: (text) => this.writes(text),
      // Something under it may be pressed: it is there until that was.
      leaves: () => (this.leaves = setTimeout(() => this.grown === 'offers' && this.rests(), LEAVES)),
    })
    this.chips.append(chip.el)
    this.by.set(tab.page.id, chip)
    return chip
  }
  /** Put away: the marks of what is open, and what is at in it. */
  private keeps(tabs: readonly Tab[], isOpen: boolean): void {
    const marks = tabs
      .filter(({ page }) => page.id !== 'start')
      .slice(-MARKS)
      .map(({ page }) => page.icon)
    if (this.marks.dataset['is'] !== marks.join(' ')) {
      this.marks.dataset['is'] = marks.join(' ')
      this.marks.replaceChildren(
        ...(marks.length > 0 ? marks.map((src) => make('img', { src, alt: '' })) : [glyph('globe')]),
      )
    }
    const says = marks.length > 0 && !isOpen ? isAt(tabs) : ''
    if (this.keptSays.textContent !== says) this.keptSays.replaceChildren(...(says ? [make('span', {}, says)] : []))
    this.kept.toggleAttribute('data-hers', says !== '')
    this.kept.ariaLabel = says ? `Open the browser. ${says}` : 'Open the browser'
    this.kept.title = this.kept.ariaLabel
    // As wide as what is in it: it is drawn out from there, and goes back to that.
    this.el.style.setProperty('--br-kept', `${String(Math.max(44, this.kept.scrollWidth))}px`)
  }
  /** Where her light is in it. */
  herAt(where: 'kept' | 'open'): Stands | null {
    const r = (where === 'open' ? this.her : this.kept).getBoundingClientRect()
    if (r.width === 0) return null
    return where === 'open'
      ? { x: r.left + r.width / 2, y: r.top + r.height / 2, r: 11 }
      : { x: r.left + 22, y: r.top + r.height / 2, r: 9 }
  }
}
