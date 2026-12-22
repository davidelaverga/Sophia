// The shapes the model is drawn from (docs/plans/project-map.md): one block with round corners and a cut edge, stretched to
// each solid's size in the shader; a square of floor; and a strip for the arcs. Pure.

/** Steps in a round corner, and in the cut of the edge from the wall to the top: a piece is looked at from near, and of a
 * report's sheets there are many, each thin. */
export const FINE = { corner: 18, cut: 6 }
export const THIN = { corner: 7, cut: 3 }

const SIGNS = [
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
] as const

interface Ring {
  /** How far the edge has come in, and how far under the top it still is, in bevels. */
  inset: number
  drop: number
  foot: boolean
  /** How much of its normal is up. */
  up: number
}

const ringsOf = (cut: number): readonly Ring[] => [
  { inset: 0, drop: 0, foot: true, up: 0 },
  { inset: 0, drop: 1, foot: false, up: 0 },
  ...Array.from({ length: cut }, (_, i) => {
    const a = ((i + 1) / cut) * (Math.PI / 2)
    return { inset: 1 - Math.cos(a), drop: 1 - Math.sin(a), foot: false, up: Math.sin(a) }
  }),
]

/** Eight numbers a corner: which way it stands and faces, and where on the edge it is. */
export function block({ corner, cut }: typeof FINE): { points: Float32Array; order: Uint16Array } {
  const rings = ringsOf(cut)
  const around = SIGNS.flatMap(([x, y], q) =>
    Array.from({ length: corner + 1 }, (_, i) => {
      const a = (q + i / corner) * (Math.PI / 2)
      return [x, y, Math.cos(a), Math.sin(a)]
    }),
  )
  const n = around.length
  const points = rings.flatMap((r) => around.flatMap((c) => [...c, r.inset, r.drop, r.foot ? 1 : 0, r.up]))
  points.push(0, 0, 0, 0, 1, 0, 0, 1)
  const order: number[] = []
  for (let r = 0; r + 1 < rings.length; r += 1)
    for (let i = 0; i < n; i += 1) {
      const [a, b] = [r * n + i, r * n + ((i + 1) % n)]
      order.push(a, b, a + n, b, b + n, a + n)
    }
  const last = (rings.length - 1) * n
  for (let i = 0; i < n; i += 1) order.push(last + i, last + ((i + 1) % n), rings.length * n)
  return { points: new Float32Array(points), order: new Uint16Array(order) }
}

export const SQUARE = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1])

const STEPS = 56
/** A strip along an arc: how far along, and which side. */
export const strip = () =>
  new Float32Array(Array.from({ length: STEPS + 1 }, (_, i) => [i / STEPS, -1, i / STEPS, 1]).flat())
export const STRIP_POINTS = (STEPS + 1) * 2
