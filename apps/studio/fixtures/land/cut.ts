// The real ground, cut out of wood a leaf over another (relief.ts): where it is higher than so much is one leaf, with its edge exactly where that height
// is. It is cut cell by cell, so a valley in a mountain stays open, and an island is a piece of its own. In the painter's own measure of a point
// (gears/mesh.ts): where, how far up its side, and which way it faces.
import { EDGE } from '../gears/mesh.ts'
import type { Point2 } from '../gears/shape.ts'

/** How high the ground is, in metres, from its north-west corner on, row by row; and how large it lies on the table. */
export interface Ground {
  wide: number
  tall: number
  high: readonly number[]
  size: Point2
}
type Corner = Point2 & { high: number }

export const highOf = ({ wide, high }: Ground, x: number, y: number): number => high[y * wide + x] ?? 0
/** On the table, from its middle: north is up. */
export const onTable = ({ wide, tall, size }: Ground, x: number, y: number): Point2 => ({
  x: (x / (wide - 1) - 0.5) * size.x,
  y: (0.5 - y / (tall - 1)) * size.y,
})
/** How high it is at any place of it, 0…1 each way from its corner. */
export function highAt(ground: Ground, x: number, y: number): number {
  const [gx, gy] = [x * (ground.wide - 1), y * (ground.tall - 1)]
  const [i, j] = [
    Math.min(ground.wide - 2, Math.max(0, Math.floor(gx))),
    Math.min(ground.tall - 2, Math.max(0, Math.floor(gy))),
  ]
  const [tx, ty] = [gx - i, gy - j]
  const row = (at: number) => highOf(ground, i, at) * (1 - tx) + highOf(ground, i + 1, at) * tx
  return row(j) * (1 - ty) + row(j + 1) * ty
}

/** The steps its leaves are cut at: as even as anyone would draw them, and no more than so many. The first is the coast, where there is a sea. */
const STEPS = [10, 20, 50, 100, 150, 200, 250, 300, 400, 500, 600, 800, 1000]
/** Where it is no higher than the sea there is one, if it is more than a puddle: some of the maps of it say how deep it is, and others only nought. */
const COAST = 0.5
const isSea = ({ high }: Ground): boolean => high.filter((one) => one <= 0).length > high.length * 0.005
export function stepsOf(ground: Ground, most = 5): readonly number[] {
  const { high } = ground
  const [low, top] = [Math.max(0, Math.min(...high)), Math.max(...high)]
  const step = STEPS.find((one) => (top - low) / one <= most) ?? 1500
  const from = (Math.floor(low / step) + 1) * step
  const all = Array.from({ length: most }, (_, i) => from + i * step).filter((one) => one < top)
  return isSea(ground) ? [COAST, ...all] : all
}

/* ── One leaf ── */
/** Which way is down from there: across what is higher, and out of it. */
function outAt(ground: Ground, x: number, y: number): Point2 {
  const [i, j] = [Math.round(x), Math.round(y)]
  const [dx, dy] = [
    highOf(ground, Math.min(ground.wide - 1, i + 1), j) - highOf(ground, Math.max(0, i - 1), j),
    highOf(ground, i, Math.min(ground.tall - 1, j + 1)) - highOf(ground, i, Math.max(0, j - 1)),
  ]
  const far = Math.hypot(dx, dy) || 1
  return { x: -dx / far, y: dy / far }
}
interface Bound extends Point2 {
  /** It is where the ground is just so high, and not a corner of its cell. */
  isEdge: boolean
}
/** What of a cell is at least so high, as it goes round. */
function within(cell: readonly Corner[], at: number): readonly Bound[] {
  return cell.flatMap((a, i): Bound[] => {
    const b = cell[(i + 1) % cell.length] ?? a
    const own = a.high >= at ? [{ x: a.x, y: a.y, isEdge: false }] : []
    if (a.high >= at === b.high >= at) return own
    const k = (at - a.high) / (b.high - a.high)
    return [...own, { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, isEdge: true }]
  })
}
/** The outside of the piece, where a cell is at its rim: that is cut straight down. */
function rimOf({ wide, tall }: Ground, a: Point2, b: Point2): Point2 | null {
  if (a.x === b.x && (a.x === 0 || a.x === wide - 1)) return { x: a.x === 0 ? -1 : 1, y: 0 }
  if (a.y === b.y && (a.y === 0 || a.y === tall - 1)) return { x: 0, y: a.y === 0 ? 1 : -1 }
  return null
}
const times = ({ x, y }: Point2, k: number): Point2 => ({ x: x * k, y: y * k })
class Leaf {
  readonly out: number[] = []
  private readonly ground: Ground
  constructor(ground: Ground) {
    this.ground = ground
  }
  /** Three points, and which way they face. */
  private put({ x, y }: Point2, z: number, edge: number, n: Point2, up: number): void {
    const at = onTable(this.ground, x, y)
    this.out.push(at.x, at.y, z, edge, n.x, n.y, up)
  }
  /** What is of it in one cell: its face, and its side where it ends there. */
  takes(all: readonly Bound[]): void {
    if (all.length < 3) return
    this.face(all)
    for (const [i, a] of all.entries()) {
      const b = all[(i + 1) % all.length] ?? a
      const rim = rimOf(this.ground, a, b)
      if (a.isEdge && b.isEdge) this.side(a, b, outAt(this.ground, a.x, a.y), outAt(this.ground, b.x, b.y))
      else if (rim) this.side(a, b, rim, rim)
    }
  }
  private face(all: readonly Point2[]): void {
    const [a] = all
    const flat = { x: 0, y: 0 }
    // North is up on the table and down in the grid: it goes round the other way there.
    for (let i = all.length - 2; i > 0; i -= 1)
      for (const one of [a, all[i + 1], all[i]]) if (one) this.put(one, 1, 0, flat, 1)
  }
  /** Down its side: rounded where it turns, and then straight. */
  private side(a: Point2, b: Point2, na: Point2, nb: Point2): void {
    const rings = [
      { z: 1, edge: 0, out: 0.35, up: 0.94 },
      { z: 1, edge: EDGE * 0.7, out: 0.9, up: 0.43 },
      { z: 0, edge: 0, out: 1, up: 0 },
    ]
    for (const [i, top] of rings.slice(0, -1).entries()) {
      const low = rings[i + 1] ?? top
      const [ta, tb] = [times(na, top.out), times(nb, top.out)]
      const [la, lb] = [times(na, low.out), times(nb, low.out)]
      this.put(a, top.z, top.edge, ta, top.up)
      this.put(a, low.z, low.edge, la, low.up)
      this.put(b, top.z, top.edge, tb, top.up)
      this.put(b, top.z, top.edge, tb, top.up)
      this.put(a, low.z, low.edge, la, low.up)
      this.put(b, low.z, low.edge, lb, low.up)
    }
  }
}
/** All that is at least so high. */
export function leafAt(ground: Ground, at: number): Float32Array {
  const leaf = new Leaf(ground)
  const corner = (x: number, y: number): Corner => ({ x, y, high: highOf(ground, x, y) })
  for (let y = 0; y < ground.tall - 1; y += 1)
    for (let x = 0; x < ground.wide - 1; x += 1)
      leaf.takes(within([corner(x, y), corner(x + 1, y), corner(x + 1, y + 1), corner(x, y + 1)], at))
  return new Float32Array(leaf.out)
}
