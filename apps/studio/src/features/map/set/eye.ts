// The person's own eye in the Studio's room (docs/plans/studio-room.md): it looks around, comes nearer, goes to someone, and
// goes back to its seat. It stays over the table and inside the walls, and always looks a little down. Where nobody moves
// it, it leans a little to who speaks. Pure.
import { rad } from '../camera.ts'
import {
  BOARD,
  FIGURE,
  HERS,
  LENS,
  SEATED,
  seen,
  TABLE,
  type Eye,
  type Place3,
  type SetPlace,
  type Which,
} from './place.ts'

/** How far round one looks from one's seat, and how far down; how low the eye is at the least, and how far from the middle
 * of the room at the most. */
const TURNS = rad(68)
const DOWN = { least: rad(5), most: rad(52) }
const LOW = 1.32
const ROOM = 5.15
/** How near one comes to her light, and to someone; and how much one leans to who speaks, and to her. */
const HER_AIR = 0.95
const WITH = 1.85
const LEANS = { turn: 0.13, nearer: 0.24, her: 0.2 }

const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n))

/** Where an eye can be: over the table, inside the room, and never in her light. */
export function kept(eye: Eye): Eye {
  const z = Math.max(LOW, eye.z)
  const out = Math.max(1, Math.hypot(eye.x, eye.y) / ROOM)
  const at = { x: eye.x / out, y: eye.y / out, z }
  const near = Math.hypot(at.x - HERS.x, at.y - HERS.y)
  const by = near < HER_AIR ? HER_AIR / Math.max(near, 1e-3) : 1
  return {
    x: at.x * by,
    y: near < 1e-3 ? -HER_AIR : at.y * by,
    z,
    turn: between(eye.turn, -TURNS, TURNS),
    down: between(eye.down, DOWN.least, DOWN.most),
  }
}

/** So far nearer, in metres, the way it looks. */
export function nearer(eye: Eye, by: number): Eye {
  const on = by * Math.cos(eye.down)
  return kept({
    ...eye,
    x: eye.x + on * Math.sin(eye.turn),
    y: eye.y + on * Math.cos(eye.turn),
    z: eye.z - by * Math.sin(eye.down),
  })
}

/** The way from an eye to a place. */
function toward(from: Place3, to: Place3): Pick<Eye, 'turn' | 'down'> {
  const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z]
  return { turn: Math.atan2(dx, dy), down: Math.atan2(-dz, Math.hypot(dx, dy)) }
}

/** With someone: near them on the line from one's own seat, their face a little over the middle. */
export function withThem(which: Which, foot: Place3): Eye {
  const face = { ...foot, z: foot.z + FIGURE * 0.6 }
  const seat = SEATED[which]
  const far = Math.hypot(seat.x - face.x, seat.y - face.y)
  const at = {
    x: face.x + ((seat.x - face.x) / far) * WITH,
    y: face.y + ((seat.y - face.y) / far) * WITH,
    z: face.z + 0.34,
  }
  return kept({ ...at, ...toward(at, { ...face, z: face.z - 0.12 }) })
}

/** By itself: a little to who speaks, a little nearer to her while she does. */
export function leaning(which: Which, speaks: Place3 | null, she: boolean): Eye {
  const seat = SEATED[which]
  if (speaks) return nearer({ ...seat, turn: toward(seat, speaks).turn * LEANS.turn }, LEANS.nearer)
  return she ? nearer(seat, LEANS.her) : seat
}

/** The head goes so far with what one looks at, in metres, and turns to stay on what is that far before it: what is near moves
 * against what is far, and the room is felt to be deep. */
const GLANCE = { across: 0.17, up: 0.07, on: 6 }
export const glancing = (eye: Eye, { x, y }: { x: number; y: number }): Eye =>
  kept({
    ...eye,
    x: eye.x + x * GLANCE.across,
    z: eye.z - y * GLANCE.up,
    turn: eye.turn - (x * GLANCE.across) / GLANCE.on,
    down: eye.down - (y * GLANCE.up) / GLANCE.on,
  })

/** Straight before the board, from so near that it takes this part of the stage across, its middle so far down that. It looks down as
 * little as leaves whoever sits before it whole: what is much nearer than what an eye looks at isn't drawn (scene/shaders.ts), and
 * the flatter it looks the farther off that is. */
export interface AtBoard {
  part: number
  down: number
  /** How far down it looks, in degrees. */
  looks: number
  /** How far across the board from its middle it stands, in metres. */
  across?: number
}
export function beforeBoard({ which, top, h, stage }: SetPlace, { part, down, looks, across = 0 }: AtBoard): Eye {
  const { half } = LENS[which]
  const metre = (stage.w * part) / BOARD.w
  const far = h / (2 * half * metre)
  // What the eye looks straight at is in the middle of the picture: the board is as much over or under that as it takes.
  const at = BOARD.z + (stage.h * down - (top + h / 2)) / metre
  // And it is over the table wherever it stands, as every eye is: from under that there is no room to be seen.
  const most = Math.max(rad(looks), Math.atan((LOW - at) / far))
  return { x: across, y: BOARD.y - far, z: at + far * Math.tan(most), turn: 0, down: most }
}
/** Before the board the head goes with what one looks at too, a little. */
export const glancingAtBoard = (eye: Eye, { x, y }: { x: number; y: number }): Eye => {
  const far = BOARD.y - eye.y
  const [dx, dz] = [x * GLANCE.across * 0.8, -y * GLANCE.up * 0.8]
  return { ...eye, x: eye.x + dx, z: eye.z + dz, turn: -dx / far, down: eye.down + dz / far }
}

/** Whether a place is before the eye, and not behind it or in it. */
export const before = (eye: Eye, at: Place3) => seen(eye, at).far > 0.35

/** On its way: how much of it is left after so long. The hand is followed closely; by itself it goes slowly. */
const PACE = { hand: 70, goes: 300, leans: 700 }
export type How = keyof typeof PACE
/** Nearer than this, in metres and in radians, it is there: less than one of the page's pixels, and the room can rest. */
const THERE = { x: 0.003, y: 0.003, z: 0.003, turn: 0.0006, down: 0.0006 }
const PARTS = ['x', 'y', 'z', 'turn', 'down'] as const

export function step(is: Eye, to: Eye, dt: number, how: How): Eye {
  const by = 1 - Math.exp(-dt / PACE[how])
  const next = { ...is }
  for (const p of PARTS) next[p] = Math.abs(to[p] - is[p]) < THERE[p] ? to[p] : is[p] + (to[p] - is[p]) * by
  return next
}
export const sameEye = (a: Eye, b: Eye) => PARTS.every((p) => a[p] === b[p])

/** The table's height, over which an eye is. */
export const OVER = LOW - TABLE.z
