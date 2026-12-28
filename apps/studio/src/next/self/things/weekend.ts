// A weekend Sophia plans, moved about by hand: what is taken goes with the hand and the rest of its day makes way for it already; where it
// can't go, that is seen before it is let go, and said with why. With the keyboard the arrows do the same, half an hour or a day each.
import { calm } from '../../../features/home/moves.ts'
import type { Space, Who } from '../types.ts'
import { make, Sheet, type About } from './thing.ts'
import { dayAt, MANY, shortDay, tracksOf, type Tracks } from './days.ts'
import {
  clock,
  dayName,
  fits,
  within,
  type Block,
  type Fits,
  type Hours,
  type Move,
  type Plan,
  type Refused,
} from './weekend-plan.ts'

export type BlockContent = Omit<Block, 'sure'> & {
  /** Whether its hour was looked up; a train's isn't, where nothing is said. */
  sure?: boolean
  note?: string
  /** What it is on: a day out, or one there is little of. */
  tint?: 'mint' | 'cream' | 'theirs'
}
/** Where its days are from: a calendar of theirs, there or missing. */
export interface Source {
  name: string
  says: string
  isThere?: boolean
  acts?: readonly { label: string; run: () => void }[]
}
export interface WeekendContent extends About {
  /** Where, with whom and when. */
  of: string
  /** How tall an hour is, where many days are beside each other, and how wide all of it. */
  tall?: number
  wide?: number
  days: readonly string[]
  hours: Hours
  blocks: readonly BlockContent[]
}
/** Where each stood. */
export type Spot = Pick<Block, 'id' | 'day' | 'from' | 'sure'>

const WIDE = 760
/** Where many days are beside each other. */
const MANY_WIDE = 1080
/** How tall an hour is: by a finger, or by a pointer. */
const hourTall = () => (window.innerWidth < 720 ? 39 : 30)
const HEAD = 30
/** What is said of one besides its name and its hour has room only in one as tall as this. */
const ROOM = 60
/** And under this there is room for its name on one line. */
const LINE = 42
/** Further than this it is a drag, and not a press. */
const DRAG = 4
const ARROWS: ReadonlyMap<string, { day: number; from: number }> = new Map([
  ['ArrowUp', { day: 0, from: -0.5 }],
  ['ArrowDown', { day: 0, from: 0.5 }],
  ['ArrowLeft', { day: -1, from: 0 }],
  ['ArrowRight', { day: 1, from: 0 }],
])
/** As it is said within a sentence. */
const inSentence = (name: string) => name.charAt(0).toLowerCase() + name.slice(1)

export class Weekend extends Sheet<readonly Spot[]> {
  private days: readonly string[] = []
  private hours: Hours = { from: 0, to: 24 }
  private all: Block[] = []
  private tracks: Tracks = tracksOf(0, () => true)
  /** Between many days those that matter are the wide ones, and of a block there is room for when it begins. */
  private hasMany = false
  protected readonly tall: number
  private readonly els = new Map<string, HTMLElement>()
  private readonly there = new Set<string>()
  protected readonly grid = make('div', { class: 'self-days' })
  private readonly lay = make('div', { class: 'self-blocks' })
  private readonly from = make('div', { class: 'self-from-where', hidden: true })

  constructor(space: Space, content: WeekendContent) {
    super(space, content, 'self-weekend', content.wide ?? WIDE)
    this.tall = content.tall ?? hourTall()
    const words = [make('h2', {}, content.name), make('p', { class: 'self-sub' }, content.of)]
    this.el.append(make('div', { class: 'self-in' }, ...words, this.from, this.grid))
    this.lays(content)
  }
  /** What it rests on, and what can be done where that is missing; null where there is nothing to say of it. */
  restsOn(is: Source | null): void {
    this.from.hidden = is === null
    if (!is) return
    const acts = (is.acts ?? []).map(({ label, run }) => {
      const button = make('button', { type: 'button' }, label)
      button.addEventListener('click', run)
      return button
    })
    this.from.toggleAttribute('data-there', is.isThere === true)
    this.from.replaceChildren(make('p', { role: 'status' }, make('strong', {}, is.name), ` ${is.says}`), ...acts)
    this.space.sized()
  }
  /** Some more days beside those there are (`there`: which of them were there): each part goes to where its day is by now. */
  grows(is: Pick<WeekendContent, 'days' | 'hours' | 'blocks'>, there: readonly number[]): void {
    this.hasMany = is.days.length >= MANY
    this.el.toggleAttribute('data-many', this.hasMany)
    if (this.hasMany) this.wide = MANY_WIDE
    this.lays(is)
    this.opens(there)
    this.space.sized()
  }
  /** The new days open between those there were: these are as wide as the week, and make way. */
  private opens(there: readonly number[]): void {
    if (calm()) return
    const { style } = this.grid
    const goes = style.gridTemplateColumns
    style.transition = 'none'
    style.gridTemplateColumns = this.days.map((_, i) => (there.includes(i) ? '1fr' : '0fr')).join(' ')
    this.grid.getBoundingClientRect()
    style.transition = ''
    style.gridTemplateColumns = goes
  }
  /** The days and what is in them; a part that was there before is the same one, and goes to where it stands now. */
  protected lays({ days, hours, blocks }: Pick<WeekendContent, 'days' | 'hours' | 'blocks'>): void {
    this.days = days
    this.hours = hours
    this.all = blocks.map(({ note: _note, tint: _tint, sure, ...b }) => ({ ...b, sure: sure ?? b.kind !== 'train' }))
    const isTheirs = (day: number) => blocks.some((b) => b.day === day && b.tint !== 'theirs')
    this.tracks = tracksOf(days.length, (day) => !this.hasMany || isTheirs(day))
    const heads = days.map((day) => {
      const [long, short, rest] = shortDay(day)
      return make('div', { class: 'self-day' }, make('h3', {}, make('span', { 'data-short': short }, long), ` ${rest}`))
    })
    this.grid.replaceChildren(...heads, this.lay)
    this.grid.style.gridTemplateColumns = this.tracks.share.map((one) => `${one.toFixed(4)}fr`).join(' ')
    this.grid.style.height = `${String((hours.to - hours.from) * this.tall + HEAD)}px`
    for (const [id, el] of this.els) {
      if (blocks.some((b) => b.id === id)) continue
      el.remove()
      this.els.delete(id)
      this.there.delete(id)
    }
    for (const b of blocks) {
      const el = this.els.get(b.id) ?? this.block(b)
      this.els.set(b.id, el)
      el.toggleAttribute('data-tint', b.tint !== undefined)
      if (b.tint) el.dataset['tint'] = b.tint
      const words = [make('strong', {}, b.name), make('span', { class: 'self-when' })]
      el.replaceChildren(...words, ...(b.note ? [make('em', {}, b.note)] : []))
      if (el.parentElement !== this.lay) this.lay.append(el)
    }
    this.place()
  }
  private block({ id, kind }: BlockContent): HTMLElement {
    const is = { class: 'self-block', 'data-b': id, 'data-kind': kind }
    // What is free is nobody's to move: it is the room that is left.
    if (kind === 'free') return make('div', is)
    const el = make('button', { type: 'button', ...is })
    el.addEventListener('pointerdown', (e) => this.grab(e, id, el))
    el.addEventListener('keydown', (e) => {
      const by = ARROWS.get(e.key)
      const b = this.one(id)
      if (!by || !b) return
      e.preventDefault()
      if (this.mayMove) this.drop(id, b.day + by.day, b.from + by.from)
    })
    return el
  }

  /** Its days, by their names. */
  get dayNames(): readonly string[] {
    return this.days
  }
  /** Everything there is in it, and where. */
  get blocks(): readonly Readonly<Block>[] {
    return this.all
  }
  protected one(id: string): Block | undefined {
    return this.all.find((b) => b.id === id)
  }
  protected get plan(): Plan {
    return { days: this.days, hours: this.hours, blocks: this.all }
  }
  protected get mayMove(): boolean {
    return !this.space.busy() && (this.isLast || this.versions.length === 0)
  }
  blockEl(id: string): HTMLElement | null {
    return this.els.get(id) ?? null
  }

  /* ── As it is planned ── */
  /** One of it is seen. */
  arrives(id: string): void {
    this.there.add(id)
    this.place()
  }
  has(id: string): boolean {
    return this.there.has(id)
  }
  /** All of it is seen at once, as far as it had come. */
  allArrive(): void {
    for (const b of this.all) this.there.add(b.id)
    this.place()
  }
  /** Something of one is put right, there and then. */
  sets(id: string, is: Partial<Pick<Block, 'from' | 'sure' | 'len'>>): void {
    const b = this.one(id)
    if (b) Object.assign(b, is)
    this.place()
  }

  /* ── Where each stands ── */
  private spot(el: HTMLElement, { day, from, len }: Pick<Block, 'day' | 'from' | 'len'>): void {
    // How far they are from each other is the sheet’s: less where it is narrow.
    const [share, before] = [this.tracks.share[day] ?? 0, this.tracks.before[day] ?? 0]
    const gap = this.gap === null ? 'var(--gap)' : `${String(this.gap)}px`
    const all = `(100% - ${String(this.days.length - 1)} * ${gap})`
    el.style.left = `calc(${before.toFixed(4)} * ${all} + ${String(day)} * ${gap})`
    el.style.width = `calc(${share.toFixed(4)} * ${all} - var(--in, 8px))`
    el.style.top = this.topOf(from)
    el.style.height = `${String(len * this.tall - 3)}px`
  }
  /** Between two days, where that isn't the sheet's to say. */
  protected get gap(): number | null {
    return null
  }
  private topOf(from: number): string {
    return `${String((from - this.hours.from) * this.tall)}px`
  }
  protected says(id: string, when: string): void {
    const [el, b] = [this.els.get(id), this.one(id)]
    const at = el?.querySelector('.self-when')
    if (at) at.textContent = when
    // On a narrow day it is only seen to be there: its name is said all the same.
    if (el && b && b.kind !== 'free') el.ariaLabel = `${b.name}, ${dayName(this.days, b.day)}, ${when}`
  }
  place(): void {
    for (const b of this.all) {
      const el = this.els.get(b.id)
      if (!el) continue
      this.spot(el, b)
      el.toggleAttribute('data-on', this.there.has(b.id))
      el.toggleAttribute('data-unsure', !b.sure)
      el.toggleAttribute('data-short', b.len * this.tall < ROOM)
      el.toggleAttribute('data-line', b.len * this.tall < LINE)
      this.says(b.id, this.whenOf(b))
    }
  }
  /** When it is, and how sure that is. */
  protected whenOf(b: Readonly<Block>): string {
    if (this.hasMany) return clock(b.from)
    return b.sure ? `${clock(b.from)} to ${clock(b.from + b.len)}` : `${clock(b.from)}, not checked`
  }

  /* ── Moved by hand ── */
  private grab(e: PointerEvent, id: string, el: HTMLElement): void {
    const b = this.one(id)
    if (!b || e.button !== 0 || !this.mayMove) return
    e.preventDefault()
    el.focus({ preventScroll: true })
    el.setPointerCapture(e.pointerId)
    const scale = this.lay.getBoundingClientRect().width / this.lay.offsetWidth
    const by = (m: PointerEvent) => ({ x: (m.clientX - e.clientX) / scale, y: (m.clientY - e.clientY) / scale })
    const at = (m: PointerEvent): Move => {
      const { x, y } = by(m)
      const middle = el.offsetLeft + el.offsetWidth / 2 + x
      const day = dayAt(this.tracks, middle / this.lay.offsetWidth)
      return within(this.plan, b, { id, day, from: b.from + Math.round(y / this.tall / 0.5) * 0.5 })
    }
    let far = false
    const move = (m: PointerEvent) => {
      const { x, y } = by(m)
      far ||= Math.hypot(x, y) > DRAG
      if (!far) return
      el.toggleAttribute('data-held', true)
      el.style.translate = `${String(x)}px ${String(y)}px`
      this.tries(at(m))
    }
    const lets = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', cancel)
      el.removeAttribute('data-held')
      el.removeAttribute('data-no')
      el.style.translate = ''
    }
    const up = (m: PointerEvent) => {
      const to = at(m)
      lets()
      if (far) this.drop(id, to.day, to.from)
    }
    const cancel = () => {
      lets()
      this.place()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', cancel)
  }
  /** What a move does to the rest of it. */
  protected fit(to: Move): Fits | Refused {
    return fits(this.plan, to)
  }
  /** While it is held the rest make way for it already; where it can't go, that is seen before it is let go. */
  private tries(to: Move): void {
    const is = this.fit(to)
    this.els.get(to.id)?.toggleAttribute('data-no', is.no)
    for (const b of this.all) {
      if (b.id === to.id) this.says(b.id, `${clock(to.from)} to ${clock(to.from + b.len)}`)
      else {
        const el = this.els.get(b.id)
        if (el) el.style.top = this.topOf((is.no ? undefined : is.moved.get(b.id)) ?? b.from)
      }
    }
  }
  /** It goes there and the rest make way, or it stays and that is said. */
  drop(id: string, day: number, from: number): void {
    const b = this.one(id)
    if (!b) return
    const to = within(this.plan, b, { id, day, from })
    if (to.day === b.day && to.from === b.from) {
      this.place()
      return
    }
    const is = this.fit(to)
    if (is.no) {
      this.place()
      this.space.cant(is.says, is.why)
      return
    }
    Object.assign(b, { day: to.day, from: to.from })
    const moved = this.all.filter((x) => is.moved.has(x.id))
    for (const x of moved) x.from = is.moved.get(x.id) ?? x.from
    this.place()
    this.keep('you', `You moved ${inSentence(b.name)}`)
    const rest = moved.toSorted((x, y) => x.from - y.from).map((x) => `${x.name} is now at ${clock(x.from)}.`)
    this.space.changed(this, `${b.name}: ${dayName(this.days, b.day)}, ${clock(b.from)}`, rest.join(' '))
  }

  /* ── Its versions ── */
  override keep(by: Who, what: string): void {
    super.keep(by, what)
    if (this.compares) this.ghosts()
  }
  protected snapshot(): readonly Spot[] {
    return this.all.map(({ id, day, from, sure }) => ({ id, day, from, sure }))
  }
  protected puts(is: readonly Spot[]): void {
    this.ghosts()
    for (const spot of is) {
      const b = this.one(spot.id)
      if (b) Object.assign(b, spot)
    }
    this.place()
  }
  override get comparable(): boolean {
    return this.at > 0
  }
  override compare(on: boolean): void {
    this.compares = on && this.at > 0
    this.ghosts()
  }
  /** What stood somewhere else before is seen there, struck out. */
  private ghosts(): void {
    for (const old of this.lay.querySelectorAll('.self-ghost')) old.remove()
    if (!this.compares) return
    for (const was of this.versions[this.at - 1]?.is ?? []) {
      const b = this.one(was.id)
      if (!b || (was.day === b.day && was.from === b.from)) continue
      const ghost = make('div', { class: 'self-ghost' }, `${b.name}, ${clock(was.from)}`)
      this.spot(ghost, { ...was, len: b.len })
      this.lay.prepend(ghost)
    }
  }
  override get how(): string | null {
    return this.isLast && !this.compares ? 'Drag anything to move it.' : null
  }

  protected override text(): string {
    const day = (name: string, i: number) => {
      const blocks = this.all.filter((b) => b.day === i).toSorted((a, b) => a.from - b.from)
      return [name, ...blocks.map((b) => `  ${clock(b.from)}  ${b.name}${b.sure ? '' : ' (not checked)'}`)].join('\n')
    }
    return this.days.map(day).join('\n\n')
  }
}
