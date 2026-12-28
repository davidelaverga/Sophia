// The ways something could look (docs/plans/one-table.md): each a picture with its name, painted as she speaks of it; the one that is spoken of is
// the large one. One is taken, and all of them are kept, with the one that was taken marked: another can be taken later.
import { bare } from '../bare.ts'
import type { Space, Thing } from '../types.ts'
import type { Figure } from './figure.ts'
import { make, Sheet, type About } from './thing.ts'
import './table.css'

export interface WayContent {
  id: string
  name: string
  says: string
  figure: Figure
}
/** One of them, while they are asked: it is chosen by its button, by its name, or pressed itself. */
export function wayOf(id: string, { name, says, figure }: WayContent): Thing {
  const picture = make('div', { class: 'self-figure' }, figure.el)
  const el = make('article', { class: 'self-thing self-made self-way self-sample' }, picture)
  el.append(make('p', {}, make('strong', {}, name), make('span', {}, says)))
  el.ariaHidden = 'true'
  const draw = (dt: number) => figure.draw?.(dt)
  return { ...bare({ id, name, el, wide: 440, made: new Date() }), draw }
}

export interface WaysContent extends About {
  ways: readonly WayContent[]
  takes: (id: string) => void
}
export class Ways extends Sheet<string> {
  private readonly ways: readonly WayContent[]
  private taken = ''
  private readonly all: HTMLElement

  constructor(space: Space, { ways, takes, ...about }: WaysContent) {
    super(space, about, 'self-ways-made', 720)
    this.ways = ways
    this.all = make('div', { class: 'self-in' })
    for (const { id, name, says, figure } of ways) {
      const button = make(
        'button',
        { type: 'button', 'data-way': id },
        make('div', { class: 'self-figure' }, figure.el),
      )
      button.append(make('strong', {}, name), make('span', {}, says))
      button.addEventListener('click', () => takes(id))
      this.all.append(button)
    }
    this.el.append(this.all)
  }
  /** That one is what it was made from. */
  takes(id: string): void {
    this.taken = id
    for (const el of this.all.children) if (el instanceof HTMLElement) el.ariaPressed = String(el.dataset['way'] === id)
  }
  protected snapshot(): string {
    return this.taken
  }
  protected puts(id: string): void {
    this.takes(id)
  }
  draw(dt: number): void {
    for (const { figure } of this.ways) figure.draw?.(dt)
  }
  protected override text(): string {
    return this.ways.map(({ id, name, says }) => `${name}: ${says}${id === this.taken ? ' (taken)' : ''}`).join('\n')
  }
  override get how(): string | null {
    return 'Press another one to have it made that way.'
  }
}
