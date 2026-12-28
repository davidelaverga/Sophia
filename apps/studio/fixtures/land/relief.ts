// A way over the real ground, cut out of wood (live-route-card.ts): the sea where there is one, the hills a leaf over another at their real heights, and
// the way laid over them as it goes. It is the wooden map of the table (land.ts) with nothing of it made up: how high it is comes from the open terrain
// tiles, and the way from OpenStreetMap (live/relief.mjs).
import { Spring } from '../../src/next/self/spring.ts'
import type { Figure } from '../../src/next/self/things/figure.ts'
import type { Made, Scene, Solid } from '../gears/painter.ts'
import { Picture } from '../gears/picture.ts'
import { board, plate, type Mesh } from '../gears/mesh.ts'
import type { Point2 } from '../gears/shape.ts'
import { smooth } from '../gears/stands.ts'
import { highAt, leafAt, onTable, stepsOf, type Ground } from './cut.ts'
import { CAR, DASH, EACH, GROUND, HERE, HILLS, SNOW, WATER, WAY_MADE } from './woods.ts'

export interface Relieved {
  wide: number
  tall: number
  high: readonly number[]
  /** The way over it, 0…1 each way from the north-west; nothing where no way is known. */
  line: readonly Spot[]
  /** The places of it, as many as were asked for: the two ends of the way, or all that lie on a day. */
  marks: readonly Spot[]
}
export type Spot = readonly [number, number]
/** What a place is to that way: where one sets off, where one goes, or another that could be. */
export type Peg = 'from' | 'to' | 'other'
const SIZE: Point2 = { x: 9.35, y: 5.5 }
const BASE = 0.16
const THICK = 0.12
/** Higher than this it is white. */
const WHITE = 1900
const flat = { x: 0, y: 0, turn: 0, scale: 1, lit: 0 }
let many = 0

export class Relief implements Figure {
  /** How far its hills are up, how much of the way is laid, and where one is on it; 0…1. */
  readonly up = new Spring(0, 16, 8)
  readonly laid = new Spring(0, 5, 5)
  readonly on = new Spring(0, 1.6, 2.6)
  private readonly picture: Picture
  private readonly ground: Ground
  private readonly steps: readonly number[]
  private readonly leaves: readonly Mesh[]
  private readonly line: readonly Point2[]
  private readonly far: readonly number[]
  private readonly hasSea: boolean
  private readonly base: Mesh
  private readonly by: 'car' | 'foot'
  private readonly pegs: readonly (Point2 & { is: Peg })[]
  constructor(
    { line, marks, ...ground }: Relieved,
    says: string,
    { by, pegs }: { by: 'car' | 'foot'; pegs: readonly Peg[] },
  ) {
    this.by = by
    this.pegs = marks.map(([x, y], i) => ({ x, y, is: pegs[i] ?? 'other' }))
    many += 1
    const key = `relief${String(many)}`
    this.ground = { ...ground, size: SIZE }
    this.picture = new Picture(says)
    this.steps = stepsOf(this.ground)
    this.hasSea = this.steps[0] === 0.5
    this.leaves = this.steps.map((at) => ({ key: `${key}.${String(at)}`, points: () => leafAt(this.ground, at) }))
    this.base = { key: `${key}.base`, points: () => plate(board(SIZE.x + 0.1, SIZE.y + 0.1, 0.12)) }
    this.line = line.map(([x, y]) => ({ x, y }))
    let gone = 0
    this.far = this.line.map((one, i) => {
      const [a, b] = [this.at(this.line[i - 1] ?? one), this.at(one)]
      return (gone += Math.hypot(b.x - a.x, b.y - a.y))
    })
  }
  get el(): HTMLCanvasElement {
    return this.picture.el
  }
  /** It comes up, the way is laid over it, and one goes along it once. */
  comes(): void {
    this.up.to(1)
    setTimeout(() => this.laid.to(1), 700)
    setTimeout(() => this.on.to(1), 1900)
  }
  /** All of it at once, for whoever doesn’t want it to move. */
  stands(): void {
    for (const one of [this.up, this.laid, this.on]) one.at(1)
  }
  draw(dt: number): void {
    for (const one of [this.up, this.laid, this.on]) one.step(dt)
    this.picture.shows((ratio) => this.scene(ratio))
  }

  private at({ x, y }: Point2): Point2 {
    return onTable(this.ground, x * (this.ground.wide - 1), y * (this.ground.tall - 1))
  }
  /** On top of whatever is there. */
  private overAt({ x, y }: Point2): number {
    const high = highAt(this.ground, x, y)
    return BASE + this.steps.filter((at) => at <= high).length * THICK
  }
  /** Where one is after so much of it, and which way it goes there. */
  private onWay(k: number): Point2 & { turn: number; over: number } {
    const gone = Math.min(1, Math.max(0, k)) * (this.far.at(-1) ?? 1)
    const i = Math.max(
      1,
      this.far.findIndex((n) => n >= gone),
    )
    const [a, b] = [this.line[i - 1] ?? { x: 0, y: 0 }, this.line[i] ?? { x: 0, y: 0 }]
    const [from, to] = [this.far[i - 1] ?? 0, this.far[i] ?? 1]
    const t = to === from ? 0 : (gone - from) / (to - from)
    const is = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
    const [pa, pb] = [this.at(a), this.at(b)]
    return { ...this.at(is), turn: Math.atan2(pb.y - pa.y, pb.x - pa.x), over: this.overAt(is) }
  }

  private scene(ratio: number): Scene {
    return {
      eye: { tilt: 0, wide: Math.max(SIZE.x + 0.3, (SIZE.y + 0.3) * ratio), x: 0, y: 0 },
      solids: [...this.wood(), ...this.way(), ...this.goes()],
      shadow: 0,
    }
  }
  private woodOf(nth: number, at: number): Made {
    if (at >= WHITE) return SNOW
    if (this.hasSea && nth === 0) return GROUND
    return HILLS[Math.min(HILLS.length - 1, nth - (this.hasSea ? 1 : 0))] ?? GROUND
  }
  private wood(): readonly Solid[] {
    const base: Solid = {
      what: 'mesh',
      mesh: this.base,
      ...flat,
      there: 1,
      tall: BASE,
      over: 0,
      made: this.hasSea ? WATER : GROUND,
    }
    const leaves = this.leaves.map((mesh, nth): Solid => {
      const come = smooth(this.up.x * 1.6 - nth * 0.14)
      const over = BASE + nth * THICK + (1 - come) * 0.7
      return {
        what: 'mesh',
        mesh,
        ...flat,
        there: come,
        tall: THICK,
        over,
        made: this.woodOf(nth, this.steps[nth] ?? 0),
      }
    })
    return [base, ...leaves]
  }
  private way(): readonly Solid[] {
    const pieces = Math.max(3, Math.floor((this.far.at(-1) ?? 1) / EACH))
    const dashes = Array.from({ length: pieces - 2 }, (_, i): Solid => {
      const k = (i + 1.5) / pieces
      const there = smooth((this.laid.x * 1.12 - k) / 0.08)
      return {
        what: 'mesh',
        mesh: DASH,
        ...this.onWay(k),
        scale: 0.5 + 0.5 * there,
        tall: 0.035,
        there,
        lit: 0,
        made: WAY_MADE.car,
      }
    })
    const ends = this.pegs.map(({ is, ...at }): Solid => ({
      what: 'peg',
      ...this.at(at),
      over: this.overAt(at),
      turn: 0,
      scale: is === 'other' ? 0.5 : 0.72,
      tall: 0.24,
      there: smooth(this.up.x * 2 - 0.9),
      lit: 0,
      made: { from: SNOW, to: HERE, other: WAY_MADE.car }[is],
    }))
    return this.line.length > 1 ? [...dashes, ...ends] : ends
  }
  private goes(): readonly Solid[] {
    const k = this.on.x
    // It is there: the peg says so by itself.
    if (k <= 0.002 || k >= 0.985 || this.line.length < 2) return []
    const is = this.onWay(k)
    const there = smooth(Math.min(k, 0.985 - k) / 0.03)
    if (this.by === 'foot')
      return [{ what: 'peg', ...is, turn: 0, scale: 0.42, tall: 0.3, there, lit: 0, made: WAY_MADE.car }]
    return [
      { what: 'mesh', mesh: CAR, ...is, over: is.over + 0.03, scale: 1, tall: 0.2, there, lit: 0, made: WAY_MADE.car },
    ]
  }
  /** In the picture, 0…1: for a name to stand by it. */
  placeOf([x, y]: Spot): Point2 {
    const at = this.at({ x, y })
    return this.picture.place(at.x, at.y, BASE)
  }
}
