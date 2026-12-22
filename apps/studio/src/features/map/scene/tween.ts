// Values on their way to where they should be, for what the page's own transitions can't reach (docs/plans/project-map.md):
// a block's height, its colour, where Sophia's light is. Each goes from wherever it had got to, on the pilot's own curve,
// so a block and the words over it move as one. Pure: the time is given.

/** The pilot's settle, cubic-bezier(0.2, 0.8, 0.2, 1), as the page's transitions run it. */
const [X1, Y1, X2, Y2] = [0.2, 0.8, 0.2, 1] as const
const bezier = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3

export function settle(x: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  let [low, high] = [0, 1]
  for (let i = 0; i < 18; i += 1) {
    const t = (low + high) / 2
    if (bezier(X1, X2, t) < x) low = t
    else high = t
  }
  return bezier(Y1, Y2, (low + high) / 2)
}

export interface Going {
  from: readonly number[]
  to: readonly number[]
  began: number
  ms: number
  /** On the way to another place it goes up and over: which value is its height, and by how much. */
  hop?: { at: number; by: number } | undefined
}

export const still = (to: readonly number[]): Going => ({ from: to, to, began: 0, ms: 0 })

export function valueAt({ from, to, began, ms, hop }: Going, now: number): readonly number[] {
  if (ms === 0 || now >= began + ms) return to
  if (!hop) {
    const e = settle((now - began) / ms)
    return to.map((n, i) => (from[i] ?? n) + (n - (from[i] ?? n)) * e)
  }
  // What takes off and lands leaves as gently as it comes down.
  const t = Math.max(0, (now - began) / ms)
  const e = t * t * t * (t * (t * 6 - 15) + 10)
  const over = hop.by * 4 * e * (1 - e)
  return to.map((n, i) => (from[i] ?? n) + (n - (from[i] ?? n)) * e + (i === hop.at ? over : 0))
}

export const moving = (g: Going, now: number) => g.ms > 0 && now < g.began + g.ms

const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((n, i) => n === b[i])

/** Heads for a new place from wherever it is now; the same place again changes nothing. */
export function headFor(g: Going, to: readonly number[], now: number, ms: number, wait = 0): Going {
  if (same(g.to, to)) return g
  return { from: valueAt(g, now), to, began: now + wait, ms }
}

/** How long anything takes that stays where it is, and what goes elsewhere on the table. */
export const PACE = { move: 420, travel: 1000 }
/** The last piece to leave sets out this long after the first. */
const LEAVES = 260

/** Which of a list's values say where it is. */
export interface Axes {
  x: number
  y: number
  z: number
}

/**
 * Heads for what it should be. What has another place on the table goes there, up and over what stands between; the pieces
 * leave one after another, by where they are going. What is written on a piece is sent by the same rule as the piece
 * (scene/, words.ts), so the two are one thing all the way.
 */
export function sendTo(g: Going, to: readonly number[], now: number, { x, y, z }: Axes, flies: boolean): Going {
  if (same(g.to, to)) return g
  const from = valueAt(g, now)
  const [tx, ty] = [to[x] ?? 0, to[y] ?? 0]
  const far = Math.hypot(tx - (from[x] ?? tx), ty - (from[y] ?? ty))
  if (far < 1) return headFor(g, to, now, PACE.move)
  if (!flies) return headFor(g, to, now, PACE.travel)
  const wait = Math.abs(Math.round(tx * 0.13 + ty * 0.21)) % LEAVES
  return { ...headFor(g, to, now, PACE.travel, wait), hop: { at: z, by: Math.min(170, 14 + far * 0.15) } }
}
