// Something she built that works (docs/plans/one-table.md): what it shows, and under it what it is used by. The same controls are used by hand
// and by Sophia, who goes to the one she means and moves it there; so what she does is seen, and can be done again. Each change that was asked
// for is a version of it. What it can be used by is said as the plan of a prototype says it: a value, a choice, or something to do.
import type { Space } from '../types.ts'
import type { Figure } from './figure.ts'
import { make, Sheet, type About } from './thing.ts'
import './table.css'

interface Named {
  id: string
  name: string
}
export interface ValueControl extends Named {
  kind: 'value'
  min: number
  max: number
  step: number
  start: number
  says: (value: number) => string
}
export interface ChoiceControl extends Named {
  kind: 'choice'
  options: readonly number[]
  start: number
}
export interface DoControl extends Named {
  kind: 'do'
  /** While it goes on, the same press ends it. */
  ends?: string
}
export type Control = ValueControl | ChoiceControl | DoControl
/** How it is set, and what it is made of. */
export interface WorksIs {
  values: Readonly<Record<string, number>>
  finish: string
}
export interface WorksContent extends About {
  figure: Figure
  controls: readonly Control[]
  finish: string
  /** It is set to that, by whoever: the figure does it. */
  onValue: (id: string, value: number) => void
  onDo: (id: string) => void
  onFinish: (finish: string) => void
}
const WIDE = 760

export class Works extends Sheet<WorksIs> {
  readonly keepsShape = true
  readonly figure: Figure
  readonly picture: HTMLElement
  private readonly content: WorksContent
  private readonly row = make('div', { class: 'self-controls' })
  private readonly els = new Map<string, HTMLElement>()
  private readonly values: Record<string, number> = {}
  private finish: string

  constructor(space: Space, content: WorksContent) {
    const { figure, controls, finish, onValue: _v, onDo: _d, onFinish: _f, ...about } = content
    super(space, about, 'self-works', WIDE)
    this.content = content
    this.figure = figure
    this.finish = finish
    this.picture = make('div', { class: 'self-figure' }, figure.el)
    this.row.append(...controls.map((one) => this.control(one)))
    this.el.append(this.picture, this.row)
  }

  /* ── What it is used by ── */
  private control(is: Control): HTMLElement {
    if (is.kind === 'do') return this.does(is)
    this.values[is.id] = is.start
    return is.kind === 'value' ? this.value(is) : this.choice(is)
  }
  private does({ id, name }: DoControl): HTMLElement {
    const button = make('button', { type: 'button', 'data-c': id, class: 'self-does' }, name)
    button.addEventListener('click', () => this.content.onDo(id))
    this.els.set(id, button)
    return button
  }
  private value({ id, name, min, max, step, start, says }: ValueControl): HTMLElement {
    const input = make('input', { type: 'range', min, max, step, value: start, 'aria-label': name })
    const now = make('output', {}, says(start))
    input.addEventListener('input', () => this.uses(id, Number(input.value)))
    this.els.set(id, input)
    this.sets.set(id, (value) => {
      input.value = String(value)
      input.style.setProperty('--v', String((value - min) / (max - min)))
      now.textContent = says(value)
    })
    this.sets.get(id)?.(start)
    return make('div', { class: 'self-value', 'data-c': id }, make('div', {}, make('span', {}, name), now), input)
  }
  private choice({ id, name, options, start }: ChoiceControl): HTMLElement {
    const buttons = options.map((value) => {
      const button = make('button', { type: 'button', 'data-is': value }, String(value))
      button.addEventListener('click', () => {
        if (this.amount(id) === value) return
        this.uses(id, value)
        // It is another toy by that, and not only used: the one before is kept.
        this.keep('you', `${String(value)} ${name.toLowerCase()}`)
      })
      return button
    })
    const all = make('div', { role: 'group', 'aria-label': name }, ...buttons)
    this.els.set(id, all)
    this.sets.set(id, (value) => {
      for (const button of buttons) button.ariaPressed = String(Number(button.dataset['is']) === value)
    })
    this.sets.get(id)?.(start)
    return make('div', { class: 'self-choice', 'data-c': id }, make('span', {}, name), all)
  }
  private readonly sets = new Map<string, (value: number) => void>()
  /** Set to that, by hand or by her, and it does so at once. */
  uses(id: string, value: number): void {
    this.values[id] = value
    this.sets.get(id)?.(value)
    this.content.onValue(id, value)
  }
  amount(id: string): number {
    return this.values[id] ?? 0
  }
  /** What goes on is ended by the same press. */
  going(id: string, on: boolean): void {
    const is = this.content.controls.find((one) => one.id === id)
    const el = this.els.get(id)
    if (is?.kind !== 'do' || !el) return
    el.textContent = on ? (is.ends ?? is.name) : is.name
  }
  /** Where that one is moved, on the page: the knob of a value, the way of a choice that is meant, or the button. */
  knob(id: string, value = this.amount(id)): { x: number; y: number } | null {
    const el = this.els.get(id)
    const at = el?.matches('[role=group]') ? el.querySelector(`[data-is="${String(value)}"]`) : el
    const r = at?.getBoundingClientRect()
    if (!r || r.width === 0) return null
    const k = el instanceof HTMLInputElement ? Number(el.style.getPropertyValue('--v')) : 0.5
    return { x: r.left + 9 + (r.width - 18) * k, y: r.top + r.height / 2 }
  }
  element(id: string): HTMLElement | null {
    return this.els.get(id) ?? null
  }
  /** Its controls are there, once it works. */
  ready(on: boolean): void {
    this.el.toggleAttribute('data-made', on)
  }

  /* ── What it is made of, and its versions ── */
  isMadeOf(finish: string): void {
    this.finish = finish
    this.content.onFinish(finish)
  }
  protected snapshot(): WorksIs {
    return { values: { ...this.values }, finish: this.finish }
  }
  /** How fast it goes is no version of it, and is kept with the one it was set in: put away or looked back from, it is as it was left. */
  override show(at: number): void {
    const last = this.versions.at(-1)
    if (this.isLast && last) this.versions[this.at] = { ...last, is: this.snapshot() }
    super.show(at)
  }
  protected puts({ values, finish }: WorksIs): void {
    this.isMadeOf(finish)
    for (const [id, value] of Object.entries(values)) this.uses(id, value)
  }
  draw(dt: number): void {
    this.figure.draw?.(dt)
  }
  override get how(): string | null {
    return this.isLast ? 'Turn it by hand, too.' : null
  }
}
