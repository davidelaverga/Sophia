// How the room lies about what is on the map (docs/plans/studio-room.md). The map is one plane that everything stands on; the
// room is put round it so that this plane is its table, or its board. A change from one to the other is a move of the eye in
// the room: what is on the map is seen by the map's camera all the way, and the room by an eye that goes from where it has
// been to where it will be. In the map's terms with y up, so that nothing is mirrored. Pure.
import { middle, planeOf, type Camera, type View } from '../camera.ts'
import { BOARD, TABLE, type Eye, type Lay, type Place3 } from './place.ts'

type Three = readonly [number, number, number]
/** Three ways, one after another: where to the right, up and toward the eye are; or the room's own three. */
type Ways = readonly [Three, Three, Three]

/** A place p of the room is at `metre` times p, turned, and off by `at`. `turned` has the room's three ways as the map has them. */
export interface Lie {
  metre: number
  turned: Ways
  at: Three
}

const dot = (a: Three, b: Three) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Three, b: Three): Three => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const sum = (a: Three, b: Three, by = 1): Three => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by]
const unit = (a: Three): Three => {
  const long = Math.hypot(...a) || 1
  return [a[0] / long, a[1] / long, a[2] / long]
}
/** So much of each way. */
const made = ([x, y, z]: Ways, [a, b, c]: Three): Three => sum(sum(sum([0, 0, 0], x, a), y, b), z, c)
/** The other way round: how much of each it is. */
const told = ([x, y, z]: Ways, a: Three): Three => [dot(x, a), dot(y, a), dot(z, a)]

/** What lies on the wood is this far over it, in metres, or a shadow would be half in it. */
const AIR = 0.0012

/** The map is the top of the table. */
export const onTable = ({ metre, x, y }: Lay): Lie => ({
  metre,
  turned: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  at: [x, -y, -(TABLE.z + AIR) * metre],
})

/** The map is the face of the board: down it is down the map, and what stands on the map stands out from it. */
export const onBoard = ({ metre, x, y }: Lay): Lie => ({
  metre,
  turned: [
    [1, 0, 0],
    [0, 0, -1],
    [0, 1, 0],
  ],
  at: [x, -y - BOARD.z * metre, (BOARD.y - AIR) * metre],
})

/** The shelves on the wall at the left: what is kept for the reports, from the foot of the first of them. In metres. */
export const SHELF = { x: -5, y: 0.125, z: 2.003, w: 3.25, step: 0.68, rows: 2 }

/** The map is upright on them, as one sees them from the table: across it is along the wall, and what stands comes out of it. */
export const onShelf = ({ metre, x, y }: Lay): Lie => ({
  metre,
  turned: [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
  at: [x - SHELF.y * metre, -y - SHELF.z * metre, -SHELF.x * metre],
})

/** The ledge under the windows: how far from the middle of the room what stands on it is, how far round, how high, and how
 * much of it is straight enough for things to stand in a line. */
export const LEDGE = { away: 5.12, round: (232.5 * Math.PI) / 180, z: 0.824, w: 3.75 }
const OUT = { x: Math.cos(LEDGE.round), y: Math.sin(LEDGE.round) }
/** The middle of what stands there. */
export const ON_LEDGE = { x: OUT.x * LEDGE.away, y: OUT.y * LEDGE.away, z: LEDGE.z }

/** The map is upright on it, seen from the table towards the window. */
export const onLedge = ({ metre, x, y }: Lay): Lie => ({
  metre,
  turned: [
    [OUT.y, 0, -OUT.x],
    [-OUT.x, 0, -OUT.y],
    [0, 1, 0],
  ],
  at: [x, -y - LEDGE.z * metre, LEDGE.away * metre],
})

export const sameLie = (a: Lie, b: Lie) =>
  a.metre === b.metre &&
  a.at.every((n, i) => n === b.at[i]) &&
  a.turned.every((w, i) => dot(w, b.turned[i] ?? w) > 0.99999)

/** An eye: where it is, and its three ways. */
export interface Eye3 {
  at: Three
  ways: Ways
}

function eyeOf(c: Camera, view: View): Eye3 {
  const { a, c: down, toEye, far } = planeOf(c, view)
  const back: Three = [toEye[0], -toEye[1], toEye[2]]
  const right: Three = [a, -down, 0]
  return { at: sum([c.x, -c.y, 0], back, far / c.k), ways: [right, cross(back, right), back] }
}

const inRoom = ({ metre, turned, at }: Lie, eye: Eye3): Eye3 => {
  const [x, y, z] = told(turned, sum(eye.at, at, -1))
  return {
    at: [x / metre, y / metre, z / metre],
    ways: [told(turned, eye.ways[0]), told(turned, eye.ways[1]), told(turned, eye.ways[2])],
  }
}

/** Where in the room the map is looked at from, and which way. */
export const eye3In = (lie: Lie, c: Camera, view: View): Eye3 => inRoom(lie, eyeOf(c, view))

/** From the eye through a place of the window, in the room: where it sets out, and which way. */
export function rayIn(lie: Lie, c: Camera, view: View, px: { x: number; y: number }): { from: Three; way: Three } {
  const { at, ways } = eye3In(lie, c, view)
  const mid = middle(view)
  const [right, up, back] = ways
  const on = made([right, up, back], [px.x - mid.x, mid.y - px.y, -planeOf(c, view).far])
  return { from: at, way: unit(on) }
}

/** Where in the room the map is looked at from. */
export function eyeIn(lie: Lie, c: Camera, view: View): Place3 {
  const [x, y, z] = inRoom(lie, eyeOf(c, view)).at
  return { x, y, z }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const between3 = (a: Three, b: Three, t: number): Three => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]

/** Someone's own, as they sit or stand there. */
export function atSeat({ x, y, z, turn, down }: Eye): Eye3 {
  const [s, c, sd, cd] = [Math.sin(turn), Math.cos(turn), Math.sin(down), Math.cos(down)]
  const [back, right]: [Three, Three] = [
    [-s * cd, -c * cd, sd],
    [c, -s, 0],
  ]
  return { at: [x, y, z], ways: [right, cross(back, right), back] }
}

/** Part of the way from one to another, turning straight over. */
export function eyeBetween(a: Eye3, b: Eye3, t: number): Eye3 {
  const back = unit(between3(a.ways[2], b.ways[2], t))
  const right = unit(cross(between3(a.ways[1], b.ways[1], t), back))
  return { at: between3(a.at, b.at, t), ways: [right, cross(back, right), back] }
}

/** From where the eye was as it set out, and how large the room was about the map. */
export interface Left {
  eye: Eye3
  metre: number
  /** Its lens, in pixels, where it is known; and that it was outside, over the walls. */
  focal?: number | undefined
  out?: boolean | undefined
}

/** Where the eye was in a room that lies so, for the next to set out from. */
export const leftBy = (lie: Lie, { c, view, out }: { c: Camera; view: View; out: boolean }): Left => ({
  eye: eye3In(lie, c, view),
  metre: lie.metre,
  focal: planeOf(c, view).far,
  out,
})

/** What an eye has before it, no farther off than across the room: it goes round that. */
const BEFORE = { z: 1, far: 6 }
function beforeEye({ at, ways }: Eye3, out: boolean): { place: Three; off: number } {
  const down = ways[2][2]
  const off = Math.min(down > 0.02 ? (at[2] - BEFORE.z) / down : BEFORE.far, out ? Infinity : BEFORE.far)
  return { place: sum(at, ways[2], -Math.max(1, off)), off: Math.max(1, off) }
}

/** Between inside and outside: with what is before it always in sight, as much larger or smaller in each part of the way, and
 * so from as far off as its lens has that. */
function outOrIn(was: Left, will: Eye3, t: number, { focal, out }: { focal: number; out: boolean }): Eye3 {
  const { ways } = eyeBetween(was.eye, will, t)
  const [a, b] = [beforeEye(was.eye, was.out === true), beforeEye(will, out)]
  const [near, far] = [(was.focal ?? focal) / a.off, focal / b.off]
  const large = Math.exp(mix(Math.log(near), Math.log(far), t))
  // From one place to the other as fast as it grows small: the room one comes out of stays where it is.
  const goes = Math.abs(near - far) < 1e-6 ? t : (1 / large - 1 / near) / (1 / far - 1 / near)
  return { at: sum(between3(a.place, b.place, goes), ways[2], focal / large), ways }
}

/** On its way it stays over the table, as someone who gets up from it does. */
const OVER = 1.42
const over = ([x, y, z]: Three, by: number): Three => [x, y, z + Math.max(0, OVER - z) * by]
/** The map's own camera is on its way too, and may be anywhere: until it is all but there, the eye keeps to these walls. */
const WITHIN = [
  [-3.2, 3.2],
  [-6.6, 4.2],
  [OVER, 6.6],
] as const
const NEARLY = 0.86
const within = (at: Three, t: number): Three => {
  const free = Math.min(1, Math.max(0, (t - NEARLY) / (1 - NEARLY)))
  const [x, y, z] = at.map((n, i) => {
    const [low, high] = WITHIN[i] ?? [n, n]
    return mix(Math.min(high, Math.max(low, n)), n, free * free * (3 - 2 * free))
  })
  return [x ?? 0, y ?? 0, z ?? OVER]
}

/** Part of the way from there to where this look at the map is in the room that lies so. `out`: that is outside of it, over
 * its walls, and they keep nobody in. */
export function lieBetween(
  was: Left,
  to: Lie,
  t: number,
  { c, view, out = false }: { c: Camera; view: View; out?: boolean },
): Lie {
  if (t >= 1) return to
  const eye = eyeOf(c, view)
  const seen = inRoom(to, eye)
  const will = out ? seen : { ...seen, at: within(seen.at, t) }
  const round = out || was.out ? outOrIn(was, will, t, { focal: planeOf(c, view).far, out }) : null
  // The way it looks goes straight over, and its right stays level with that.
  const { ways } = round ?? eyeBetween(was.eye, will, t)
  const metre = Math.exp(mix(Math.log(was.metre), Math.log(to.metre), t))
  // What turns the eye it is in the room into the eye the map has.
  const turned: Ways = [
    made(eye.ways, told(ways, [1, 0, 0])),
    made(eye.ways, told(ways, [0, 1, 0])),
    made(eye.ways, told(ways, [0, 0, 1])),
  ]
  const at = over(round?.at ?? between3(was.eye.at, will.at, t), Math.min(1, t * 6, (1 - t) * 6))
  return { metre, turned, at: sum(eye.at, made(turned, at), -metre) }
}

/** Another room as this one is, so many metres from it. */
export const beside = (lie: Lie, { x, y }: { x: number; y: number }): Lie => ({
  ...lie,
  at: sum(lie.at, made(lie.turned, [x, y, 0]), lie.metre),
})

/** Where a place of the room is on the map, and how high over it. */
export function onMapFrom({ metre, turned, at }: Lie, { x, y, z }: Place3) {
  const [mx, my, mz] = sum(at, made(turned, [x, y, z]), metre)
  return { x: mx, y: -my, z: mz }
}

/** Where in the room a place of the map is, on the plane the map lies on. */
export function fromMap({ metre, turned, at }: Lie, { x, y }: { x: number; y: number }): Place3 {
  const [rx, ry, rz] = told(turned, sum([x, -y, 0], at, -1))
  return { x: rx / metre, y: ry / metre, z: rz / metre }
}

/** The same for the card (scene/hall-shader.ts), one column after another. */
export const matrixOf = ({ metre, turned, at }: Lie): number[] => [
  ...turned.flatMap(([x, y, z]) => [x * metre, -y * metre, z * metre, 0]),
  at[0],
  -at[1],
  at[2],
  1,
]
