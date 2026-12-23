// The person's own eye in the Studio's set (docs/plans/studio-room.md): it turns to one side, comes nearer, and goes back to
// its seat. The set is a picture of a room, so turning is moving over it and coming nearer is a longer lens; it never goes
// past the edge of what there is. Where nobody moves it, it leans a little to who speaks. Pure.
import type { SetPlace } from './place.ts'

/** How far it has turned, in the stage's pixels, and how much nearer it is than one's seat. */
export interface Eye {
  x: number
  y: number
  z: number
}

export const AT_SEAT: Eye = { x: 0, y: 0, z: 1 }
/** As near as the picture bears. */
const NEAREST = 1.75
/** With someone one went to; and by itself, to who speaks, and to Sophia. */
const WITH = 1.55
const LEANS = { by: 0.16, z: 1.05, her: 1.035 }
/** Where on the stage someone one is with is, down it: over the dock, their name with them. */
const HELD = 0.46

const between = (n: number, low: number, high: number) =>
  Math.min(Math.max(n, Math.min(low, high)), Math.max(low, high))

/** Her light: what is there stays there as one comes nearer. */
export const middleOf = ({ stage }: SetPlace) => ({ x: stage.w / 2, y: stage.h * 0.42 })

/** No edge of the picture is ever in sight. */
export function kept({ x, y, z }: Eye, place: SetPlace): Eye {
  const near = between(z, 1, NEAREST)
  const m = middleOf(place)
  const ends = (from: number, size: number, at: number, all: number) =>
    [all - (at + (from + size - at) * near), -(at + (from - at) * near)] as const
  const [x0, x1] = ends(place.left, place.w, m.x, place.stage.w)
  const [y0, y1] = ends(place.top, place.h, m.y, place.stage.h)
  return { x: between(x, x0, x1), y: between(y, y0, y1), z: near }
}

/** Nearer or farther by so many times, with what is under the pointer staying under it. */
export function nearer(eye: Eye, by: number, at: { x: number; y: number }, place: SetPlace): Eye {
  const z = between(eye.z * by, 1, NEAREST)
  const m = middleOf(place)
  const grown = z / eye.z
  return kept({ z, x: at.x - m.x - (at.x - m.x - eye.x) * grown, y: at.y - m.y - (at.y - m.y - eye.y) * grown }, place)
}

/** With someone: their face in the middle. `at` is where they are from one's seat. */
export function withThem(at: { x: number; y: number }, place: SetPlace): Eye {
  const m = middleOf(place)
  return kept(
    { z: WITH, x: place.stage.w / 2 - m.x - (at.x - m.x) * WITH, y: place.stage.h * HELD - m.y - (at.y - m.y) * WITH },
    place,
  )
}

/** By itself: a little to who speaks, a little nearer to her while she does. */
export function leaning(speaks: { x: number } | null, she: boolean, place: SetPlace): Eye {
  if (speaks) return kept({ x: (middleOf(place).x - speaks.x) * LEANS.by, y: 0, z: LEANS.z }, place)
  return she ? { x: 0, y: 0, z: LEANS.her } : AT_SEAT
}

/** Where a place of the stage is for an eye. */
export const seenFrom = ({ x, y, z }: Eye, at: { x: number; y: number }, place: SetPlace) => {
  const m = middleOf(place)
  return { x: m.x + (at.x - m.x) * z + x, y: m.y + (at.y - m.y) * z + y }
}

/** On its way: how much of it is left after so long. The hand is followed closely; by itself it goes slowly. */
const PACE = { hand: 70, goes: 260, leans: 900 }
export type How = keyof typeof PACE
const THERE = { px: 0.15, z: 0.0004 }

export function toward(is: Eye, to: Eye, dt: number, how: How): Eye {
  const by = 1 - Math.exp(-dt / PACE[how])
  const step = (a: number, b: number, least: number) => (Math.abs(b - a) < least ? b : a + (b - a) * by)
  return { x: step(is.x, to.x, THERE.px), y: step(is.y, to.y, THERE.px), z: step(is.z, to.z, THERE.z) }
}
export const sameEye = (a: Eye, b: Eye) => a.x === b.x && a.y === b.y && a.z === b.z
