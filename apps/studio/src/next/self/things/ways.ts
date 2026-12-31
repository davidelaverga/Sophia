// The ways something could look (docs/plans/one-table.md): each a picture with its name, painted as she speaks of it; the one that is spoken of is
// the large one. One is taken, and all of them are kept, with the one that was taken marked: another can be taken later.
import { bare } from '../bare.ts'
import type { Space, Thing } from '../types.ts'
import type { Figure } from './figure.ts'
import type { WaysIs } from './record.ts'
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

type Way = WaysIs['ways'][number]
export interface WaysContent extends About {
  is: WaysIs
  /** What is seen of one, where it is more than a picture: a drawing that moves. */
  figure?: (id: string) => Figure | null
  takes: (id: string) => void
}
/** As much has room under a picture on a phone. */
const SHORT = 24
export class Ways extends Sheet<WaysIs> {
  private is: WaysIs
  private readonly content: WaysContent
  private readonly all = make('div', { class: 'self-in' })
  private figures: readonly Figure[] = []

  constructor(space: Space, content: WaysContent) {
    super(space, content, 'self-ways-made', 720)
    this.content = content
    this.is = content.is
    this.el.append(this.all)
    this.lays()
  }
  private lays(): void {
    const { ways } = this.is
    const each = ways.map((one) => [one, this.content.figure?.(one.id) ?? null] as const)
    this.figures = each.flatMap(([, figure]) => (figure ? [figure] : []))
    this.all.style.setProperty('--many', String(Math.min(3, ways.length)))
    this.all.toggleAttribute(
      'data-said',
      ways.some(({ says }) => says.length > SHORT),
    )
    this.all.replaceChildren(...each.map(([one, figure]) => this.way(one, figure)))
    this.marks()
  }
  private way({ id, name, says, picture, failed }: Way, figure: Figure | null): HTMLElement {
    const painted = picture && make('img', { src: picture.url, alt: '', decoding: 'async', draggable: 'false' })
    const seen = figure?.el ?? painted
    const isThere = seen !== null
    const isWaited = !isThere && failed === null
    const on = make('div', { class: 'self-figure', 'data-waits': isWaited }, seen)
    const button = make('button', { type: 'button', 'data-way': id, disabled: !isThere }, on)
    if (isWaited) button.ariaBusy = 'true'
    // What couldn't be painted says why, in place of what it would have been.
    button.append(make('strong', {}, name), make('span', { 'data-no': failed !== null }, failed ?? says))
    button.addEventListener('click', () => this.content.takes(id))
    return button
  }
  /** That one is what it was made from. */
  takes(id: string | null): void {
    this.is = { ...this.is, taken: id }
    this.marks()
    this.told()
  }
  private marks(): void {
    for (const el of this.all.children)
      if (el instanceof HTMLElement) el.ariaPressed = String(el.dataset['way'] === this.is.taken)
  }
  protected snapshot(): WaysIs {
    return this.is
  }
  protected puts(is: WaysIs): void {
    const isSame = JSON.stringify(is.ways) === JSON.stringify(this.is.ways)
    this.is = is
    if (isSame) return this.marks()
    this.lays()
    this.space.sized()
  }
  draw(dt: number): void {
    for (const figure of this.figures) figure.draw?.(dt)
  }
  protected override text(): string {
    const { ways, taken } = this.is
    return ways.map(({ id, name, says }) => `${name}: ${says}${id === taken ? ' (taken)' : ''}`).join('\n')
  }
  override get how(): string | null {
    const { ways, taken } = this.is
    const isOne = ways.filter(({ picture }) => picture !== null).length === 1
    if (taken !== null) return isOne ? null : 'Press another one to have it made that way.'
    if (isOne) return 'Press it to have it built.'
    return ways.some(({ picture }) => picture !== null) ? 'Press the one you want built.' : null
  }
}
