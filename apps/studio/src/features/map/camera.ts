// How the model is looked at (docs/plans/project-map.md): a point of it in the middle of the free part of the window, and
// how close. From afar it is seen from a corner and from above, as a model on a table is; going in straightens it, until
// up close its tops face the reader and read as a page. The angle follows from the zoom alone, and the drawing stays
// linear at every angle, so what the pointer is on is always known. Pure; use-camera.ts moves it and writes it out.
import type { Box, Chart, Land, Point } from './map-layout.ts'

export interface Camera extends Point {
  k: number
}

/** The stage, and the part of it nothing covers: the path over it, the field under it, the panel beside it. */
export interface View {
  w: number
  h: number
  clear: { left: number; top: number; right: number; bottom: number }
  /** Always from straight above: the model's heights can't be drawn here (no WebGL). */
  flat?: boolean
}

export const CLOSEST = 1.7
/** From here in the model faces the reader, its pieces can be read, and the nearest goal is the one looked at. */
export const READABLE = 0.72
/** From here out it is seen whole, from its corner. */
export const WHOLE = 0.42

/** The corner it is seen from, and how far down the eye is. */
const TURN = (-25 * Math.PI) / 180
const SQUASH = 0.64
/** How much of a height shows: from the corner as an eye would see it, and up close only enough for an edge. */
const LIFT = { far: Math.sqrt(1 - SQUASH ** 2), near: 0.3 }

const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

/** 1 seen from its corner, 0 facing the reader. */
export function tiltOf(k: number, view: View): number {
  if (view.flat) return 0
  const t = between((READABLE - k) / (READABLE - WHOLE), 0, 1)
  return t * t * (3 - 2 * t)
}

/** The ground as the screen has it: right along x is (a, b), down along y is (c, d), and up is `lift`. */
export interface Plane {
  a: number
  b: number
  c: number
  d: number
  lift: number
  tilt: number
}

export function planeOf(k: number, view: View): Plane {
  const tilt = tiltOf(k, view)
  const turn = TURN * tilt
  const squash = 1 - (1 - SQUASH) * tilt
  return {
    a: Math.cos(turn),
    b: Math.sin(turn) * squash,
    c: -Math.sin(turn),
    d: Math.cos(turn) * squash,
    lift: LIFT.near + (LIFT.far - LIFT.near) * tilt,
    tilt,
  }
}

export const middle = (v: View): Point => ({
  x: v.clear.left + Math.max(0, v.w - v.clear.left - v.clear.right) / 2,
  y: v.clear.top + Math.max(0, v.h - v.clear.top - v.clear.bottom) / 2,
})

/** Where a point of the ground, or one over it, falls on the stage. */
export function onStage(c: Camera, view: View, at: Point, z = 0): Point {
  const p = planeOf(c.k, view)
  const m = middle(view)
  const [x, y] = [at.x - c.x, at.y - c.y]
  return { x: m.x + c.k * (p.a * x + p.c * y), y: m.y + c.k * (p.b * x + p.d * y - p.lift * z) }
}

/** The step on the ground that a step on the screen is. */
function onGround(k: number, view: View, px: Point): Point {
  const p = planeOf(k, view)
  const size = (p.a * p.d - p.b * p.c) * k
  return { x: (p.d * px.x - p.c * px.y) / size, y: (p.a * px.y - p.b * px.x) / size }
}

/** Where the map's origin falls on the stage. */
export const origin = (c: Camera, view: View): Point => onStage(c, view, { x: 0, y: 0 })

/** The camera that shows a whole box, no closer than `most` nor further than `least`. */
export function fit(box: Box, view: View, { least = 0.05, most = 1 }: { least?: number; most?: number } = {}): Camera {
  const w = Math.max(120, view.w - view.clear.left - view.clear.right)
  const h = Math.max(120, view.h - view.clear.top - view.clear.bottom)
  const [bw, bh] = [box.right - box.left, box.bottom - box.top]
  const fits = (k: number) => {
    const p = planeOf(k, view)
    return (
      k * (Math.abs(p.a) * bw + Math.abs(p.c) * bh) <= w + 0.5 &&
      k * (Math.abs(p.b) * bw + Math.abs(p.d) * bh) <= h + 0.5
    )
  }
  // The box's own size on the screen changes as it turns, so the closest look that holds it is searched for from near.
  let k = most
  while (k > least && !fits(k)) k *= 0.995
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, k: between(k, least, most) }
}

/** Closer or further, with what is under the pointer staying under it. */
export function zoomAt(c: Camera, view: View, at: Point, by: number, least: number): Camera {
  const k = between(c.k * by, least, CLOSEST)
  const m = middle(view)
  const px = { x: at.x - m.x, y: at.y - m.y }
  const before = onGround(c.k, view, px)
  const after = onGround(k, view, px)
  return { x: c.x + before.x - after.x, y: c.y + before.y - after.y, k }
}

export function panBy(c: Camera, view: View, px: Point): Camera {
  const by = onGround(c.k, view, px)
  return { ...c, x: c.x - by.x, y: c.y - by.y }
}

/** Never further than the edge of the map: there is always some of it in sight. */
export const held = (c: Camera, box: Box): Camera => ({
  ...c,
  x: between(c.x, box.left, box.right),
  y: between(c.y, box.top, box.bottom),
})

const settle = (t: number) => 1 - (1 - t) ** 4

/**
 * On the way from one look to another. The zoom goes by ratio, and the place by what the zoom has uncovered, so going in
 * heads straight for one point, as leaning in does, with no swing sideways.
 */
export function onTheWay(from: Camera, to: Camera, t: number): Camera {
  if (t >= 1) return to
  const e = settle(Math.max(0, t))
  const k = from.k * (to.k / from.k) ** e
  const u = Math.abs(to.k / from.k - 1) < 0.02 ? e : (1 / k - 1 / from.k) / (1 / to.k - 1 / from.k)
  return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u, k }
}

const away = (box: Box, p: Point) =>
  Math.hypot(Math.max(box.left - p.x, 0, p.x - box.right), Math.max(box.top - p.y, 0, p.y - box.bottom))

/** The goal being looked at, once its pieces can be read: the one in the middle, or the nearest to it. */
export function landInSight(c: Camera, chart: Chart): Land | null {
  if (c.k < READABLE) return null
  const [nearest] = chart.lands.toSorted(
    (a, b) => away(a.box, c) - away(b.box, c) || Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y),
  )
  return nearest && away(nearest.box, c) < 260 ? nearest : null
}

export type Way = 'left' | 'right' | 'up' | 'down'

/** The nearest one that way, for the arrow keys: nearer along the way counts more than nearer across it. */
export function nextThatWay<T extends Point>(from: Point, all: readonly T[], way: Way): T | null {
  const along = (p: Point) => ({ left: from.x - p.x, right: p.x - from.x, up: from.y - p.y, down: p.y - from.y })[way]
  const across = (p: Point) => Math.abs(way === 'left' || way === 'right' ? p.y - from.y : p.x - from.x)
  const cost = (p: Point) => along(p) + across(p) * 2.2
  return all.filter((p) => along(p) > 4).toSorted((a, b) => cost(a) - cost(b))[0] ?? null
}
