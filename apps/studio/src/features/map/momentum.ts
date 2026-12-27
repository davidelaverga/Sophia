// What the camera does of itself after a hand (docs/plans/project-map.md): the wheel's steps come together into one move
// that ends softly, a map that is thrown goes on and slows, and at its edge it gives and comes back. Pure: the time is given.
import { CLOSEST, type Camera } from './camera.ts'
import type { Box, Point } from './map-layout.ts'

/** How much of what is left is done in this long, when most of it takes `soon`. */
export const partOf = (dt: number, soon: number) => 1 - Math.exp(-dt / soon)

/** Coming nearer, or going farther, about a point of the stage: what is left of it, as the logarithm of how much. */
export interface Zooming {
  at: Point
  left: number
}

/** How soon a turn of the wheel is most of the way done, and when what is left of it is nothing. */
const ZOOM = { soon: 62, nothing: 0.0012 }

/** One more turn of the wheel, never past how near or far it goes. */
export function zoomOn(on: Zooming | null, at: Point, by: number, k: number, least: number): Zooming {
  const left = (on?.left ?? 0) + Math.log(by)
  return { at, left: Math.min(Math.log(CLOSEST / k), Math.max(Math.log(least / k), left)) }
}

/** The next of it: how much nearer now, and what is left; null once there. */
export function zoomStep(on: Zooming, dt: number): { by: number; next: Zooming | null } {
  if (Math.abs(on.left) < ZOOM.nothing) return { by: Math.exp(on.left), next: null }
  const now = on.left * partOf(dt, ZOOM.soon)
  return { by: Math.exp(now), next: { at: on.at, left: on.left - now } }
}

/** Where a finger was, and when. */
export interface Trace extends Point {
  t: number
}

/** What of a drag says how it was let go, how soon a throw is spent, and the slowest that is one. */
const THROW = { last: 90, soon: 300, least: 0.06, most: 5 }

/** How fast a finger went as it let go, in pixels a millisecond; still when it had stopped first. */
export function speedOf(trail: readonly Trace[], now: number): Point {
  const last = trail.filter((p) => now - p.t <= THROW.last)
  const [a, b] = [last[0], last.at(-1)]
  if (!a || !b || b.t - a.t < 8) return { x: 0, y: 0 }
  const [x, y] = [(b.x - a.x) / (now - a.t), (b.y - a.y) / (now - a.t)]
  const fast = Math.hypot(x, y)
  if (fast < THROW.least * 3) return { x: 0, y: 0 }
  const by = Math.min(1, THROW.most / fast)
  return { x: x * by, y: y * by }
}

/** How far a throw goes in this long, and how fast it still is; null once it is spent. */
export function throwStep(speed: Point, dt: number): { by: Point; next: Point | null } {
  const gone = THROW.soon * partOf(dt, THROW.soon)
  const next = { x: speed.x * Math.exp(-dt / THROW.soon), y: speed.y * Math.exp(-dt / THROW.soon) }
  const spent = Math.hypot(next.x, next.y) < THROW.least
  return { by: { x: speed.x * gone, y: speed.y * gone }, next: spent ? null : next }
}

/** How much of a pull past the map's edge it gives. */
const GIVES = 0.34

const pulled = (was: number, to: number, low: number, high: number): number => {
  const edge = to < low ? low : to > high ? high : null
  if (edge === null) return to
  // Coming back it follows the hand whole; going on, a part of it, from the edge.
  const way = Math.sign(to - edge)
  const past = (n: number) => (n - edge) * way
  const from = Math.max(0, past(was))
  return past(to) < from ? to : edge + way * (from + (past(to) - from) * GIVES)
}

/** A look carried by a hand: past the map's edge it gives, and less than it is pulled. */
export const gives = (was: Camera, to: Camera, box: Box): Camera => ({
  ...to,
  x: pulled(was.x, to.x, box.left, box.right),
  y: pulled(was.y, to.y, box.top, box.bottom),
})

export const isPast = ({ x, y }: Point, box: Box): boolean =>
  x < box.left || x > box.right || y < box.top || y > box.bottom

/** How soon a move that turns has given up the speed it had. */
const TURNS = 72

/** The speed a move had when another took its place, still in it for a moment: what to add `t` after. */
export const carried = (speed: number, t: number) => speed * t * Math.exp(-t / TURNS)
