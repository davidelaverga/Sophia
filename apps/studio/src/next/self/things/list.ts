// A list Sophia keeps with the person: ticked, and added to by either of them, and each time it is another version of it. What she changes she changes in its
// place: she goes to the line, takes it off, and those under it close up; or writes one more, and they make way.
import { calm } from '../../../features/home/moves.ts'
import type { Named, Point, Space, Where, Who } from '../types.ts'
import { changesOf } from './list-changes.ts'
import { closesUp, comesIn, goesOff, writes, WRITES } from './list-moves.ts'
import { make, Sheet, type About } from './thing.ts'

export interface Item {
  t: string
  done: boolean
}
export interface ChecklistContent extends About {
  /** Null while she writes it: then there is none of it yet. */
  items: readonly Item[] | null
  /** Where its first version came from. */
  what: string
}
interface Row {
  item: Item
  readonly el: HTMLLIElement
  readonly tick: HTMLButtonElement
  readonly words: HTMLSpanElement
}

const WIDE = 440
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))
/** She flies to a line; and goes on to the next once that one is all but done. */
const FLIES = 300
/** She is there before the line is: what she writes comes out from under her. */
const AHEAD = 180
/** All of a new list is written within so long, and one line of it takes no longer than that. */
const [ALL, EACH] = [2400, 260]
/** Reading down it she is so long at each line. */
const READS = 380

export class Checklist extends Sheet<readonly Item[]> {
  private all: readonly Item[]
  private rows: readonly Row[] = []
  private readonly list = make('ul')
  private readonly title: HTMLElement
  private readonly field = make('input', { placeholder: 'Add something', 'aria-label': 'Add something to the list' })
  /** Where she is on it. */
  private hers: Where | null = null
  /** Whatever she still does of a change before that one is done at once. */
  private turn = 0

  constructor(space: Space, content: ChecklistContent) {
    super(space, content, 'self-list', WIDE)
    this.all = content.items ?? []
    const { field } = this
    field.addEventListener('keydown', (e) => {
      const text = field.value.trim()
      if (e.key !== 'Enter' || text === '') return
      field.value = ''
      this.add(text, 'you')
    })
    this.title = make('h2', {}, content.name)
    this.el.append(make('div', { class: 'self-in' }, this.title, this.list, field))
    if (content.items === null) {
      this.el.toggleAttribute('data-writes', true)
      return
    }
    this.lays()
    // It was there before: nobody is told of its first version.
    this.versions.push({ by: 'sophia', what: content.what, is: this.all, when: this.made })
    this.at = 0
  }

  get items(): readonly Item[] {
    return this.all
  }
  add(text: string, by: Who): void {
    this.all = [...this.all, { t: text, done: false }]
    this.lays()
    this.rows.at(-1)?.el.toggleAttribute('data-fresh', true)
    this.keep(by, `${by === 'you' ? 'You' : 'Sophia'} added “${text}”`)
    this.space.sized()
  }
  private ticks(row: Row): void {
    const nth = this.rows.indexOf(row)
    this.all = this.all.map((item, i) => (i === nth ? { ...item, done: !item.done } : item))
    this.lays()
    const { item } = row
    this.keep('you', `${item.done ? 'You ticked' : 'You unticked'} “${item.t}”`)
  }

  /* ── Its lines ── */
  private row(item: Item): Row {
    const words = make('span', {}, item.t)
    const tick = make('button', { type: 'button', role: 'checkbox' }, make('i'), words)
    const row = { item, tick, words, el: make('li', {}, tick) }
    tick.addEventListener('click', () => this.ticks(row))
    this.says(row, item)
    return row
  }
  private says(row: Row, item: Item): void {
    row.item = item
    if (row.words.textContent !== item.t) row.words.textContent = item.t
    row.tick.setAttribute('aria-checked', String(item.done))
    row.el.toggleAttribute('data-done', item.done)
  }
  /** Each line as it has to be, the one that stays the same one. */
  private planned(): { rows: readonly Row[]; gone: readonly Row[]; came: readonly Row[] } {
    const was = this.rows
    const { from, gone } = changesOf(
      was.map(({ item }) => item.t),
      this.all.map(({ t }) => t),
    )
    const rows = this.all.map((item, i) => {
      const at = from[i]
      return (typeof at === 'number' ? was[at] : undefined) ?? this.row(item)
    })
    return { rows, gone: gone.flatMap((nth) => was[nth] ?? []), came: rows.filter((row) => !was.includes(row)) }
  }
  /** All of it as it is, at once. */
  private lays(): void {
    this.turn += 1
    this.hers = null
    const { rows } = this.planned()
    this.rows = rows
    for (const el of this.list.querySelectorAll('li')) if (!rows.some((row) => row.el === el)) el.remove()
    for (const [i, row] of rows.entries()) {
      this.says(row, this.all[i] ?? row.item)
      // One that is where it belongs is left alone: it keeps the keyboard, and whatever it is on its way to.
      if (this.list.children[i] !== row.el) this.list.insertBefore(row.el, this.list.children[i] ?? null)
    }
  }

  /* ── She is at it ── */
  get herAt(): Point | null {
    return this.hers?.() ?? null
  }
  /** While she thinks what of it has to be another, she reads down it; and before there is any, she is where it will begin. */
  reads(): void {
    const began = performance.now()
    this.hers = () => {
      const nth = Math.floor((performance.now() - began) / READS)
      const row = this.rows[nth % Math.max(1, this.rows.length)]
      return row ? beside(row.el) : this.empty()
    }
  }
  /** She is at it no more, and it is as it has to be. */
  rest(): void {
    if (this.hers) this.lays()
  }
  private empty(): Point | null {
    const r = this.list.getBoundingClientRect()
    if (r.width === 0) return null
    const t = performance.now() / 1000
    return {
      x: r.left + r.width * (0.34 + Math.sin(t * 0.9) * 0.24),
      y: r.top + r.height * (0.4 + Math.sin(t * 1.6) * 0.24),
    }
  }
  private on({ tick }: Row): void {
    const dot = tick.querySelector('i')
    this.hers = () => middleOf(dot)
  }
  private entitled(name: string): void {
    this.name = name
    this.el.setAttribute('aria-label', name)
    if (this.title.textContent === name) return
    this.title.textContent = name
    if (!calm()) void writes(this.title, 320)
  }
  /** All of it as it is now, put so by her: done once it is there. */
  async sets(items: readonly Item[], name: string, what: string): Promise<void> {
    const isNew = this.versions.length === 0
    this.all = items
    this.entitled(name)
    this.file = `${name}.txt`
    this.keep('sophia', what)
    const { gone, came, rows } = this.planned()
    if (!calm() && this.el.isConnected) {
      this.turn += 1
      const { turn } = this
      const goesOn = () => turn === this.turn
      if (isNew) await this.fills(rows, goesOn)
      else await this.changes({ gone, came, rows }, goesOn)
      if (!goesOn()) return
    }
    this.lays()
    this.el.toggleAttribute('data-writes', false)
    this.space.sized()
  }
  /** The first of it: line after line, and she is where each is written. */
  private async fills(rows: readonly Row[], goesOn: () => boolean): Promise<void> {
    this.rows = rows
    this.list.append(...rows.map(({ el }) => el))
    const each = Math.min(EACH, ALL / Math.max(1, rows.length))
    for (const [i, { el, words }] of rows.entries()) comesIn(el, words, AHEAD + i * each)
    for (const { words } of rows) {
      if (!goesOn()) return
      this.hers = () => endOf(words)
      await wait(each)
    }
    await wait(AHEAD + WRITES)
  }
  private async changes({ gone, came, rows }: ReturnType<Checklist['planned']>, goesOn: () => boolean): Promise<void> {
    let closes: Promise<void> | null = null
    for (const row of gone) {
      this.on(row)
      await wait(FLIES)
      if (!goesOn()) return
      await goesOff(row.tick)
      this.rows = this.rows.filter((one) => one !== row)
      closes = closesUp(row.el, this.list)
    }
    // From here on these are its lines, whichever of them is there already.
    this.rows = rows
    for (const [i, row] of rows.entries()) {
      if (!goesOn()) return
      const item = this.all[i] ?? row.item
      if (came.includes(row)) await this.brings(row, rows[i + 1])
      else if (row.item.t !== item.t || row.item.done !== item.done) await this.rewrites(row, item)
    }
    await closes
  }
  private async brings(row: Row, before: Row | undefined): Promise<void> {
    this.list.insertBefore(row.el, before?.el.parentElement === this.list ? before.el : null)
    this.on(row)
    comesIn(row.el, row.words, FLIES * 0.6)
    await wait(FLIES)
    this.hers = () => endOf(row.words)
    await wait(WRITES)
  }
  private async rewrites(row: Row, item: Item): Promise<void> {
    this.on(row)
    await wait(FLIES)
    const isOther = row.item.t !== item.t
    this.says(row, item)
    if (!isOther) return
    this.hers = () => endOf(row.words)
    await writes(row.words, WRITES)
  }

  /* ── What of it she speaks of ── */
  canName(): readonly Named[] {
    const first = this.rows.find(({ item }) => !item.done) ?? this.rows[0]
    return [
      ...this.rows.map(({ item, el }) => ({ says: item.t, at: () => beside(el) })),
      ...(first ? [{ says: 'tick', at: () => beside(first.el) }] : []),
      ...['missing', 'add'].map((says) => ({ says, at: () => beside(this.field, 34) })),
    ]
  }

  protected snapshot(): readonly Item[] {
    return this.all
  }
  protected puts(is: readonly Item[]): void {
    this.all = is
    this.lays()
  }
  protected override text(): string {
    return this.all.map(({ t, done }) => `${done ? '[x]' : '[ ]'} ${t}`).join('\n')
  }
}

const middleOf = (el: Element | null): Point | null => {
  const r = el?.getBoundingClientRect()
  return r && r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
}
/** By the beginning of a line, and on no letter of it. */
function beside(el: Element, dx = -4): Point | null {
  const r = el.getBoundingClientRect()
  return r.width > 0 ? { x: r.left + dx - 12, y: r.top + r.height / 2 } : null
}
/** A little on from where its words end so far: they are written there (list-moves.ts), and none of them is under her. */
const ON = 30
function endOf(words: HTMLElement): Point | null {
  const r = words.getBoundingClientRect()
  if (r.width === 0) return null
  const at = Number.parseFloat(getComputedStyle(words).getPropertyValue('--written')) || 0
  return { x: Math.min(r.right, r.left + r.width * at + ON) + 14, y: r.top + r.height / 2 }
}
