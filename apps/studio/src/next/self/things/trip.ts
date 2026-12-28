// The way there (docs/plans/one-table.md): where one goes, by when one is where, and what the sky is like. One goes along it by hand, as one would: with a
// hand on the hour the picture is as it is by then, and under it is where one is. An hour that isn't right any more is put right here.
import type { Space } from '../types.ts'
import type { Figure } from './figure.ts'
import { skyOf, type SkyHour } from './sky.ts'
import { make, Sheet, type About } from './thing.ts'
import './away.css'

export interface Stop {
  /** Hours, as 17.7. */
  at: number
  name: string
  /** What one does from there on. */
  does?: string
}
export interface TripIs {
  title: string
  stops: readonly Stop[]
}
/** A name that stands on the picture, and where that is, 0…1. */
export interface Named {
  name: string
  at: () => { x: number; y: number }
}
export interface TripContent extends About, TripIs {
  figure: Figure
  names: readonly Named[]
  sky: { says: string; hours: readonly SkyHour[] }
  from: string
  /** The hour one looks at is that, 0…1 of the way: the picture is as it is then. */
  onHour: (k: number) => void
}
export const clockOf = (hour: number): string => {
  const all = Math.round(hour * 60)
  return `${String(Math.floor(all / 60))}:${String(all % 60).padStart(2, '0')}`
}
const STEP = 1 / 60

export class Trip extends Sheet<TripIs> {
  readonly keepsShape = true
  readonly figure: Figure
  readonly picture: HTMLElement
  private readonly content: TripContent
  private is: TripIs
  private readonly heading = make('h2')
  private readonly stops = make('ol', { class: 'self-stops' })
  private readonly range = make('input', {
    type: 'range',
    min: 0,
    max: 1,
    step: 0.001,
    value: 0,
    'aria-label': 'The hour',
  })
  private readonly hourSaid = make('output')
  private readonly names: readonly (Named & { el: HTMLElement })[]
  private readonly sky: HTMLElement

  constructor(space: Space, content: TripContent) {
    super(space, content, 'self-trip', 760)
    this.content = content
    this.figure = content.figure
    this.is = { title: content.title, stops: content.stops }
    this.names = content.names.map((one) => ({ ...one, el: make('span', { class: 'self-place' }, one.name) }))
    this.picture = make('div', { class: 'self-figure' }, content.figure.el, ...this.names.map(({ el }) => el))
    const { says, hours } = content.sky
    this.sky = make('div', { class: 'self-sky' }, make('p', {}, says), make('ol', {}, ...hours.map(skyOf)))
    this.range.addEventListener('input', () => this.isAt(Number(this.range.value)))
    const goes = make('label', { class: 'self-hour' }, this.hourSaid, this.range)
    this.el.append(
      this.picture,
      make(
        'div',
        { class: 'self-below' },
        this.heading,
        goes,
        this.stops,
        this.sky,
        make('p', { class: 'self-sub' }, content.from),
      ),
    )
    this.puts(this.is)
  }
  /* ── By when one is where ── */
  private get ends(): readonly [number, number] {
    const { stops } = this.is
    return [stops[0]?.at ?? 0, stops.at(-1)?.at ?? 1]
  }
  /** It is that hour, 0…1 of the way: by her, or by hand. */
  isAt(k: number): void {
    const [from, to] = this.ends
    const hour = from + (to - from) * k
    this.range.value = String(k)
    this.range.style.setProperty('--v', String(k))
    const nth = this.is.stops.findLastIndex(({ at }) => at <= hour + STEP / 2)
    const { name, does } = this.is.stops[nth] ?? { name: '' }
    this.hourSaid.textContent = `${clockOf(hour)}  ${does ?? name}`
    this.range.ariaValueText = this.hourSaid.textContent
    for (const [i, el] of [...this.stops.children].entries()) el.toggleAttribute('data-now', i === nth)
    this.content.onHour(k)
  }
  /** Another train, and all that comes of it: what was before stays a version. */
  becomes(is: Partial<TripIs>): void {
    const k = Number(this.range.value)
    this.puts({ ...this.is, ...is })
    this.isAt(k)
  }
  comes(what: 'stops' | 'sky'): void {
    ;(what === 'sky' ? this.sky : this.stops).toggleAttribute('data-on', true)
  }
  piece(what: 'hour' | 'stops' | 'sky'): HTMLElement {
    return { hour: this.range, stops: this.stops, sky: this.sky }[what]
  }
  protected snapshot(): TripIs {
    return this.is
  }
  protected puts(is: TripIs): void {
    this.is = is
    this.heading.textContent = is.title
    this.stops.replaceChildren(
      ...is.stops.map(({ at, name }) => make('li', {}, make('b', {}, clockOf(at)), make('span', {}, name))),
    )
    this.isAt(Number(this.range.value))
  }
  draw(dt: number): void {
    this.figure.draw?.(dt)
    for (const { el, at } of this.names) {
      const { x, y } = at()
      el.style.setProperty('--x', `${(x * 100).toFixed(2)}%`)
      el.style.top = `${(y * 100).toFixed(2)}%`
    }
  }
  protected override text(): string {
    return [
      this.is.title,
      ...this.is.stops.map(({ at, name }) => `${clockOf(at)} ${name}`),
      this.content.sky.says,
    ].join('\n')
  }
  override get how(): string | null {
    return 'Drag the hour to go along.'
  }
}
