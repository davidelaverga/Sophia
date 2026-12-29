// Where the meeting room is on the page (docs/plans/studio-room.md): a round table, its seats and the wall around them,
// modelled and lit in Blender (tools/room-set/) and looked at from one of two places to begin with: wide, as from the
// table's near side, and tall, from higher, for a phone. What the page puts in it (a person's name, the project's own model)
// is placed by the same eye, so the numbers here are the scene's. In metres: x to the right, y away from the person, z up.
// Pure.
import { focal, rad, type Camera, type View } from '../camera.ts'
import type { Box } from '../map-layout.ts'

export type Which = 'wide' | 'tall'

/** Where someone looks from, and which way: so far round to the right, and so far down. */
export interface Eye {
  x: number
  y: number
  z: number
  turn: number
  down: number
}

/** Half of what it sees from top to bottom, a metre off; and how much wider than tall that is. */
interface Lens {
  half: number
  across: number
}

export const SEATED: Record<Which, Eye> = {
  wide: { x: 0, y: -4.55, z: 1.8, turn: 0, down: rad(9.6) },
  tall: { x: 0, y: -4.5, z: 3.78, turn: 0, down: rad(36) },
}
export const LENS: Record<Which, Lens> = {
  wide: { half: Math.tan(rad(24.4)), across: 2 },
  tall: { half: Math.tan(rad(41)), across: 1200 / 1920 },
}
export const TABLE = { r: 1.78, z: 0.74 }
/** Her light is over the middle of the table; and how far down the stage that is (app/theme.css has it for the page). */
export const HERS = { x: 0, y: 0, z: 1.27 }
export const DOWN = 0.42
/** The board on the wall: its face, its middle, and how large it is, in metres. */
export const BOARD = { y: 5.095, z: 2.03, w: 4.7, h: 1.94 }
/** The middle of what is said, on the board behind her. */
export const SAID = { x: 0, y: 5.09, z: 2.2 }
/** The seats at each side of her, from the one beside her to the nearest: how far round the table each is. From higher the
 * nearest one is in sight too, and they are farther apart. */
export const SEATS: Record<Which, readonly number[]> = {
  wide: [26, 45.5, 65, 85].map(rad),
  tall: [26, 65, 85, 111].map(rad),
}
/** Where round the table each chair stands (tools/room-set/meeting.py), as a way from its middle: one for every seat of
 * either way of looking at it. */
export const CHAIR_WAYS = [26, 45.5, 65, 85, 111].flatMap((turn) =>
  [-1, 1].map((side) => ({ x: Math.sin(rad(turn)) * side, y: Math.cos(rad(turn)) })),
)
/** How far from the table's edge someone sits. */
const SITS = 0.36

export interface Place3 {
  x: number
  y: number
  z: number
}

/** What a stage has the room by: the picture an eye sees, in the stage's own pixels; and where that stage begins in the window. */
export interface SetPlace {
  which: Which
  left: number
  top: number
  w: number
  h: number
  /** The stage: how large, and from where in the window. */
  stage: { x: number; y: number; w: number; h: number }
}

/** What an eye sees of a place: how far to its right, how far up, and how far off. */
export function seen({ x, y, z, turn, down }: Eye, at: Place3) {
  const [dx, dy, dz] = [at.x - x, at.y - y, at.z - z]
  const [right, on] = [dx * Math.cos(turn) - dy * Math.sin(turn), dx * Math.sin(turn) + dy * Math.cos(turn)]
  return {
    right,
    up: on * Math.sin(down) + dz * Math.cos(down),
    far: on * Math.cos(down) - dz * Math.sin(down),
  }
}

/** The same, as parts of the picture. */
export function inPicture(eye: Eye, { half, across }: Lens, at: Place3) {
  const { right, up, far } = seen(eye, at)
  return { u: 0.5 + right / (2 * far * half * across), v: 0.5 - up / (2 * far * half), far }
}

/** A place on the table, or by it, so far from its middle. */
const round = (turn: number, r: number, z: number): Place3 => ({ x: Math.sin(turn) * r, y: Math.cos(turn) * r, z })

/** From the seat up, and how much of a figure's box is them and not the air around (figure/gather.ts). */
const BODY = { foot: 0.6, tall: 0.94 }

/** How large the room is where there is width for it: of the picture's height, so much is the stage's. */
const FILLS: Record<Which, number> = { wide: 1.42, tall: 1.2 }
/** What someone on the last seat takes to the side of them, in metres. */
const WIDE: Record<Which, number> = { wide: 0.34, tall: 0.42 }
/** Taller than this for its width and it is seen from higher. */
const TALLER = 1.05

/** The set as a stage has it: her light where the page has hers, and no edge of it in sight. */
export function placeIn(stage: SetPlace['stage'], down = DOWN): SetPlace {
  const which = stage.h > stage.w * TALLER ? 'tall' : 'wide'
  const [eye, lens] = [SEATED[which], LENS[which]]
  const { v } = inPicture(eye, lens, HERS)
  // Every seat is in sight wherever there is room for that: the narrower the stage, the farther the eye.
  const sides = SEATS[which].map((turn) => {
    const at = round(turn, TABLE.r + SITS, BODY.foot)
    return inPicture(eye, lens, { ...at, x: at.x + WIDE[which] }).u - 0.5
  })
  const h = Math.min(stage.h * FILLS[which], stage.w / 2 / Math.max(...sides) / lens.across)
  const w = h * lens.across
  return { which, w, h, left: stage.w / 2 - w / 2, top: stage.h * down - v * h, stage }
}

/** Where on the stage a place of the room is for an eye, how many pixels a metre is there, and how far off it is. */
export function onSet({ which, left, top, w, h }: SetPlace, at: Place3, eye: Eye = SEATED[which]) {
  const { u, v, far } = inPicture(eye, LENS[which], at)
  return { x: left + u * w, y: top + v * h, metre: h / (2 * LENS[which].half * far), far }
}

/** The board, as the one at their seat has it: where it begins, and how large it is. It hangs straight before them. */
export function boardOn(place: SetPlace) {
  const at = (x: number, z: number) => onSet(place, { x, y: BOARD.y, z })
  const [middle, right] = [at(0, BOARD.z), at(BOARD.w / 2, BOARD.z)]
  const [top, foot] = [at(0, BOARD.z + BOARD.h / 2), at(0, BOARD.z - BOARD.h / 2)]
  const half = right.x - middle.x
  return { x: middle.x - half, y: top.y, w: half * 2, h: foot.y - top.y }
}

/** Someone on a seat: the middle of them, where they begin over it, how tall they are, and where they end for the eye. */
export interface Sitting {
  x: number
  foot: number
  size: number
  /** The edge of the table before them, or their own foot beside it: their name is under it. */
  ends: number
}

/** Where someone on a seat begins over it. */
export function sitsAt(which: Which, side: -1 | 1, seat: number): Place3 | null {
  const turn = SEATS[which][seat]
  return turn === undefined ? null : round(turn * side, TABLE.r + SITS, BODY.foot)
}
/** How tall a figure's box is, in metres. */
export const FIGURE = BODY.tall

/** Which seat, by its side of her (-1 or 1) and how many from her. */
export function seatOn(place: SetPlace, side: -1 | 1, seat: number, eye?: Eye): Sitting | null {
  const is = sitsAt(place.which, side, seat)
  if (!is) return null
  const at = onSet(place, is, eye)
  return {
    x: at.x,
    foot: at.y,
    size: at.metre * BODY.tall,
    ends: eye ? at.y : Math.min(at.y, edgeAt(place, at.x) ?? at.y),
  }
}

/** Someone's name is written on the table right before them, so far in from its edge; nobody's goes nearer to its side than that. From beside the table, or
 * nearer than its middle, it is before them the way they look: at hers. */
const WRITTEN = {
  in: { wide: [0.33, 0.33, 0.33], tall: [0.24, 0.5, 0.5] },
  side: { wide: 0.13, tall: 0.3 },
  round: { wide: 0.24, tall: 0.44 },
  on: { wide: rad(21), tall: 0 },
  faces: rad(80),
}
/** Beside her, on a phone, it keeps clear of her light. */
const CLEAR_OF_HER = 0.17
const written = new Map<string, Place3>()
function writes(which: Which, side: -1 | 1, seat: number): Place3 | null {
  const [turn, is] = [SEATS[which][seat], sitsAt(which, side, seat)]
  if (turn === undefined || !is) return null
  // On the last seat of the near view one is beside the page's own edge: the name is lower than the one before, and never under it.
  if (turn > WRITTEN.faces) return round((turn + WRITTEN.on[which]) * side, TABLE.r - WRITTEN.round[which], TABLE.z)
  const [eye, lens] = [SEATED[which], LENS[which]]
  const over = (x: number): Place3 => ({
    x: x * side,
    y: Math.sqrt(TABLE.r ** 2 - x ** 2) - (WRITTEN.in[which][seat] ?? 0.33),
    z: TABLE.z,
  })
  const out = (at: Place3) => Math.abs(inPicture(eye, lens, at).u - 0.5)
  const goal = out({ ...is, x: is.x + side * (which === 'tall' && seat === 0 ? CLEAR_OF_HER : 0) })
  let [near, far] = [0, TABLE.r - WRITTEN.side[which]]
  for (let i = 0; i < 18; i += 1) {
    const half = (near + far) / 2
    if (out(over(half)) < goal) near = half
    else far = half
  }
  return over(near)
}
export function writtenAt(place: SetPlace, side: -1 | 1, seat: number, eye?: Eye): { x: number; y: number } | null {
  const key = `${place.which} ${String(side)} ${String(seat)}`
  const at = written.get(key) ?? writes(place.which, side, seat)
  if (!at) return null
  written.set(key, at)
  const { x, y } = onSet(place, at, eye)
  return { x, y }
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
const MODEL = { y: -0.58, w: 2.84, h: 1.2 }

/** How the room lies about what is on the map: how many of the map's units a metre is, and which of its places is over the
 * middle of the table. The table is the map's floor. */
export interface Lay {
  metre: number
  x: number
  y: number
}

/** The project's model on the table before the person: as large as it can be there. */
export function layFor(box: Box): Lay {
  const metre = Math.max((box.right - box.left) / MODEL.w, (box.bottom - box.top) / MODEL.h, 1)
  return { metre, x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 + MODEL.y * metre }
}

/** The look at the map that is an eye's in the room. It is said by the place of the table's height it looks at, so an eye
 * always looks a little down. */
export function lookOf(
  place: SetPlace,
  eye: Eye,
  lay: Lay,
  window: { w: number; h: number },
): { c: Camera; view: View } {
  const lens = place.h / 2 / LENS[place.which].half
  const far = (eye.z - TABLE.z) / Math.sin(eye.down)
  const on = far * Math.cos(eye.down)
  const at = { x: eye.x + on * Math.sin(eye.turn), y: eye.y + on * Math.cos(eye.turn) }
  const c = { x: lay.x + at.x * lay.metre, y: lay.y - at.y * lay.metre, k: lens / far / lay.metre }
  const mid = { x: place.stage.x + place.left + place.w / 2, y: place.stage.y + place.top + place.h / 2 }
  const clear = { left: 2 * mid.x - window.w, top: 2 * mid.y - window.h, right: 0, bottom: 0 }
  const pose = { turn: -eye.turn, up: eye.down, held: 1, leans: 0 }
  return { c, view: { ...window, clear, tall: focal(lens), pose } }
}
