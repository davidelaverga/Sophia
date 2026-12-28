// What is cut out as something solid: its face, a rounded edge, its side, and the same round each of its holes. Its height is one, and is
// given as it is drawn: a drawing lies flat, and rises. Every face is made of rings that go once round, so nothing has to be cut into triangles
// by a rule of its own.
import type { Cut, Point2 } from './shape.ts'

/** Where, and which way it faces: three and three. `z` is 0…1 of its height, and how far from its top the edge is rounded besides. */
export const FLOATS = 7
type Vertex = readonly [x: number, y: number, z: number, edge: number, nx: number, ny: number, nz: number]
type Ring = readonly Vertex[]

export const EDGE = 0.045
const ROUND = 4
/** Two rings that go round together, as a band between them. */
function band(a: Ring, b: Ring, out: number[], closes = true): void {
  for (let i = 0; i < a.length - (closes ? 0 : 1); i++) {
    const [p, q] = [i, (i + 1) % a.length]
    const [a0, a1, b0, b1] = [a[p], a[q], b[p], b[q]]
    if (a0 && a1 && b0 && b1) out.push(...a0, ...b0, ...a1, ...a1, ...b0, ...b1)
  }
}
const up = ({ x, y }: Point2): Vertex => [x, y, 1, 0, 0, 0, 1]
/** Outwards at each point of what goes round. */
function outOf(all: readonly Point2[]): readonly Point2[] {
  return all.map((_, i) => {
    const [a, b] = [all.at(i - 1), all[(i + 1) % all.length]]
    if (!a || !b) return { x: 0, y: 0 }
    const [x, y] = [b.y - a.y, a.x - b.x]
    const far = Math.hypot(x, y) || 1
    return { x: x / far, y: y / far }
  })
}
/** From its face over its edge and down its side: `by` is out of what it is round, or into it for a hole. */
function edge(all: readonly Point2[], out: number[]): readonly Point2[] {
  const by = outOf(all)
  const inner = all.map(({ x, y }, i) => ({ x: x - EDGE * (by[i]?.x ?? 0), y: y - EDGE * (by[i]?.y ?? 0) }))
  const ring = (k: number): Ring =>
    all.map((_, i) => {
      const [from, n, a] = [inner[i] ?? { x: 0, y: 0 }, by[i] ?? { x: 0, y: 0 }, (k / ROUND) * (Math.PI / 2)]
      const [s, c] = [Math.sin(a), Math.cos(a)]
      return [from.x + EDGE * s * n.x, from.y + EDGE * s * n.y, 1, EDGE * (1 - c), n.x * s, n.y * s, c]
    })
  for (let k = 0; k < ROUND; k++) band(ring(k), ring(k + 1), out)
  const side = (z: number): Ring => all.map(({ x, y }, i) => [x, y, z, z * EDGE, by[i]?.x ?? 0, by[i]?.y ?? 0, 0])
  band(side(1), side(0), out)
  return inner
}

const MANY = 88
/** Each side of a slice, in so many parts: round a hole they are as close as its own. */
const PARTS = [0, 1, 2, 3, 4, 5].map((k) => k / 6)
/** Round a hole the other way, for what is outside it is in it. */
const round = ({ x, y, r }: Point2 & { r: number }, many = MANY): readonly Point2[] =>
  Array.from({ length: many }, (_, i) => {
    const a = (-i * 2 * Math.PI) / many
    return { x: x + r * Math.cos(a), y: y + r * Math.sin(a) }
  })

const arc = (far: number, from: number, to: number, many: number): readonly Point2[] =>
  Array.from({ length: many + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / many
    return { x: far * Math.cos(a), y: far * Math.sin(a) }
  })
/** One slice of the face, with one round hole in it: from its axle to the feet of its teeth. */
function slice(hole: Point2 & { r: number }, axle: number, root: number, half: number, out: number[]): void {
  const [mid, r] = [Math.atan2(hole.y, hole.x), hole.r + EDGE]
  const [from, to] = [mid - half, mid + half]
  const sides = [...arc(root, from, to, 18), ...arc(axle, to, from, 6)]
  const loop = sides.flatMap((a, i) => {
    const b = sides[(i + 1) % sides.length] ?? a
    return PARTS.map((k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }))
  })
  const near = loop.map(({ x, y }) => {
    const a = Math.atan2(y - hole.y, x - hole.x)
    return { x: hole.x + r * Math.cos(a), y: hole.y + r * Math.sin(a) }
  })
  band(near.map(up), loop.map(up), out)
}

export function gear({ outline, holes, root }: Cut): Float32Array {
  const out: number[] = []
  const inner = edge(outline, out)
  const foot = root * 0.96
  const feet = inner.map(({ x, y }) => {
    const far = Math.hypot(x, y)
    return { x: (x / far) * foot, y: (y / far) * foot }
  })
  band(feet.map(up), inner.map(up), out)
  const [axle, ...others] = holes
  if (!axle) return new Float32Array(out)
  if (others.length === 0) {
    // Nothing but its axle: its face is one ring.
    const near = feet.map(({ x, y }) => ({ x: (x / foot) * (axle.r + EDGE), y: (y / foot) * (axle.r + EDGE) }))
    band(near.map(up), feet.map(up), out)
  }
  for (const hole of others) {
    slice(hole, axle.r + EDGE, foot * 1.002, Math.PI / others.length, out)
    edge(round(hole), out)
  }
  edge(round(axle), out)
  return new Float32Array(out)
}
/** Whole, with nothing cut out of it: a board, a peg, a dot. */
export function plate(outline: readonly Point2[]): Float32Array {
  const out: number[] = []
  const inner = edge(outline, out)
  band(
    inner.map(() => up({ x: 0, y: 0 })),
    inner.map(up),
    out,
  )
  return new Float32Array(out)
}
export const disc = (r: number): readonly Point2[] => round({ x: 0, y: 0, r }, 56).toReversed()
export function board(wide: number, tall: number, r: number): readonly Point2[] {
  const corners = [
    [wide / 2 - r, tall / 2 - r, 0],
    [r - wide / 2, tall / 2 - r, 1],
    [r - wide / 2, r - tall / 2, 2],
    [wide / 2 - r, r - tall / 2, 3],
  ] as const
  return corners.flatMap(([x, y, quarter]) =>
    Array.from({ length: 11 }, (_, i) => {
      const a = ((quarter + i / 10) * Math.PI) / 2
      return { x: x + r * Math.cos(a), y: y + r * Math.sin(a) }
    }),
  )
}

/* ── What else is laid on a table with them ── */
/** A shape of its own, by its name: it is made once, and kept. */
export interface Mesh {
  key: string
  points: () => Float32Array
}
/** Goes once round something, as a belt does: `outer` and `inner` have as many points, each across from its own. */
export function hoop(outer: readonly Point2[], inner: readonly Point2[]): Float32Array {
  const out: number[] = []
  const far = edge(outer, out)
  const near = edge(inner.toReversed(), out).toReversed()
  band(near.map(up), far.map(up), out)
  return new Float32Array(out)
}
/** Along a way, so wide. */
export function strip(way: readonly Point2[], wide: number): Float32Array {
  const out: number[] = []
  const side = (by: number) =>
    way.map(({ x, y }, i) => {
      const [a, b] = [way[Math.max(0, i - 1)] ?? { x, y }, way[Math.min(way.length - 1, i + 1)] ?? { x, y }]
      const far = Math.hypot(b.x - a.x, b.y - a.y) || 1
      return { x: x - ((b.y - a.y) / far) * by, y: y + ((b.x - a.x) / far) * by }
    })
  const inner = edge([...side(-wide / 2), ...side(wide / 2).toReversed()], out)
  const [right, left] = [inner.slice(0, way.length), inner.slice(way.length).toReversed()]
  band(left.map(up), right.map(up), out, false)
  return new Float32Array(out)
}
/** Round, but as nothing that grew is quite round. `seed` tells one from another. */
export function blob(r: number, seed: number, flat = 0.7): readonly Point2[] {
  return Array.from({ length: 96 }, (_, i) => {
    const a = (i / 96) * 2 * Math.PI
    const far =
      r * (1 + 0.16 * Math.sin(2 * a + seed) + 0.1 * Math.sin(3 * a + seed * 2.3) + 0.05 * Math.sin(5 * a - seed))
    return { x: far * Math.cos(a), y: far * flat * Math.sin(a) }
  })
}
