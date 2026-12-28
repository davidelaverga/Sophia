// The ground between Mara’s home and Inés’s, cut out of wood (land.ts): hills laid one leaf over another, a river, and three ways through it. It is made up:
// no map was asked, and it says so. In the measure of the toy’s board, for it is as large as that.
import { blob, plate, strip, type Mesh } from '../gears/mesh.ts'
import type { Point2 } from '../gears/shape.ts'

export type WayId = 'train' | 'car' | 'bus'
export const HOME: Point2 = { x: -3.62, y: -1.22 }
export const THERE: Point2 = { x: 3.66, y: 1.36 }
export const PASS: Point2 = { x: -0.35, y: 1.42 }
const via = (...all: readonly (readonly [number, number])[]) => all.map(([x, y]) => ({ x, y }))
const THROUGH: Readonly<Record<WayId, readonly Point2[]>> = {
  train: via(
    [-3.62, -1.22],
    [-3, -0.72],
    [-2.1, -0.38],
    [-1.1, -0.42],
    [-0.1, 0],
    [1, -0.08],
    [2, 0.38],
    [2.9, 0.72],
    [3.66, 1.36],
  ),
  car: via(
    [-3.62, -1.22],
    [-3.3, -0.3],
    [-2.6, 0.62],
    [-1.6, 1.2],
    [-0.4, 1.42],
    [0.8, 1.34],
    [1.8, 1.5],
    [2.8, 1.72],
    [3.66, 1.36],
  ),
  bus: via(
    [-3.62, -1.22],
    [-2.9, -1.8],
    [-1.6, -2.02],
    [-0.1, -1.86],
    [1.4, -1.62],
    [2.7, -1.12],
    [3.5, -0.2],
    [3.72, 0.62],
    [3.66, 1.36],
  ),
}
/** Goes evenly through all of them, with no corner. */
function smoothly(all: readonly Point2[], many: number): readonly Point2[] {
  const at = (i: number) => all[Math.min(all.length - 1, Math.max(0, i))] ?? { x: 0, y: 0 }
  return Array.from({ length: many + 1 }, (_, n) => {
    const far = (n / many) * (all.length - 1)
    const [i, t] = [Math.min(all.length - 2, Math.floor(far)), far - Math.min(all.length - 2, Math.floor(far))]
    const of = (key: 'x' | 'y') => {
      const [a, b, c, d] = [at(i - 1)[key], at(i)[key], at(i + 1)[key], at(i + 2)[key]]
      return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
    }
    return { x: of('x'), y: of('y') }
  })
}
const FINE = 220
const LINES: Readonly<Record<WayId, readonly Point2[]>> = {
  train: smoothly(THROUGH.train, FINE),
  car: smoothly(THROUGH.car, FINE),
  bus: smoothly(THROUGH.bus, FINE),
}
const farOf = (all: readonly Point2[]): readonly number[] => {
  let n = 0
  return all.map(({ x, y }, i) => {
    const b = all[i - 1]
    n += b ? Math.hypot(x - b.x, y - b.y) : 0
    return n
  })
}
const FAR: Readonly<Record<WayId, readonly number[]>> = {
  train: farOf(LINES.train),
  car: farOf(LINES.car),
  bus: farOf(LINES.bus),
}
/** How long a way is, and where one is by then, 0…1, with which way it goes there. */
export const longOf = (way: WayId): number => FAR[way].at(-1) ?? 1
export function onWay(way: WayId, k: number): Point2 & { turn: number } {
  const far = Math.min(1, Math.max(0, k)) * longOf(way)
  const i = Math.max(
    1,
    FAR[way].findIndex((n) => n >= far),
  )
  const [a, b] = [LINES[way][i - 1] ?? HOME, LINES[way][i] ?? THERE]
  const [from, to] = [FAR[way][i - 1] ?? 0, FAR[way][i] ?? 1]
  const t = to === from ? 0 : (far - from) / (to - from)
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, turn: Math.atan2(b.y - a.y, b.x - a.x) }
}

/* ── Its hills, a leaf over another ── */
export interface Leaf extends Point2 {
  r: number
  seed: number
  flat: number
  /** From the ground up, the first is 0. */
  nth: number
  mesh: Mesh
}
export const THICK = 0.13
const hill = (x: number, y: number, seed: number, flat: number, ...all: readonly number[]): readonly Leaf[] =>
  all.map((r, nth) => {
    const at = { x: x + nth * 0.05, y: y + nth * 0.05 }
    const key = `leaf${String(seed)}.${String(nth)}`
    return {
      ...at,
      r,
      seed: seed + nth * 0.35,
      flat,
      nth,
      mesh: { key, points: () => leafOf(r, seed + nth * 0.35, flat) },
    }
  })
const leafOf = (r: number, seed: number, flat: number) => plate(blob(r, seed, flat))
export const LEAVES: readonly Leaf[] = [
  ...hill(-0.55, 1.75, 1.1, 0.62, 2.05, 1.5, 1, 0.52),
  ...hill(2.05, 2.25, 3.4, 0.55, 1.45, 0.92, 0.42),
  ...hill(1.25, -2.35, 5.2, 0.5, 1.35, 0.8),
  ...hill(-3.7, 1.75, 2.2, 0.8, 0.95, 0.52),
  ...hill(3.95, -1.85, 0.4, 0.8, 0.95, 0.5),
]
/** How high the ground is there. */
export function highAt({ x, y }: Point2): number {
  let n = 0
  for (const leaf of LEAVES) {
    const [dx, dy] = [x - leaf.x, (y - leaf.y) / leaf.flat]
    const [a, far] = [Math.atan2(dy, dx), Math.hypot(dx, dy)]
    const r = leaf.r * (1 + 0.16 * Math.sin(2 * a + leaf.seed) + 0.1 * Math.sin(3 * a + leaf.seed * 2.3))
    if (far < r) n = Math.max(n, (leaf.nth + 1) * THICK)
  }
  return n
}
export const RIVER: Mesh = {
  key: 'river',
  points: () =>
    strip(
      smoothly(
        via(
          [4.6, -0.62],
          [3.2, -0.42],
          [2, -0.52],
          [0.9, -0.92],
          [-0.3, -0.72],
          [-1.4, -1.14],
          [-2.4, -1.02],
          [-3.3, -1.95],
          [-4.6, -2.2],
        ),
        90,
      ),
      0.24,
    ),
}
/** Where a few trees stand, and how large each is. */
export const TREES: readonly (Point2 & { r: number })[] = via(
  [-2.7, -2.35],
  [-2.35, -2.5],
  [-1.05, -2.45],
  [0.05, 0.62],
  [0.35, 0.5],
  [-2.95, 0.35],
  [-2.5, 0.05],
  [2.45, -0.02],
  [1.35, 0.5],
  [2.65, -1.6],
  [2.4, -0.75],
  [-3.95, -0.25],
  [-4.1, -0.5],
  [-0.75, -1.35],
  [3.25, 0.25],
  [-1.6, -1.62],
  [0.5, -1.32],
).map((at, i) => ({ ...at, r: 0.5 + 0.22 * Math.sin(i * 2.4) }))
