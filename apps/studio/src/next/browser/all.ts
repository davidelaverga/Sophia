// All of the pages at once: what each group of them is for, written by it, and over them what there is in a line, with what one may want to do about that. Where each page goes
// is places.ts.
import { pages, saysAll, type Stayed } from './rest.ts'
import type { Point } from './places.ts'
import { make } from './el.ts'

export interface Ways {
  sleeps: () => void
  shuts: () => void
  back: () => void
}
export interface AllNow {
  all: readonly Stayed[]
  heads: readonly (Point & { says: string })[]
  /** How many could go to sleep, and how many were closed at once and can be brought back. */
  idle: number
  closed: number
}
const way = (says: string, does: () => void): HTMLButtonElement => {
  const button = make('button', { type: 'button', class: 'br-way' }, says)
  button.addEventListener('click', does)
  return button
}
export class All {
  readonly el = make('div', { class: 'br-all' })
  private readonly text = make('p', { role: 'status' })
  private readonly ways = make('div', { class: 'br-ways' })
  private readonly names = new Map<string, HTMLElement>()
  private readonly does: Ways
  private was = ''
  constructor(does: Ways) {
    this.does = does
    this.el.append(make('div', { class: 'br-sum' }, this.text, this.ways))
  }
  tells({ all, heads, idle, closed }: AllNow): void {
    const says = saysAll(all)
    if (this.text.textContent !== says) this.text.textContent = says
    this.offers(idle, all.filter(({ is }) => is.asleep).length, closed)
    for (const [name, el] of this.names) {
      if (heads.some((one) => one.says === name)) continue
      el.remove()
      this.names.delete(name)
    }
    for (const { says: name, x, y } of heads) {
      const el = this.names.get(name) ?? make('h2', {}, name)
      if (!this.names.has(name)) this.el.append(el)
      this.names.set(name, el)
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    }
  }
  /** Only what there is something for; and it isn't put there anew under a finger. */
  private offers(idle: number, asleep: number, closed: number): void {
    const is = [idle, asleep, closed].join(' ')
    if (is === this.was) return
    this.was = is
    this.ways.replaceChildren(
      ...(idle > 0
        ? [way(idle === 1 ? 'Let the other one sleep' : `Let the other ${String(idle)} sleep`, this.does.sleeps)]
        : []),
      ...(asleep > 1 ? [way(`Close the ${String(asleep)} asleep`, this.does.shuts)] : []),
      ...(closed > 0 ? [way(`Bring back ${pages(closed)}`, this.does.back)] : []),
    )
  }
}
