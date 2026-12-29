// What a piece of the board's is going to be, on its sheet until the thing itself is there (live-board-card.ts): its name, what it is for, and each part of
// it as it is known. While the page is written she goes from one part to the next, and what she was at comes to life. Of what is read for something it is
// each page she opened, one under the other.
import { calm } from '../src/features/home/moves.ts'
import { make } from '../src/next/self/things/thing.ts'
import type { Point } from '../src/next/self/types.ts'
import { on } from './live-board-hand.ts'
import { nameOf } from './live-board-says.ts'
import { asSaid, readsOf } from './live-draft-says.ts'
import type { Control, Piece } from './live-board-types.ts'

interface Row {
  is: Control['kind'] | 'screen' | null
  name: string
  more: string
}
/** What it can be used by, in a few words. */
function rangeOf({ kind, min, max, unit = '', options = [] }: Control): string {
  if (kind === 'value') return `${String(min ?? '')} to ${String(max ?? '')} ${unit}`.trim()
  return kind === 'choice' ? options.join(', ') : ''
}
function rowsOf({ lines, flow }: Piece, read: readonly string[]): readonly Row[] {
  const controls = (flow?.controls ?? []).filter((one) => one !== undefined)
  const states = (flow?.states ?? []).filter((one) => one !== undefined)
  return [
    ...lines.map(({ text }) => ({ is: null, name: text, more: '' })),
    ...controls.map((one) => ({ is: one.kind, name: one.name, more: rangeOf(one) })),
    ...(controls.length > 0 ? [] : states.map(({ name }) => ({ is: 'screen' as const, name, more: '' }))),
    ...read.map((name) => ({ is: null, name, more: '' })),
  ]
}
/** Where the words of it end, on the page. */
function endOf(el: Element): Point | null {
  if (el.textContent === '' || el.getBoundingClientRect().width === 0) return null
  const range = document.createRange()
  range.selectNodeContents(el)
  const end = [...range.getClientRects()].at(-1)
  return end ? { x: end.right + 22, y: end.top + end.height / 2 } : null
}

/** So many times a second some letters more are written. */
const [LETTERS, AT_ONCE] = [26, 2]

export class Plan {
  readonly el = make('div', { class: 'live-made-plan' })
  private readonly title = make('h2', {})
  private readonly goal = make('p', { class: 'self-sub' })
  private readonly list = make('ol', {})
  private readonly read: string[] = []
  private isWritten = false
  /** What its name and what it is for are to be; she writes them, a letter at a time. */
  private words: readonly [string, string] = ['', '']
  constructor() {
    this.el.append(this.title, this.goal, this.list)
  }
  sees(p: Piece): void {
    const reading = p.reading ? asSaid(p.reading) : null
    if (reading !== null && reading !== this.read.at(-1)) this.read.push(reading)
    this.el.toggleAttribute('data-reads', p.kind === 'report')
    this.words = [nameOf(p), p.flow?.goal ?? '']
    if (this.goal.hidden !== (this.words[1] === '')) this.goal.hidden = this.words[1] === ''
    const rows = rowsOf(p, p.kind === 'report' ? readsOf(this.read) : [])
    this.list.style.setProperty('--many', String(rows.length))
    for (const [i, row] of rows.entries()) this.row(i, row)
    for (const el of [...this.list.children].slice(rows.length)) el.remove()
  }
  /** What is there already stays as it is; only what is new comes. */
  private row(i: number, { is, name, more }: Row): void {
    const there = this.list.children[i]
    const key = JSON.stringify([is, name, more])
    if (there instanceof HTMLElement && there.dataset['key'] === key) return
    const drawn = is === null ? null : make('i', { 'data-is': is, 'aria-hidden': 'true' })
    drawn?.style.setProperty('--nth', String(i))
    const words = make('div', {}, make('strong', {}, name), more === '' ? null : make('span', {}, more))
    const el = make('li', { 'data-key': key, 'data-new': !there }, drawn, words)
    if (there) there.replaceWith(el)
    else this.list.append(el)
  }
  /** So much of the page is written: she is at that part of it, and those before are done. Null while nothing is written yet. */
  goes(share: number | null): void {
    this.isWritten = share !== null
    const all = [...this.list.children]
    const at = share === null ? -1 : Math.min(all.length - 1, Math.floor(share * all.length))
    for (const [i, el] of all.entries()) {
      el.toggleAttribute('data-done', i < at)
      el.toggleAttribute('data-now', i === at)
    }
  }
  /** She is at the end of what she writes; what was another before is written over. */
  private pen = 0
  draw(dt: number): void {
    this.pen = Math.min(1, this.pen + dt * (calm() ? 1000 : LETTERS))
    if (this.pen < 1) return
    this.pen = 0
    for (const [i, el] of [this.title, this.goal].entries()) {
      const [is, was] = [this.words[i] ?? '', el.textContent]
      if (was === is) continue
      // From where it is another on, a few letters at once: it is read as fast as it comes.
      const same = is.startsWith(was) ? was.length : 0
      el.textContent = calm() ? is : is.slice(0, same + AT_ONCE)
      return
    }
  }
  private get isStill(): boolean {
    return this.title.textContent === this.words[0] && this.goal.textContent === this.words[1]
  }
  /** Beside the part she is at; before it is written, at the end of what she put down last. */
  get place(): Point | null {
    const now = this.list.querySelector('[data-now] i')
    if (this.isWritten && now) {
      const r = now.getBoundingClientRect()
      return on(this.el, { x: 0, y: 0 }) && { x: r.left + 2, y: r.bottom - 2 }
    }
    // All she knows of it stands there: she thinks, going round over what is still empty.
    if (this.isStill && this.list.childElementCount === 0) {
      const t = performance.now() / 1000
      return on(this.el, { x: 0.5 + Math.sin(t * 0.7) * 0.24, y: 0.58 + Math.sin(t * 1.4) * 0.14 })
    }
    const last = this.list.lastElementChild ?? (this.goal.textContent === '' ? this.title : this.goal)
    return on(this.el, { x: 0, y: 0 }) && endOf(last.querySelector('strong') ?? last)
  }
}
