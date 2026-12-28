// Two wheels and a belt round them (table-explains.ts), drawn as the two gears are: what a gear does, done another way. They turn the same way, and
// where it is too much for it the belt slips.
import type { Figure } from '../../src/next/self/things/figure.ts'
import { FINISHES, NO_COATS, rgb } from './finish.ts'
import { disc, hoop, plate, type Mesh } from './mesh.ts'
import type { Made, Solid } from './painter.ts'
import { Picture } from './picture.ts'
import { BIG, cutOf, type Point2 } from './shape.ts'

const R = { small: cutOf(10).pitch, big: cutOf(BIG).pitch }
const AT = { small: { x: -3.05, y: 0 }, big: { x: 1.42, y: 0 } }
const THICK = 0.16
/** Off the wheels by that: they are seen to be two things. */
const OFF = 0.03
/** Where the belt leaves the one and comes to the other. */
const LEAN = Math.acos((R.small - R.big) / (AT.big.x - AT.small.x))
const arc = (at: Point2, r: number, from: number, to: number, many = 40): readonly Point2[] =>
  Array.from({ length: many + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / many
    return { x: at.x + r * Math.cos(a), y: at.y + r * Math.sin(a) }
  })
/** Round both of them, so far off: `LEAN` is from the small one’s side. */
const round = (off: number): readonly Point2[] => [
  ...arc(AT.big, R.big + off, -LEAN, LEAN),
  ...arc(AT.small, R.small + off, LEAN, 2 * Math.PI - LEAN),
]
const wheel = (r: number): Mesh => ({ key: `wheel${r.toFixed(2)}`, points: () => plate(disc(r)) })
const [SMALL, LARGE] = [wheel(R.small), wheel(R.big)]
const BELT: Mesh = { key: 'belt', points: () => hoop(round(OFF + THICK), round(OFF)) }
/** The middle of it, for what is seen to go along it. */
const WAY = round(OFF + THICK / 2)
const STEPS = WAY.map((a, i) => {
  const b = WAY[(i + 1) % WAY.length] ?? a
  return Math.hypot(b.x - a.x, b.y - a.y)
})
const LONG = STEPS.reduce((n, d) => n + d, 0)
function along(far: number): Point2 {
  let left = ((far % LONG) + LONG) % LONG
  for (const [i, d] of STEPS.entries()) {
    const [a, b] = [WAY[i], WAY[(i + 1) % WAY.length]]
    if (a && b && left <= d) return { x: a.x + ((b.x - a.x) * left) / d, y: a.y + ((b.y - a.y) * left) / d }
    left -= d
  }
  return WAY[0] ?? { x: 0, y: 0 }
}
const MARKS = 9
const plain = (made: Omit<Made, 'top' | 'under'>): Made => ({ ...made, ...NO_COATS })
const DARK = plain({ ...FINISHES.drawn.small, colour: rgb('#4b4660'), deep: rgb('#4b4660') })
const LIGHT = plain(FINISHES.drawn.board)

export class Belt implements Figure {
  /** Turns a second of the small one; and how far each has gone, in turns. */
  drives = 0
  readonly turns = { small: 0, big: 0 }
  /** It is too much for it: the belt goes on, and the big one doesn’t. */
  slips = false
  private readonly picture = new Picture('Two wheels with a belt round them')
  private far = 0
  get el(): HTMLCanvasElement {
    return this.picture.el
  }
  draw(dt: number): void {
    const by = this.drives * dt
    this.turns.small += by
    if (!this.slips) this.turns.big += (by * R.small) / R.big
    this.far += by * 2 * Math.PI * R.small
    this.picture.shows((ratio) => ({
      eye: { tilt: 0, wide: Math.max(9.3, 5.6 * ratio), x: 0, y: 0 },
      solids: this.solids(),
      shadow: 0,
    }))
  }
  private solids(): readonly Solid[] {
    const flat = { scale: 1, tall: 0, there: 1, lit: 0 }
    const one = (which: 'small' | 'big', mesh: Mesh): readonly Solid[] => {
      const turn = this.turns[which] * 2 * Math.PI
      const [at, r] = [AT[which], R[which] - 0.24]
      const dot = { x: at.x + r * Math.cos(turn + Math.PI / 2), y: at.y + r * Math.sin(turn + Math.PI / 2) }
      return [
        { what: 'mesh', mesh, ...at, turn, over: 0, made: plain(FINISHES.drawn[which]), ...flat },
        { what: 'dot', ...at, turn: 0, over: 0.02, made: LIGHT, ...flat, scale: 1.4 },
        { what: 'dot', ...dot, turn: 0, over: 0.02, made: LIGHT, ...flat },
      ]
    }
    const marks = Array.from({ length: MARKS }, (_, i): Solid => {
      const at = along(this.far + (LONG * i) / MARKS)
      return { what: 'dot', ...at, turn: 0, over: 0.03, made: LIGHT, ...flat, scale: 0.62 }
    })
    const belt: Solid = { what: 'mesh', mesh: BELT, x: 0, y: 0, turn: 0, over: 0.01, made: DARK, ...flat }
    return [...one('big', LARGE), ...one('small', SMALL), belt, ...marks]
  }
  /** On the page: the middle of one of them, or the belt between them. */
  at(what: 'small' | 'big' | 'belt'): { x: number; y: number } | null {
    return what === 'belt' ? this.picture.at(-1.2, 1.55) : this.picture.at(AT[what].x, AT[what].y)
  }
}
