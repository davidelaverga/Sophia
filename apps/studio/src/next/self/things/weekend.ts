// A weekend Sophia plans, moved about by hand: what is taken goes with the hand and the rest of its day makes way for it already; where it
// can't go, that is seen before it is let go, and said with why. With the keyboard the arrows do the same, half an hour or a day each.
import type { Space, Who } from '../types.ts'
import { make, Sheet, type About } from './thing.ts'
import { clock, dayName, fits, within, type Block, type Hours, type Move, type Plan } from './weekend-plan.ts'

export type BlockContent = Omit<Block, 'sure'> & {
  note?: string
  /** What it is on: a day out, or one there is little of. */
  tint?: 'mint' | 'cream'
}
export interface WeekendContent extends About {
  /** Where, with whom and when. */
  of: string
  days: readonly string[]
  hours: Hours
  blocks: readonly BlockContent[]
}
/** Where each stood. */
export type Spot = Pick<Block, 'id' | 'day' | 'from' | 'sure'>

const WIDE = 760
/** How tall an hour is: by a finger, or by a pointer. */
const hourTall = () => (window.innerWidth < 720 ? 39 : 30)
const HEAD = 30
/** What is said of one besides its name and its hour has room only in one as tall as this. */
const ROOM = 60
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
  private readonly days: readonly string[]
  private readonly hours: Hours
  private readonly all: Block[]
  private readonly tall = hourTall()
  private readonly els = new Map<string, HTMLElement>()
  private readonly there = new Set<string>()
  private readonly lay = make('div', { class: 'self-blocks' })

  constructor(space: Space, content: WeekendContent) {
    super(space, content, 'self-weekend', WIDE)
    this.days = content.days
    this.hours = content.hours
    this.all = content.blocks.map(({ note: _note, tint: _tint, ...b }) => ({ ...b, sure: b.kind !== 'train' }))
    const days = content.days.map((day) => make('div', { class: 'self-day' }, make('h3', {}, day)))
    const grid = make('div', { class: 'self-days' }, ...days, this.lay)
    grid.style.height = `${String((this.hours.to - this.hours.from) * this.tall + HEAD)}px`
    for (const b of content.blocks) this.els.set(b.id, this.block(b))
    this.lay.append(...this.els.values())
    const words = [make('h2', {}, content.name), make('p', { class: 'self-sub' }, content.of)]
    this.el.append(make('div', { class: 'self-in' }, ...words, grid))
    this.place()
  }
  private block({ id, name, kind, note, tint }: BlockContent): HTMLElement {
    const words = [make('strong', {}, name), make('span', { class: 'self-when' }), note ? make('em', {}, note) : null]
    const is = { class: 'self-block', 'data-b': id, 'data-kind': kind, 'data-tint': tint }
    // What is free is nobody's to move: it is the room that is left.
    if (kind === 'free') return make('div', is, ...words)
    const el = make('button', { type: 'button', ...is }, ...words)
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

  /** Everything there is in it, and where. */
  get blocks(): readonly Readonly<Block>[] {
    return this.all
  }
  private one(id: string): Block | undefined {
    return this.all.find((b) => b.id === id)
  }
  private get plan(): Plan {
    return { days: this.days, hours: this.hours, blocks: this.all }
  }
  private get mayMove(): boolean {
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
  sets(id: string, is: Partial<Pick<Block, 'from' | 'sure'>>): void {
    const b = this.one(id)
    if (b) Object.assign(b, is)
    this.place()
  }

  /* ── Where each stands ── */
  private spot(el: HTMLElement, { day, from, len }: Pick<Block, 'day' | 'from' | 'len'>): void {
    el.style.left = `calc(${String(day)} * (100% + 12px) / ${String(this.days.length)})`
    el.style.width = `calc((100% - 24px) / ${String(this.days.length)} - 8px)`
    el.style.top = this.topOf(from)
    el.style.height = `${String(len * this.tall - 3)}px`
  }
  private topOf(from: number): string {
    return `${String((from - this.hours.from) * this.tall)}px`
  }
  private says(id: string, when: string): void {
    const el = this.els.get(id)?.querySelector('.self-when')
    if (el) el.textContent = when
  }
  place(): void {
    for (const b of this.all) {
      const el = this.els.get(b.id)
      if (!el) continue
      this.spot(el, b)
      el.toggleAttribute('data-on', this.there.has(b.id))
      el.toggleAttribute('data-unsure', !b.sure)
      el.toggleAttribute('data-short', b.len * this.tall < ROOM)
      this.says(b.id, b.sure ? `${clock(b.from)} to ${clock(b.from + b.len)}` : `${clock(b.from)}, not checked`)
    }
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
      const day = b.day + Math.round(x / (this.lay.offsetWidth / this.days.length))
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
  /** While it is held the rest make way for it already; where it can't go, that is seen before it is let go. */
  private tries(to: Move): void {
    const is = fits(this.plan, to)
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
    const is = fits(this.plan, to)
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
