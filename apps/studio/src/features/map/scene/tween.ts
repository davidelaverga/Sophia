// Values on their way to where they should be, for what the page's own transitions can't reach (docs/plans/project-map.md):
// a block's height, its colour, where Sophia's light is. Each is on a spring: it sets out at once, and sent elsewhere on
// its way it turns with the speed it had instead of stopping, so nothing one does has to wait for what is moving. A block
// and the words over it are sent by the same rule and move as one. Pure: the time is given.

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
  /** When it is there for good, from when it began. */
  ms: number
  /** How fast each value was going as it was sent, in a millisecond. */
  speed?: readonly number[] | undefined
  /** What flies: which values may go a little past their place and come back. */
  loose?: readonly number[] | undefined
  /** The one of its values that sets out after the rest, and by how long. */
  lags?: { i: number; by: number } | undefined
}

export const still = (to: readonly number[]): Going => ({ from: to, to, began: 0, ms: 0 })

/** By the end of its time what is left of the way is a three-thousandth of it. */
const RESTS = 10.5
/** How much of its swing what flies keeps: it passes its place by a hundredth, and settles. */
const LOOSE = 0.84

/** Where a spring is and how fast it goes, from its place, `t` after it was let go from `a` with speed `v`. */
function sprung(a: number, v: number, w: number, t: number, loose: boolean): readonly [number, number] {
  if (!loose) {
    const [b, fades] = [v + w * a, Math.exp(-w * t)]
    return [(a + b * t) * fades, (b - w * (a + b * t)) * fades]
  }
  const [slows, turns] = [LOOSE * w, w * Math.sqrt(1 - LOOSE * LOOSE)]
  const [c, fades] = [(v + slows * a) / turns, Math.exp(-slows * t)]
  const [cos, sin] = [Math.cos(turns * t), Math.sin(turns * t)]
  const at = a * cos + c * sin
  return [at * fades, (turns * (c * cos - a * sin) - slows * at) * fades]
}

export const moving = (g: Going, now: number) => g.ms > 0 && now < g.began + g.ms

/** How long one of its values has been on its way, and how long it takes. */
const timeOf = ({ began, ms, lags }: Going, i: number, now: number) => ({
  t: now - began - (lags?.i === i ? lags.by : 0),
  takes: ms - (lags?.by ?? 0),
})

/** One of its values now, and how fast that goes. */
function oneAt(g: Going, i: number, now: number): readonly [number, number] {
  const place = g.to[i] ?? 0
  const a = (g.from[i] ?? place) - place
  if (g.ms === 0 || now >= g.began + g.ms) return [place, 0]
  const { t, takes } = timeOf(g, i, now)
  if (t <= 0) return [place + a, 0]
  const [at, goes] = sprung(a, g.speed?.[i] ?? 0, RESTS / takes, t, g.loose?.includes(i) ?? false)
  return [place + at, goes]
}

export function valueAt(g: Going, now: number): readonly number[] {
  return g.ms === 0 || now >= g.began + g.ms ? g.to : g.to.map((_, i) => oneAt(g, i, now)[0])
}

const speedAt = (g: Going, now: number): readonly number[] | undefined =>
  moving(g, now) && now > g.began ? g.to.map((_, i) => oneAt(g, i, now)[1]) : undefined

const same = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((n, i) => n === b[i])

/** Heads for a new place from wherever it is now, as fast as it goes now; the same place again changes nothing. */
export function headFor(g: Going, to: readonly number[], now: number, ms: number, wait = 0): Going {
  if (same(g.to, to)) return g
  return { from: valueAt(g, now), to, began: now + wait, ms, speed: speedAt(g, now) }
}

/** How long anything takes to rest that stays where it is; and what goes elsewhere, by how far that is. */
export const PACE = { move: 640, near: 760, far: 1300, each: 0.5 }
/** The last piece to leave sets out this long after the first. */
const LEAVES = 120
/** How much of the table that order goes over, from what is nearest to the person. */
const TABLE = { x: 1800, y: 900 }

/** Which of a list's values say where it is. */
export interface Axes {
  x: number
  y: number
  z: number
}

const one = (v: readonly number[], i: number) => v[i] ?? 0
const within = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n))

/** What goes to the front leaves first, and the rest after it, across the table: one wave and not a shower. */
const waitOf = (x: number, y: number) => LEAVES * within(0.6 * (1 - y / TABLE.y) + 0.4 * (x / TABLE.x), 0, 1)

/** How fast it is thrown up to go this far: as high as it would go from the ground, less what it is up there already. */
const thrown = (far: number, up: number, ms: number) =>
  (Math.max(0, Math.min(150, 14 + far * 0.15) - up) * Math.E * RESTS) / ms

/**
 * Heads for what it should be. What has another place on the table goes there, thrown up and over what stands between; the
 * pieces leave one after another, by where they are going, and one that is in the air already turns where it is. What is
 * written on a piece is sent by the same rule as the piece (scene/, words.ts), so the two are one thing all the way.
 */
export function sendTo(g: Going, to: readonly number[], now: number, { x, y, z }: Axes, flies: boolean): Going {
  if (same(g.to, to)) return g
  const from = valueAt(g, now)
  const far = Math.hypot(one(to, x) - one(from, x), one(to, y) - one(from, y))
  if (far < 1) return headFor(g, to, now, PACE.move)
  const ms = within(PACE.near + far * PACE.each, PACE.near, PACE.far)
  const flying = moving(g, now) && now > g.began
  // A name on the floor sets out with what it names, or it would be under it on the way.
  const sent = headFor(g, to, now, ms, flying ? 0 : waitOf(one(to, x), one(to, y)))
  if (!flies) return sent
  const up = flying ? Math.max(0, one(from, z) - one(to, z)) : 0
  const speed = to.map((_, i) => (sent.speed?.[i] ?? 0) + (i === z ? thrown(far, up, ms) : 0))
  return { ...sent, speed, loose: [x, y] }
}

/** How far a piece in the air leans into where it goes, and at most; it lies flat again as it comes down. */
const LEANS = { by: 0.11, most: 0.26, high: 34 }
const FLAT: readonly [number, number] = [0, 0]

/** How much higher it is for each step to the right and towards the person: the edge that goes first is up. */
export function leanOf(g: Going, now: number, { x, y, z }: Axes): readonly [number, number] {
  if (!g.loose || now <= g.began || !moving(g, now)) return FLAT
  const up = within((oneAt(g, z, now)[0] - (g.to[z] ?? 0)) / LEANS.high, 0, 1)
  const of = (i: number) => within(oneAt(g, i, now)[1] * LEANS.by, -LEANS.most, LEANS.most) * up
  return [of(x), of(y)]
}

/** Names that go from a row into a column would cross on the way: one of the two ways they go is left for so much later. What was
 * on its way already goes on as it does. */
const LAGS = 190
export function lagging(was: Going, sent: Going, i: number, now: number): Going {
  if (sent === was || sent.ms === 0 || (moving(was, now) && now > was.began)) return sent
  return { ...sent, ms: sent.ms + LAGS, lags: { i, by: LAGS } }
}
