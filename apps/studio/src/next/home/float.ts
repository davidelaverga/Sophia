// How a thing on Home moves (use-float.ts applies it): on springs, so a move can be turned round at any moment and
// carries on from the speed it had; and between two ways of being on the screen, lying as its piece lies on the
// project's model and standing upright facing the person. Pure.

export interface Spring {
  at: number
  v: number
}

export const still = (at: number): Spring => ({ at, v: 0 })

export interface Stuff {
  /** How hard it is pulled to its place, and how much the air holds it back. */
  pull: number
  drag: number
}

/** The longest step that is worked out at once: a frame that came late is several short ones, so nothing flies off. */
const STEP = 1 / 120
const MOST = 0.064

/** The spring `dt` seconds later, heading for `to`. */
export function sprung({ at, v }: Spring, to: number, dt: number, { pull, drag }: Stuff): Spring {
  let [n, speed] = [at, v]
  for (let left = Math.min(dt, MOST); left > 0; left -= STEP) {
    const by = Math.min(left, STEP)
    speed += (pull * (to - n) - drag * speed) * by
    n += speed * by
  }
  return { at: n, v: speed }
}

export const atRest = ({ at, v }: Spring, to: number, least = 0.05): boolean =>
  Math.abs(to - at) < least && Math.abs(v) < least * 20

/** Where something lies on the screen: one of its corners, and its two edges from there. */
export interface Lie {
  readonly x: number
  readonly y: number
  /** Along its top, and down its side. */
  readonly along: readonly [number, number]
  readonly down: readonly [number, number]
}

/** A CSS matrix: what (1, 0) and (0, 1) become, then where (0, 0) goes. */
export type Matrix = readonly [number, number, number, number, number, number]

/** The matrix that lays a `w` by `h` box over `lie`, for a box whose own corner is at (`left`, `top`). */
export const laid = ({ x, y, along, down }: Lie, w: number, h: number, left: number, top: number): Matrix => [
  along[0] / w,
  along[1] / w,
  down[0] / h,
  down[1] / h,
  x - left,
  y - top,
]

/** How high over the straight way it goes, as a part of how far it goes. */
const ARC = 0.16

/** Between lying (`up` 0) and standing, `x` and `y` off its place (`up` 1); on the way it swings up over the straight line. */
export function rising(lie: Matrix, up: number, x: number, y: number): Matrix {
  const [a, b, c, d, e, f] = lie
  const mix = (from: number, to: number) => from + (to - from) * up
  const arc = Math.sin(Math.PI * Math.max(0, Math.min(1, up))) * Math.hypot(e - x, f - y) * ARC
  return [mix(a, 1), mix(b, 0), mix(c, 0), mix(d, 1), mix(e, x), mix(f, y) - arc]
}

/** What is written on it can be read once it is mostly up. */
export const readable = (up: number): number => Math.max(0, Math.min(1, (up - 0.42) / 0.4))

/** How far a neighbour gives way to the thing looked at: along the line between their middles, less the further it is. */
export function giveWay(from: { x: number; y: number }, to: { x: number; y: number }, most: number, reach: number) {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const far = Math.hypot(dx, dy)
  if (far === 0) return { x: 0, y: 0 }
  const by = most * Math.max(0, 1 - far / reach)
  return { x: (dx / far) * by, y: (dy / far) * by }
}
