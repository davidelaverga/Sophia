// Some of a kind beside each other, to choose from (docs/plans/one-table.md): each with its picture, and all of them answer the same few questions on the
// same line, so that they are compared at a glance. One is taken with a press, or by its name; the others stay, for it may be another yet.
import type { Space } from '../types.ts'
import type { Figure } from './figure.ts'
import { make, Sheet, type About } from './thing.ts'
import './away.css'

export interface OptionContent {
  id: string
  name: string
  figure: Figure
  /** What it answers to each of the questions, in their order. */
  says: readonly string[]
}
export interface OptionsContent extends About {
  title: string
  asks: readonly string[]
  options: readonly OptionContent[]
  /** Where what is said of them is from. */
  from: string
  takes: (id: string) => void
  /** The pointer is over that one: it may show how it goes. */
  over?: (id: string) => void
}
export class Options extends Sheet<string> {
  private readonly content: OptionsContent
  private readonly all = make('div', { class: 'self-options' })
  private taken = ''

  constructor(space: Space, { options, asks, title, from, takes, over, ...about }: OptionsContent) {
    super(space, about, 'self-options-made', 980)
    this.content = { ...about, options, asks, title, from, takes, ...(over && { over }) }
    this.all.style.setProperty('--many', String(options.length))
    this.all.append(...options.map((one) => this.option(one)))
    this.el.append(
      make('div', { class: 'self-in' }, make('h2', {}, title), this.all, make('p', { class: 'self-sub' }, from)),
    )
  }
  private option({ id, name, figure, says }: OptionContent): HTMLElement {
    const { asks, takes } = this.content
    const button = make('button', { type: 'button', 'data-option': id, 'aria-pressed': 'false' })
    const lines = says.map((is, i) => make('div', {}, make('dt', {}, asks[i] ?? ''), make('dd', {}, is)))
    button.append(make('div', { class: 'self-figure' }, figure.el), make('strong', {}, name), make('dl', {}, ...lines))
    button.addEventListener('click', () => takes(id))
    // By a hand that only passes over it, and not by a finger that presses it.
    button.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && this.content.over?.(id))
    return button
  }
  one(id: string): HTMLElement | null {
    return this.all.querySelector<HTMLElement>(`[data-option="${CSS.escape(id)}"]`)
  }
  /** One of them is there, as she comes to it. */
  comes(id: string): void {
    this.one(id)?.toggleAttribute('data-on', true)
  }
  /** That one it is. */
  takes(id: string): void {
    this.taken = id
    for (const el of this.all.children) el.setAttribute('aria-pressed', String(el.getAttribute('data-option') === id))
  }
  protected snapshot(): string {
    return this.taken
  }
  protected puts(id: string): void {
    this.takes(id)
  }
  draw(dt: number): void {
    for (const { figure } of this.content.options) figure.draw?.(dt)
  }
  protected override text(): string {
    const { asks, options } = this.content
    const of = ({ name, says }: OptionContent) => `${name}: ${says.map((is, i) => `${asks[i] ?? ''} ${is}`).join('; ')}`
    return options.map((one) => `${of(one)}${one.id === this.taken ? ' (taken)' : ''}`).join('\n')
  }
  override get how(): string | null {
    return 'Press another one to go that way.'
  }
}
