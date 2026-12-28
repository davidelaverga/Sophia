// A map that needs no key (land/relief.ts): the way there over the real ground, with the names of its places on it. It stands on the card of a way
// (live-route-card.ts) and on that of a day away (live-trip-map.ts), wherever Google's can't.
import { make } from '../src/next/self/things/thing.ts'
import { Relief, type Peg, type Relieved, type Spot } from './land/relief.ts'
import { ask } from './live-ask.ts'
import type { Facts, WayAsked } from './live-route-rules.ts'

export interface Named {
  is: Peg
  /** What stands by it; of those that only could be, its number. */
  name: string
}
export interface GroundAsked {
  way?: WayAsked
  line?: string
  marks?: readonly { lat: number; lng: number }[]
}
/** The names keep off the edge of it. */
const EDGE = 0.09

export class WoodMap {
  readonly el = make('div', { class: 'live-ground' })
  private readonly relief: Relief
  private readonly names: readonly (readonly [HTMLElement, Spot])[]
  private isUp = false
  constructor(ground: Relieved, says: string, named: readonly Named[], by: 'car' | 'foot' = 'car') {
    this.relief = new Relief(ground, says, { by, pegs: named.map(({ is }) => is) })
    this.names = ground.marks.map((at, i) => [make('b', { 'data-is': named[i]?.is }, named[i]?.name ?? ''), at])
    this.el.append(this.relief.el, ...this.names.map(([el]) => el))
  }
  draw(dt: number): void {
    if (!this.el.isConnected) return
    if (!this.isUp) this.comes()
    this.relief.draw(dt)
    for (const [el, at] of this.names) {
      const { x, y } = this.relief.placeOf(at)
      el.style.left = `${String(Math.min(1 - EDGE, Math.max(EDGE, x)) * 100)}%`
      el.style.top = `${String(Math.min(0.84, y) * 100)}%`
    }
  }
  private comes(): void {
    this.isUp = true
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) this.relief.stands()
    else this.relief.comes()
  }
}
const link = (name: string, href: string): HTMLElement =>
  make('a', { href, target: '_blank', rel: 'noreferrer noopener' }, name)
/** Both are given to everyone, and it is said whose they are. */
export function whoseGround(): HTMLElement {
  return make(
    'small',
    { class: 'live-ground-whose' },
    link('© OpenStreetMap', 'https://www.openstreetmap.org/copyright'),
    ', ',
    link('Terrain Tiles', 'https://registry.opendata.aws/terrain-tiles/'),
  )
}
/** The ground for that, and how long the way is where it had to be reckoned; nothing where it did not come. */
export const groundOf = (asked: GroundAsked): Promise<{ ground: Relieved | null; facts: Facts | null }> =>
  ask('relief', asked).catch(() => ({ ground: null, facts: null }))
