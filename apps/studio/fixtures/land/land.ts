// The way there, as something one can look at (table-away.ts): the ground cut out of wood, a leaf over another, with the way laid into it, and what one goes
// by on it. The leaves come up, the way is laid as it is spoken of, and one goes along it by hand. It snows on the pass, and it gets dark.
import { Spring } from '../../src/next/self/spring.ts'
import type { Figure } from '../../src/next/self/things/figure.ts'
import { NO_COATS, rgb, type Rgb } from '../gears/finish.ts'
import { board, plate, type Mesh } from '../gears/mesh.ts'
import type { Made, Scene, Solid } from '../gears/painter.ts'
import { Picture } from '../gears/picture.ts'
import type { Point2 } from '../gears/shape.ts'
import { smooth } from '../gears/stands.ts'
import { highAt, HOME, LEAVES, longOf, onWay, PASS, RIVER, THERE, THICK, TREES, type WayId } from './ground.ts'

const BASE = 0.2
const made = (colour: string, more: Partial<Made> & { dark?: string } = {}): Made => {
  const { dark = colour, ...others } = more
  const plain = { grain: 1, wood: 0, gloss: 0.06, clear: 0, flat: 0, ...NO_COATS }
  return { colour: rgb(colour), deep: rgb(dark), ...plain, ...others }
}
const wood = (colour: string, dark: string, grain: number): Made => made(colour, { dark, grain, wood: 1, gloss: 0.1 })
const GROUND = wood('#e6c496', '#cda06a', 0.62)
const HILLS = [wood('#d3a672', '#b98a55', 0.9), wood('#b98253', '#9a663c', 1), wood('#9c6a45', '#7d5132', 1.1)]
const SNOW = made('#f6f3ee')
const WATER = made('#7fb2d6', { gloss: 0.7 })
const TREE = made('#7c9a6c')
const OF: Readonly<Record<WayId, Made>> = { train: made('#d8432f'), car: made('#3f4b63'), bus: made('#e8a52c') }
const HERE = made('#d8432f', { gloss: 0.4 })

const tile = (key: string, wide: number, tall: number, r: number): Mesh => ({
  key,
  points: () => plate(board(wide, tall, r)),
})
const DASH = tile('dash', 0.2, 0.1, 0.045)
const CAR = tile('car', 0.38, 0.2, 0.08)
const BUS = tile('bus', 0.62, 0.21, 0.07)
const EACH = 0.29
const FLAKES = 34
const LONG_NIGHT: Rgb = [0.09, 0.12, 0.24]

export class Land implements Figure {
  /** How far its hills are up, how much of the way is laid, and where one is on it; 0…1. */
  readonly up = new Spring(1, 20, 8)
  readonly laid = new Spring(1, 9, 6)
  readonly on = new Spring(0, 60, 15)
  readonly snows = new Spring(0, 12, 7)
  readonly dark = new Spring(0, 14, 7.5)
  way: WayId
  /** On its way by itself: how far, in how many seconds, and what is done once it is there. */
  private trip: { k: number; seconds: number; there: () => void } | null = null
  private readonly picture: Picture
  private t = 0
  constructor(way: WayId, says: string) {
    this.way = way
    this.picture = new Picture(says)
  }
  get el(): HTMLCanvasElement {
    return this.picture.el
  }
  /** It sets out, and is there after so long: over the snow more slowly. */
  leaves(seconds: number, there: () => void = () => undefined): void {
    this.on.at(0.001)
    this.trip = { k: 0.001, seconds, there }
  }
  private travels(dt: number): void {
    const { trip } = this
    if (!trip) return
    const inSnow = this.snows.x > 0.3 && Math.abs(trip.k - 0.5) < 0.16
    trip.k = Math.min(1, trip.k + (dt / trip.seconds) * (inSnow ? 0.45 : 1))
    this.on.at(trip.k)
    if (trip.k < 1) return
    this.trip = null
    trip.there()
  }
  draw(dt: number): void {
    this.travels(dt)
    this.t += this.snows.x > 0.01 ? dt : 0
    for (const one of [this.up, this.laid, this.on, this.snows, this.dark]) one.step(dt)
    this.picture.shows((ratio) => this.scene(ratio))
  }
  private scene(ratio: number): Scene {
    const night = Math.max(0, Math.min(1, this.dark.x)) * 0.62
    const by = ({ colour, deep, ...is }: Made): Made => ({
      ...is,
      colour: inDark(colour, night),
      deep: inDark(deep, night),
    })
    const all = [...this.ground(), ...this.marks(), ...this.goes(), ...this.flakes()]
    return {
      eye: { tilt: 0, wide: Math.min(8.9, 5.42 * ratio), x: 0, y: 0 },
      solids: all.map((one) => ({ ...one, made: by(one.made) })),
      shadow: 0,
    }
  }
  private ground(): readonly Solid[] {
    const flat = { x: 0, y: 0, turn: 0, scale: 1, lit: 0, there: 1 }
    const leaves = LEAVES.map(({ x, y, nth, mesh }): Solid => {
      const come = smooth(this.up.x * 1.6 - nth * 0.2)
      const is = nth === 3 ? SNOW : (HILLS[Math.min(nth, 2)] ?? GROUND)
      const over = BASE + nth * THICK + (1 - come) * 0.9
      return { what: 'mesh', mesh, x, y, turn: 0, scale: 1, lit: 0, there: come, tall: THICK, over, made: is }
    })
    const trees = TREES.map(({ x, y, r }): Solid => {
      const come = smooth(this.up.x * 1.8 - 0.8)
      return {
        what: 'peg',
        x,
        y,
        turn: 0,
        scale: r * come,
        tall: 0.3,
        over: BASE + highAt({ x, y }),
        there: come,
        lit: 0,
        made: TREE,
      }
    })
    return [
      { what: 'board', ...flat, tall: BASE, over: 0, made: GROUND },
      { what: 'mesh', mesh: RIVER, ...flat, tall: 0.02, over: BASE, made: WATER },
      ...leaves,
      ...trees,
    ]
  }
  /** The way, a piece at a time, as if it were laid into the wood; and where it begins and ends. */
  private marks(): readonly Solid[] {
    const many = Math.floor(longOf(this.way) / EACH)
    const dashes = Array.from({ length: many - 2 }, (_, i): Solid => {
      const k = (i + 1.5) / many
      const { x, y, turn } = onWay(this.way, k)
      const there = smooth((this.laid.x * 1.12 - k) / 0.08)
      const over = BASE + highAt({ x, y })
      return {
        what: 'mesh',
        mesh: DASH,
        x,
        y,
        turn,
        scale: 0.5 + 0.5 * there,
        tall: 0.035,
        over,
        there,
        lit: 0,
        made: OF[this.way],
      }
    })
    const end = (at: Point2, is: Made): Solid => {
      const over = BASE + highAt(at)
      return { what: 'peg', ...at, turn: 0, scale: 0.72, tall: 0.24, over, there: 1, lit: 0, made: is }
    }
    return [...dashes, end(HOME, SNOW), end(THERE, HERE)]
  }
  /** What one goes by: three carriages, one after the other; or a car, or a bus. */
  private goes(): readonly Solid[] {
    if (this.on.x <= 0.001) return []
    const step = 0.4 / longOf(this.way)
    const parts = this.way === 'train' ? [0, 1, 2] : [0]
    return parts.flatMap((nth): readonly Solid[] => {
      const k = this.on.x - nth * step
      if (k < 0) return []
      const at = onWay(this.way, k)
      const over = BASE + highAt(at) + 0.03
      const is = this.way === 'train' ? HERE : OF[this.way]
      const mesh = this.way === 'bus' ? BUS : CAR
      return [{ what: 'mesh', mesh, ...at, scale: 1, tall: 0.2, over, there: smooth(k / 0.03), lit: 0, made: is }]
    })
  }
  /** Over the pass, coming down and drifting. */
  private flakes(): readonly Solid[] {
    if (this.snows.x < 0.02) return []
    return Array.from({ length: FLAKES }, (_, i): Solid => {
      const [a, b] = [(i * 0.618) % 1, (i * 0.377 + 0.13) % 1]
      const down = (this.t * (0.24 + 0.1 * b) + a) % 1
      const x = PASS.x - 2 + a * 4.4 + Math.sin(this.t * 0.9 + i) * 0.12
      const y = PASS.y - 0.75 + b * 1.9 + (1 - down) * 0.35
      const there = this.snows.x * smooth(Math.min(down, 1 - down) * 5)
      return {
        what: 'dot',
        x,
        y,
        turn: 0,
        scale: 0.36 + 0.3 * b,
        tall: 0.02,
        over: 0.7 + (1 - down) * 1.5,
        there,
        lit: 0,
        made: SNOW,
      }
    })
  }
  /** On the page: where one is, one of its ends, or the pass. */
  at(what: 'here' | 'home' | 'there' | 'pass' | 'laid'): Point2 | null {
    const of = { home: HOME, there: THERE, pass: PASS } as const
    const on = what === 'here' ? onWay(this.way, this.on.x) : what === 'laid' ? onWay(this.way, this.laid.x) : of[what]
    return this.picture.at(on.x, on.y, BASE)
  }
  /** In the picture, 0…1: for a name to stand by it. */
  placeOf(what: 'home' | 'there'): Point2 {
    const { x, y } = what === 'home' ? HOME : THERE
    return this.picture.place(x, y, BASE)
  }
}
const inDark = ([r, g, b]: Rgb, k: number): Rgb => [
  r * (1 - k) + r * LONG_NIGHT[0] * k * 3,
  g * (1 - k) + g * LONG_NIGHT[1] * k * 3,
  b * (1 - k) + b * LONG_NIGHT[2] * k * 3.4,
]
