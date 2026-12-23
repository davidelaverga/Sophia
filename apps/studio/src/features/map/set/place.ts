// Where the meeting room's set is on the page (docs/plans/studio-room.md). The set is a round table, its seats and the wall
// around them, modelled and lit in Blender (tools/room-set/) and seen from one of two places: wide, as from the table's near
// side, and tall, from higher, for a phone. What the page puts in it (a person on their seat, their name on the table, the
// project's own model) is placed by the same eye, so the numbers here are the scene's. In metres: x to the right, y away
// from the person, z up. Pure.
import { focal, rad, type Camera, type View } from '../camera.ts'
import type { Box } from '../map-layout.ts'

export type Which = 'wide' | 'tall'

interface Eye {
  y: number
  z: number
  /** How far down it looks. */
  down: number
  /** Half of what it sees from top to bottom, a metre off; and how much wider than tall that is. */
  half: number
  across: number
}

export const EYES: Record<Which, Eye> = {
  wide: { y: -4.55, z: 1.8, down: rad(9.6), half: Math.tan(rad(24.4)), across: 2 },
  tall: { y: -5.15, z: 3.75, down: rad(33.2), half: Math.tan(rad(41)), across: 1200 / 1920 },
}
export const TABLE = { r: 1.78, z: 0.74 }
/** Her light is over the middle of the table; and how far down the stage that is (app/theme.css has it for the page). */
const HERS = { x: 0, y: 0, z: 1.27 }
const DOWN = 0.42
/** The seats at each side of her, from the one beside her to the nearest: how far round the table each is. From higher they
 * can be farther apart, all round it. */
export const SEATS: Record<Which, readonly number[]> = {
  wide: [26, 45.5, 65, 85].map(rad),
  tall: [28, 55, 82, 109].map(rad),
}
/** How far from the table's edge someone sits. */
const SITS = 0.36

export interface Place3 {
  x: number
  y: number
  z: number
}

/** The set on a stage, in the stage's own pixels; and where that stage begins in the window. */
export interface SetPlace {
  which: Which
  left: number
  top: number
  w: number
  h: number
  /** The stage: how large, and from where in the window. */
  stage: { x: number; y: number; w: number; h: number }
}

/** What the eye sees of a place: how far across and down the picture, 0…1, and how far off it is. */
function seen({ y, z, down, half, across }: Eye, at: Place3) {
  const [dy, dz] = [at.y - y, at.z - z]
  const far = dy * Math.cos(down) - dz * Math.sin(down)
  const up = dy * Math.sin(down) + dz * Math.cos(down)
  return { u: 0.5 + at.x / (2 * far * half * across), v: 0.5 - up / (2 * far * half), far }
}

/** A place on the table, or by it, so far from its middle. */
const round = (turn: number, r: number, z: number): Place3 => ({ x: Math.sin(turn) * r, y: Math.cos(turn) * r, z })

/** From the seat up, and how much of a figure's box is them and not the air around (figure/gather.ts). */
const BODY = { foot: 0.6, tall: 0.94 }

/** A little more than the stage takes, for the eye to move in. */
const SPARE = 1.05
/** How large the room is where there is width for it: of the picture's height, so much is the stage's. */
const FILLS: Record<Which, number> = { wide: 1.42, tall: 1.2 }
/** What someone on the last seat takes to the side of them, in metres. */
const WIDE = 0.34
/** Taller than this for its width and it is seen from higher. */
const TALLER = 1.05

/** The set as a stage has it: her light where the page has hers, and no edge of it in sight. */
export function placeIn(stage: SetPlace['stage']): SetPlace {
  const which = stage.h > stage.w * TALLER ? 'tall' : 'wide'
  const eye = EYES[which]
  const { v } = seen(eye, HERS)
  const covers = SPARE * Math.max((stage.h * DOWN) / v, (stage.h * (1 - DOWN)) / (1 - v), stage.w / eye.across)
  // Every seat is in sight wherever there is room for that: the narrower the stage, the farther the eye.
  const sides = SEATS[which].map((turn) => {
    const at = round(turn, TABLE.r + SITS, BODY.foot)
    return seen(eye, { ...at, x: at.x + WIDE }).u - 0.5
  })
  const h = Math.max(covers, Math.min(stage.h * FILLS[which], stage.w / 2 / Math.max(...sides) / eye.across))
  const w = h * eye.across
  return { which, w, h, left: stage.w / 2 - w / 2, top: stage.h * DOWN - v * h, stage }
}

/** Where on the stage a place of the room is, and how many pixels a metre is there. */
export function onSet({ which, left, top, w, h }: SetPlace, at: Place3) {
  const { u, v, far } = seen(EYES[which], at)
  return { x: left + u * w, y: top + v * h, metre: h / (2 * EYES[which].half * far) }
}

/** Someone on a seat: the middle of them, where they begin over it, how tall they are, and where they end for the eye. */
export interface Sitting {
  x: number
  foot: number
  size: number
  /** The edge of the table before them, or their own foot beside it: their name is under it. */
  ends: number
}

/** Which seat, by its side of her (-1 or 1) and how many from her. */
export function seatOn(place: SetPlace, side: -1 | 1, seat: number): Sitting | null {
  const turn = SEATS[place.which][seat]
  if (turn === undefined) return null
  const at = onSet(place, round(turn * side, TABLE.r + SITS, BODY.foot))
  return {
    x: at.x,
    foot: at.y,
    size: at.metre * BODY.tall,
    ends: Math.min(at.y, edgeAt(place, at.x) ?? at.y),
  }
}

/** How far down the stage the far edge of the table is, straight under a place; null beside the table. */
function edgeAt(place: SetPlace, x: number): number | null {
  const out = (turn: number) => Math.abs(onSet(place, round(turn, TABLE.r, TABLE.z)).x - place.stage.w / 2)
  const goal = Math.abs(x - place.stage.w / 2)
  let [near, far] = [0, Math.PI / 2]
  if (out(far) < goal) return null
  for (let i = 0; i < 18; i += 1) {
    const half = (near + far) / 2
    if (out(half) < goal) near = half
    else far = half
  }
  return onSet(place, round(near, TABLE.r, TABLE.z)).y
}

/** Where on the table, in metres from its middle, the light of someone on a seat falls. */
export const lightOf = (which: Which, side: -1 | 1, seat: number) => {
  const { x, y } = round((SEATS[which][seat] ?? 0) * side, TABLE.r - 0.36, 0)
  return { x, y }
}

/** How far down the stage the near edge of the table ends: under it there is only floor. */
export const underTable = (place: SetPlace) => onSet(place, { x: 0, y: -TABLE.r, z: TABLE.z - 0.09 }).y

/** The part of the table before the person, where the project's model stands: its middle, and how large it can be. */
const MODEL = { y: -1.02, w: 2.2, h: 0.86 }

/** The project's model on the table: the look that has it there, as the set's own eye does. */
export function onTable(place: SetPlace, window: { w: number; h: number }, box: Box): { c: Camera; view: View } {
  const eye = EYES[place.which]
  const lens = place.h / 2 / eye.half
  // The place looked at is where the middle of the picture falls on the table.
  const far = (eye.z - TABLE.z) / Math.sin(eye.down)
  const looked = eye.y + far * Math.cos(eye.down)
  const metre = Math.max((box.right - box.left) / MODEL.w, (box.bottom - box.top) / MODEL.h, 1)
  const c = {
    x: (box.left + box.right) / 2,
    y: (box.top + box.bottom) / 2 - (looked - MODEL.y) * metre,
    k: lens / far / metre,
  }
  const mid = { x: place.stage.x + place.left + place.w / 2, y: place.stage.y + place.top + place.h / 2 }
  const clear = { left: 2 * mid.x - window.w, top: 2 * mid.y - window.h, right: 0, bottom: 0 }
  return { c, view: { ...window, clear, tall: focal(lens), pose: { turn: 0, up: eye.down, held: 1, leans: 0 } } }
}
