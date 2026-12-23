// How the model is looked at (docs/plans/project-map.md): a point of it in the middle of the free part of the window, and
// how close. It is seen through a lens, as a model on a table is by an eye over it: what is nearer is larger. From afar the
// eye is at its corner; going in it rises, until up close it is nearly over the pieces and they read as a page. Where the
// eye is follows from the zoom, so what the pointer is on is always known. Pure; use-camera.ts moves it and writes it out.
import { union, type Box, type Chart, type Land, type Point } from './map-layout.ts'

export interface Camera extends Point {
  k: number
  /** How far the head has leaned with the pointer, -1…1 each way. It moves the eye, never the place looked at. */
  lean?: Point
}

/** The stage, and the part of it nothing covers: the path over it, the field under it, the panel beside it. */
export interface View {
  w: number
  h: number
  clear: { left: number; top: number; right: number; bottom: number }
  /** Always from straight above: the model's heights can't be drawn here (no WebGL). */
  flat?: boolean
  /** Always from there, however near: as a section of the app looks at it (world/poses.ts). */
  pose?: Pose
  /** How tall the lens takes the stage to be, where the stage is not the whole of what is drawn. */
  tall?: number
  /** Between how far down the stage what stands on the floor is seen; all the way where that isn't said. */
  sight?: { from: number; to: number }
}

/** Where the eye is, how far round and how far up from the table; and how much of that holds against the zoom's own, 0…1. */
export interface Pose {
  turn: number
  up: number
  held: number
  /** How much of the head's lean it takes; all of it where that isn't said. */
  leans?: number
}

export const CLOSEST = 1.7
/** From here in the pieces can be read, and the nearest goal is the one looked at. */
export const READABLE = 0.72
/** From here out it is seen whole, from its corner. */
export const WHOLE = 0.42

export const rad = (degrees: number) => (degrees * Math.PI) / 180

/** Where the eye is: how far round, and how far up from the table. */
const EYE = {
  far: { turn: rad(-25), up: rad(39) },
  near: { turn: 0, up: rad(78) },
}
/** How far the head leans with the pointer, at each end. */
const LEAN = { far: { turn: rad(3.9), up: rad(2.5) }, near: { turn: rad(0.7), up: rad(0.9) } }
/** The lens: how far off the eye is, in window heights. Up close it is longer, so that words stay square. */
const LENS = { far: 1.62, near: 2.5 }

const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** 1 seen from its corner, 0 from over it. */
export function tiltOf(k: number, view: View): number {
  if (view.flat) return 0
  const t = between((READABLE - k) / (READABLE - WHOLE), 0, 1)
  return mix(t * t * (3 - 2 * t), 1, view.pose?.held ?? 0)
}

/**
 * The ground as the screen has it, for a unit at zoom 1: right along x is (a, b), down along y is (c, d), and up is `lift`.
 * `toEye` is the way to the eye, and `far` how many pixels off it is: what is a tenth of that nearer is a ninth larger.
 */
export interface Plane {
  a: number
  b: number
  c: number
  d: number
  lift: number
  tilt: number
  toEye: readonly [number, number, number]
  far: number
}

const FLAT: Plane = { a: 1, b: 0, c: 0, d: 1, lift: 0, tilt: 0, toEye: [0, 0, 1], far: Infinity }

export function planeOf({ k, lean = { x: 0, y: 0 } }: Pick<Camera, 'k' | 'lean'>, view: View): Plane {
  if (view.flat) return FLAT
  const tilt = tiltOf(k, view)
  const pose = view.pose ?? { ...EYE.far, held: 0 }
  const leans = pose.leans ?? 1
  const turn =
    mix(mix(EYE.near.turn, EYE.far.turn, tilt), pose.turn, pose.held) -
    lean.x * leans * mix(LEAN.near.turn, LEAN.far.turn, tilt)
  const up =
    mix(mix(EYE.near.up, EYE.far.up, tilt), pose.up, pose.held) + lean.y * leans * mix(LEAN.near.up, LEAN.far.up, tilt)
  const [sin, cos] = [Math.sin(up), Math.cos(up)]
  return {
    a: Math.cos(turn),
    b: Math.sin(turn) * sin,
    c: -Math.sin(turn),
    d: Math.cos(turn) * sin,
    lift: cos,
    tilt,
    toEye: [Math.sin(turn) * cos, Math.cos(turn) * cos, sin],
    far: tallOf(view) * mix(LENS.near, LENS.far, tilt),
  }
}

/** How tall a lens takes the stage to be that is so many pixels long, for a pose that holds. */
export const focal = (pixels: number) => pixels / LENS.far

const tallOf = (view: View) => view.tall ?? Math.max(view.h, view.w * 0.6)

/** One look on its way to being another: the free part of the window, the lens and the eye go together. */
export function viewBetween(a: View, b: View, t: number): View {
  if (t >= 1 || a.flat || b.flat) return b
  const side = (at: keyof View['clear']) => mix(a.clear[at], b.clear[at], t)
  // The zoom's own eye is no pose of its own: it lets go of the other's, from wherever that is.
  const [from, to] = [a.pose ?? { ...EYE.far, ...b.pose, held: 0 }, b.pose ?? { ...EYE.far, ...a.pose, held: 0 }]
  return {
    w: b.w,
    h: b.h,
    tall: mix(tallOf(a), tallOf(b), t),
    clear: { left: side('left'), top: side('top'), right: side('right'), bottom: side('bottom') },
    pose: {
      turn: mix(from.turn, to.turn, t),
      up: mix(from.up, to.up, t),
      held: mix(from.held, to.held, t),
      ...((from.leans !== undefined || to.leans !== undefined) && {
        leans: mix(from.leans ?? 1, to.leans ?? 1, t),
      }),
    },
    ...(b.sight && { sight: b.sight }),
  }
}

/** A stage's look, for a drawing that fills the window the stage stands in; or, by the other way, back. */
export function viewMoved(view: View, by: Point, size: { w: number; h: number }): View {
  const { clear } = view
  return {
    ...view,
    ...size,
    tall: tallOf(view),
    ...(view.sight && { sight: { from: view.sight.from + by.y, to: view.sight.to + by.y } }),
    clear: {
      left: clear.left + by.x,
      top: clear.top + by.y,
      right: size.w - (view.w - clear.right + by.x),
      bottom: size.h - (view.h - clear.bottom + by.y),
    },
  }
}

export const middle = (v: View): Point => ({
  x: v.clear.left + Math.max(0, v.w - v.clear.left - v.clear.right) / 2,
  y: v.clear.top + Math.max(0, v.h - v.clear.top - v.clear.bottom) / 2,
})

/** Nothing is ever as near as the eye. */
const NEAREST = 0.12

/** How far a point is from the eye, as a part of how far the place looked at is: it is drawn that much smaller. */
export function awayOf(p: Plane, k: number, x: number, y: number, z: number): number {
  const [ex, ey, ez] = p.toEye
  return Math.max(NEAREST, 1 - (k / p.far) * (ex * x + ey * y + ez * z))
}

/** Where a point of the ground, or one over it, falls on the stage. */
export function onStage(c: Camera, view: View, at: Point, z = 0): Point {
  const p = planeOf(c, view)
  const m = middle(view)
  const [x, y] = [at.x - c.x, at.y - c.y]
  const size = c.k / awayOf(p, c.k, x, y, z)
  return { x: m.x + size * (p.a * x + p.c * y), y: m.y + size * (p.b * x + p.d * y - p.lift * z) }
}

const LEVEL: readonly [number, number] = [0, 0]

/**
 * Where a place falls for this look, and how what is written there lies: as the ground does at that very place, which
 * through a lens is a little different at each. The four are a matrix's own, for the page. `lean` is how much higher it is
 * for each step to the right and towards the person, where it isn't level (scene/tween.ts).
 */
export function lieOf(c: Camera, view: View) {
  const p = planeOf(c, view)
  const m = middle(view)
  const [wx, wy] = [(-p.toEye[0] * c.k) / p.far, (-p.toEye[1] * c.k) / p.far]
  const wz = (-p.toEye[2] * c.k) / p.far
  return (
    x: number,
    y: number,
    z = 0,
    [ux, uy]: readonly [number, number] = LEVEL,
  ): { at: Point; lies: readonly [number, number, number, number] } => {
    const at = onStage(c, view, { x, y }, z)
    const w = awayOf(p, c.k, x - c.x, y - c.y, z)
    const [sx, sy] = [at.x - m.x, at.y - m.y]
    // What a step up is on the stage, of which a step along what leans has a part.
    const [zx, zy] = [-sx * wz, -p.lift * c.k - sy * wz]
    const lies = [
      p.a * c.k - sx * wx + ux * zx,
      p.b * c.k - sy * wx + ux * zy,
      p.c * c.k - sx * wy + uy * zx,
      p.d * c.k - sy * wy + uy * zy,
    ] as const
    return { at, lies: [lies[0] / w, lies[1] / w, lies[2] / w, lies[3] / w] }
  }
}

/** What of the ground, or of a floor over it, is under a point of the stage: from the place looked at. */
function under(c: Camera, view: View, px: Point, z = 0): Point {
  const p = planeOf(c, view)
  const m = middle(view)
  const [sx, sy] = [px.x - m.x, px.y - m.y]
  const [ex, ey, ez] = p.toEye
  const [a, b] = [p.a + (sx * ex) / p.far, p.c + (sx * ey) / p.far]
  const [e, d] = [p.b + (sy * ex) / p.far, p.d + (sy * ey) / p.far]
  const [u, v] = [sx * (1 / c.k - (ez * z) / p.far), sy * (1 / c.k - (ez * z) / p.far) + p.lift * z]
  const size = a * d - b * e
  return { x: (d * u - b * v) / size, y: (a * v - e * u) / size }
}

/** The place on the map, at a height, that a point of the stage is over. */
export function onMap(c: Camera, view: View, px: Point, z = 0): Point {
  const at = under(c, view, px, z)
  return { x: c.x + at.x, y: c.y + at.y }
}

/** Where boxes on the map fall on the stage, all together: through a lens that is less than the box around them does. */
export function onStageAll(c: Camera, view: View, boxes: readonly Box[]): Box {
  const at = boxes.flatMap((b) =>
    [b.left, b.right].flatMap((x) => [b.top, b.bottom].map((y) => onStage(c, view, { x, y }))),
  )
  const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)]
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) }
}

/** The camera at this zoom with the boxes in the middle as the screen has them, which through a lens is not their own. */
function centred(boxes: readonly Box[], view: View, k: number): { c: Camera; at: Box } {
  const m = middle(view)
  const box = union(boxes)
  let c: Camera = { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, k }
  let at = onStageAll(c, view, boxes)
  for (let i = 0; i < 4; i += 1) {
    c = { ...onMap(c, view, { x: (at.left + at.right) / 2, y: (at.top + at.bottom) / 2 }), k }
    at = onStageAll(c, view, boxes)
    if (Math.abs(at.left + at.right - 2 * m.x) + Math.abs(at.top + at.bottom - 2 * m.y) < 0.5) break
  }
  return { c, at }
}

/** The camera that shows the whole of some boxes, or all their height, no closer than `most` nor further than `least`. */
export function fit(
  boxes: readonly Box[],
  view: View,
  { least = 0.05, most = 1, tall = false }: { least?: number; most?: number; tall?: boolean } = {},
): Camera {
  const w = Math.max(120, view.w - view.clear.left - view.clear.right)
  const h = Math.max(120, view.h - view.clear.top - view.clear.bottom)
  const fits = (k: number) => {
    const { at } = centred(boxes, view, k)
    return (tall || at.right - at.left <= w + 0.5) && at.bottom - at.top <= h + 0.5
  }
  // Their size on the screen changes as the eye goes round them, so the closest look that holds them is searched
  // for from near, by steps and then between the last two.
  let [k, near] = [most, most]
  while (k > least && !fits(k)) [near, k] = [k, k * 0.97]
  for (let i = 0; i < 6 && k > least && near > k; i += 1) {
    const half = (k + near) / 2
    if (fits(half)) k = half
    else near = half
  }
  return centred(boxes, view, between(k, least, most)).c
}

/** Closer or further, with what is under the pointer staying under it. */
export function zoomAt(c: Camera, view: View, at: Point, by: number, least: number): Camera {
  const next = { ...c, k: between(c.k * by, least, CLOSEST) }
  const [before, after] = [under(c, view, at), under(next, view, at)]
  return { ...next, x: c.x + before.x - after.x, y: c.y + before.y - after.y }
}

/** The map taken by one point of the stage and carried to another. */
export function carry(c: Camera, view: View, from: Point, to: Point): Camera {
  const [before, after] = [under(c, view, from), under(c, view, to)]
  return { ...c, x: c.x + before.x - after.x, y: c.y + before.y - after.y }
}

/** Never further than the edge of the map: there is always some of it in sight. */
export const held = (c: Camera, box: Box): Camera => ({
  ...c,
  x: between(c.x, box.left, box.right),
  y: between(c.y, box.top, box.bottom),
})

/** Off gently, and most of the way there soon: the last of it is spent settling. */
export const ease = (t: number) => mix(t * t * (3 - 2 * t), 1 - (1 - t) ** 3.4, 0.62)

/** How much of the map a window holds at zoom 1, for the arc of a flight; and how readily one rises. */
const SPAN = 1300
const RISE = 1.22

export interface Path {
  /** How long it is, as the eye takes it: twice as close is as far as a window across. */
  length: number
  at: (t: number) => Camera
}

/**
 * The way from one look to another. A place far off is flown to: up until both are in sight, across, and down again,
 * by the shortest path the eye can follow (van Wijk and Nuij, «Smooth and efficient zooming and panning», 2003).
 */
export function pathOf(from: Camera, to: Camera): Path {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const far = Math.hypot(dx, dy)
  const [w0, w1] = [SPAN / from.k, SPAN / to.k]
  const by = RISE ** 2
  const at = (t: number, u: number, w: number): Camera =>
    t >= 1 ? to : { x: from.x + dx * u, y: from.y + dy * u, k: SPAN / w }
  if (far < 1) {
    const grows = Math.log(w1 / w0)
    return { length: Math.abs(grows) / RISE, at: (t) => at(t, ease(t), w0 * Math.exp(grows * ease(t))) }
  }
  const start = (w1 ** 2 - w0 ** 2 + by ** 2 * far ** 2) / (2 * w0 * by * far)
  const end = (w1 ** 2 - w0 ** 2 - by ** 2 * far ** 2) / (2 * w1 * by * far)
  const [r0, r1] = [-Math.asinh(start), -Math.asinh(end)]
  const length = (r1 - r0) / RISE
  return {
    length,
    at: (t) => {
      const r = r0 + RISE * length * ease(Math.max(0, t))
      const u = (w0 / (by * far)) * (Math.cosh(r0) * Math.tanh(r) - Math.sinh(r0))
      return at(t, u, (w0 * Math.cosh(r0)) / Math.cosh(r))
    },
  }
}

/** How long a flight takes: longer the further, never long. */
export const timeOf = ({ length }: Path): number => between(420 + 430 * length, 520, 1300)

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
