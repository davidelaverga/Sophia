// How the map is looked at (docs/plans/project-map.md): a point of it in the middle of the free part of the window, and
// how close. Pure; use-camera.ts moves it and writes it to the page.
import type { Box, Chart, Land, Point } from './map-layout.ts'

export interface Camera extends Point {
  k: number
}

/** The stage, and the part of it nothing covers: the path over it, the field under it, the panel beside it. */
export interface View {
  w: number
  h: number
  clear: { left: number; top: number; right: number; bottom: number }
}

export const CLOSEST = 1.7
/** From here in, a piece's title can be read, and the nearest island is the one looked at. */
export const READABLE = 0.56

const middle = (v: View) => ({
  x: v.clear.left + Math.max(0, v.w - v.clear.left - v.clear.right) / 2,
  y: v.clear.top + Math.max(0, v.h - v.clear.top - v.clear.bottom) / 2,
})

const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

/** The camera that shows a whole box, no closer than `most` nor further than `least`. */
export function fit(box: Box, view: View, { least = 0.05, most = 1 }: { least?: number; most?: number } = {}): Camera {
  const w = Math.max(120, view.w - view.clear.left - view.clear.right)
  const h = Math.max(120, view.h - view.clear.top - view.clear.bottom)
  const k = Math.min(w / Math.max(1, box.right - box.left), h / Math.max(1, box.bottom - box.top))
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, k: between(k, least, most) }
}

/** Where the map's origin falls on the stage. */
export function origin(c: Camera, view: View): Point {
  const m = middle(view)
  return { x: m.x - c.x * c.k, y: m.y - c.y * c.k }
}

/** Closer or further, with what is under the pointer staying under it. */
export function zoomAt(c: Camera, view: View, at: Point, by: number, least: number): Camera {
  const k = between(c.k * by, least, CLOSEST)
  const m = middle(view)
  const under = { x: c.x + (at.x - m.x) / c.k, y: c.y + (at.y - m.y) / c.k }
  return { x: under.x - (at.x - m.x) / k, y: under.y - (at.y - m.y) / k, k }
}

export const panBy = (c: Camera, px: Point): Camera => ({ ...c, x: c.x - px.x / c.k, y: c.y - px.y / c.k })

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

/** The island being looked at, once its pieces can be read: the one in the middle, or the nearest to it. */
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
