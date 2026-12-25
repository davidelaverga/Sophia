// Map is the room seen from over it (docs/plans/map-from-above.md): its walls are cut down, and on the table each goal is one
// pile of its work, with what waits for this person in front, by its name. Gone into, the eye goes down to that pile and it
// opens: what is done under it, what is there now, and over that, apart, what can't begin before it. There is one room and one
// eye, so nothing here is a drawing of something that is elsewhere. Pure; in the room's metres and the map's units.
import { rad, type Pose } from './camera.ts'
import { PARTS, partsOf, type GoalNow } from './held-up.ts'
import { union, type Box, type Chart, type Land, type Spot } from './map-layout.ts'
import type { Island, TaskPiece } from './map-model.ts'
import type { Asked } from './order.ts'
import { onTable } from './set/lie.ts'
import { BOARD, TABLE } from './set/place.ts'

/** What it is asked by: how large the stage is; and in what order its goals were seen first, and which were in front then: an
 * answer changes what stands there, and never where. */
export interface AskedAbove {
  size: { w: number; h: number }
  order: readonly string[]
  front: ReadonlySet<string>
}

/** A goal on the table: where its pile is, how large, and whether its name is always there. */
export interface OnTable {
  goal: GoalNow
  x: number
  y: number
  size: number
  /** How wide its name may be, in the map's units; and how tall its pile is there. */
  room: number
  tall: number
  named: boolean
  /** Which side of the table it is on, -1, 0 or 1: its name goes out to that. */
  side: number
}

/** What can't begin yet, over what is there now: with its words beside it, up to so many of them. */
export interface Over {
  piece: TaskPiece
  z: number
  /** It waits for what is there now, and isn't only what nobody has begun. */
  waits: boolean
}

export interface Opened {
  goal: GoalNow
  /** The edge of the pile its words are beside, and how high each is. */
  x: number
  y: number
  z: number
  over: readonly Over[]
  /** How many more there are over those, and how high they lie. */
  more: { count: number; z: number } | null
}

export interface Above {
  goals: readonly OnTable[]
  /** Those the table has no room for. */
  beyond: number
  /** What lies behind has no names of its own: how many they are is said before them, there. */
  behind: { count: number; y: number } | null
  open: Opened | null
}

const METRE = 300
const SLAB = { w: 172, h: 104 }
/** Where the piles are, in metres from the middle of the table: what is in front, by how many there are; and the rest behind it. */
const FRONT: readonly (readonly [number, number])[][] = [
  [],
  [[0, 0.6]],
  [
    [-0.8, 0.5],
    [0.8, 0.5],
  ],
  [
    [-1.08, 0.2],
    [0, 1.42],
    [1.08, 0.2],
  ],
]
/** And how wide the name of each may be: of three, the one in the middle has its own under the others', and more room. */
const ROOM: readonly (readonly number[])[] = [[], [2.6], [2.15, 2.15], [2.1, 2.6, 2.1]]
const NEAR = FRONT.length - 1
const BEHIND = { most: 5, y: -0.62, apart: 0.61, size: 0.78 }
/** With nothing behind them they are in the middle. */
const ALONE = 0.4

/** How tall each lies on the others, and no pile taller than so. */
const TALL: Readonly<Record<TaskPiece['standing'], number>> = {
  done: 24,
  moving: 24,
  waiting: 24,
  yours: 42,
  stopped: 9,
  planned: 9,
}
const TALLEST = 146
const AIR = 2
/** What waits for this person comes out of it towards them. */
const OUT = 20

const isOver = ({ state }: TaskPiece) => state === 'Cancelled' || state === 'Replaced'
const layersOf = ({ way }: GoalNow) => way.filter((t) => !isOver(t))

function pileOf(goal: GoalNow, { x, y, size }: { x: number; y: number; size: number }): Spot[] {
  const layers = layersOf(goal)
  const all = layers.reduce((sum, t) => sum + TALL[t.standing] + AIR, 0)
  const by = Math.min(1, TALLEST / Math.max(1, all)) * size
  let foot = 0
  return layers.map((piece): Spot => {
    const tall = TALL[piece.standing] * by
    const at = { x, y: y + (piece.standing === 'yours' ? OUT * size : 0), w: SLAB.w * size, h: SLAB.h * size }
    const spot: Spot = { piece, ...at, foot, tall, piled: true, size }
    foot += tall + AIR * by
    return spot
  })
}

/** Opened: under what is there now all that is behind it, close together; and over it, each apart, what comes after. */
const OPEN = { under: 84, now: 34, lifts: 16, first: 84, each: 62, thin: 10, least: 3, words: 3 }
/** On a phone what comes after is said with what is there now, and lies close over it. */
const OPEN_IN_HAND = { ...OPEN, first: 52, each: 30 }

interface Where3 {
  x: number
  y: number
  narrow: boolean
  /** How many of what comes after there is room to say beside it, over what is there now. */
  slots: number
}

function openedOf(goal: GoalNow, { x, y, narrow, slots }: Where3): { spots: Spot[]; opened: Opened } {
  const { under: deep, now, lifts, first, each: apart, thin, least } = narrow ? OPEN_IN_HAND : OPEN
  const { tip, behind } = goal
  const layers = layersOf(goal)
  const at = tip ? layers.indexOf(tip) : layers.length
  const [under, after] = [layers.slice(0, at), layers.slice(at + 1)]
  // With more than there is room for, how many more there are takes the last of it.
  const words =
    after.length <= Math.min(slots, OPEN.words) ? after.length : Math.min(OPEN.words, Math.max(1, slots - 1))
  const each = Math.min(TALL.done, deep / Math.max(1, under.length))
  const slab = { x, y, ...SLAB, piled: true as const }
  const spots = under.map((piece, i): Spot => ({ ...slab, piece, foot: i * (each + AIR), tall: each }))
  const top = under.length * (each + AIR)
  const z = tip ? top + (under.length > 0 ? lifts : 0) : top
  if (tip) spots.push({ ...slab, piece: tip, foot: z, tall: now })
  const over = after.slice(0, words).map((piece, i): Over => ({
    piece,
    z: z + now + first + i * apart,
    waits: behind.includes(piece),
  }))
  for (const one of over) spots.push({ ...slab, piece: one.piece, foot: one.z, tall: thin })
  const rest = after.slice(words)
  const high = (over.at(-1)?.z ?? z) + apart
  rest.forEach((piece, i) => spots.push({ ...slab, piece, foot: high + i * (least + 1), tall: least }))
  return {
    spots,
    opened: {
      goal,
      x: x + SLAB.w / 2,
      y,
      z: z + now / 2,
      over: over.map((o) => ({ ...o, z: o.z + thin / 2 })),
      more: rest.length > 0 ? { count: rest.length, z: high + (rest.length * least) / 2 } : null,
    },
  }
}

const boxOf = (x: number, y: number, size = 1): Box => ({
  left: x - (SLAB.w * size) / 2,
  top: y - (SLAB.h * size) / 2,
  right: x + (SLAB.w * size) / 2,
  bottom: y + (SLAB.h * size) / 2,
})

function landOf(island: Island, { x, y, size = 1 }: { x: number; y: number; size?: number }, spots: Spot[]): Land {
  const box = boxOf(x, y, size)
  return {
    island,
    form: 'pile',
    enters: true,
    x,
    y,
    name: { x, y: box.bottom + 20 },
    aim: { x: box.left, y: box.top, w: SLAB.w * size },
    spots,
    beyond: 0,
    box,
  }
}

/** All of the goals in the order they are read: this person's, what is held up, what moves, what nobody began, what is reached. */
function goalsIn(all: readonly Island[], order: readonly string[]): GoalNow[] {
  const parts = partsOf(all)
  const place = (g: GoalNow) => {
    const at = order.indexOf(g.island.id)
    return at < 0 ? order.length : at
  }
  return PARTS.flatMap((p) => parts[p]).toSorted((a, b) => place(a) - place(b))
}

/** Which of them are on the table: in front those that wait for this person, or the first there are; and behind them the rest. */
function chosen(goals: readonly GoalNow[], front: ReadonlySet<string>, open: string | null) {
  const asks = goals.filter((g) => front.has(g.island.id))
  const before = (asks.length > 0 ? asks : goals).slice(0, NEAR)
  const rest = goals.filter((g) => !before.includes(g))
  const behind = rest.slice(0, BEHIND.most)
  // One that is gone to from elsewhere has a place there too.
  const asked = rest.find((g) => g.island.id === open)
  return { before, behind: asked && !behind.includes(asked) ? [...behind.slice(0, -1), asked] : behind }
}

function laid(goals: readonly GoalNow[], { front }: AskedAbove, open: string | null): OnTable[] {
  const { before, behind } = chosen(goals, front, open)
  const places = FRONT[before.length] ?? []
  const up = behind.length === 0 ? ALONE : 0
  const rooms = ROOM[before.length] ?? []
  const on = (goal: GoalNow, x: number, y: number, size: number, room: number): OnTable => ({
    goal,
    x: x * METRE,
    y: y * METRE,
    size,
    room: room * METRE,
    tall: 0,
    named: room > 0,
    side: room > 0 ? Math.sign(x) : 0,
  })
  return [
    ...before.map((g, i) => on(g, places[i]?.[0] ?? 0, (places[i]?.[1] ?? 0) - up, 1, rooms[i] ?? 0)),
    ...behind.map((g, i) => on(g, (i - (behind.length - 1) / 2) * BEHIND.apart, BEHIND.y, BEHIND.size, 0)),
  ]
}

/** Said before them, a little nearer than their near edge is. */
const SAID = 0.12
function behindOn(on: readonly OnTable[]): Above['behind'] {
  const behind = on.filter((o) => !o.named)
  const [first] = behind
  return first ? { count: behind.length, y: first.y + (SLAB.h * first.size) / 2 + SAID * METRE } : null
}

/** From over its front, straight on: the board, the whole table, and under it the names of what is in front. */
const HIGH: Pose = { turn: 0, up: rad(43), held: 1, leans: 0.3 }
/** How much is seen over the board, before the table, and to its sides, in metres; and from about how far off, and how far
 * before the middle of the table the eye is, for what stands is seen over the floor that is behind it from there. */
const SEEN = { over: 0.16, before: 0.98, wide: 4.4, hand: 2.3, off: 13.4, eye: -8 }
/** A phone is held close: what is on the table is larger against what is behind it. */
const LENS = { desk: 0.86, hand: 0.72 }

function wholeOf(narrow: boolean): Box {
  const [high, eye] = [BOARD.z + BOARD.h / 2 + SEEN.over - TABLE.z, SEEN.off * Math.sin(HIGH.up)]
  const back = BOARD.y + (high * (BOARD.y - SEEN.eye)) / (eye - high)
  const side = (narrow ? SEEN.hand : SEEN.wide) * METRE
  return { left: -side, top: -back * METRE, right: side, bottom: (TABLE.r + SEEN.before) * METRE }
}

/** Beside a pile, a little lower: how large it is seen, as parts of the window's width; and where in the window it is, from
 * the middle of it, as parts of that too. */
const CLOSE: Pose = { turn: 0, up: rad(47), held: 1, leans: 0.22 }
const BY = {
  desk: { wide: 0.19, least: 1.12, most: 1.8, x: -0.2, y: 0.02 },
  hand: { wide: 0.4, least: 0.8, most: 1.05, x: 0, y: -0.17 },
}
const CLOSE_LENS = 1.35
/** It comes to the middle of the table to be opened, from the side it is on: there is only the table round it. */
const COMES = { x: -0.5, y: 0.12, by: 0.3 }

type Size = AskedAbove['size']
/** How large it is seen from near. */
function nearBy({ w }: Size, narrow: boolean): number {
  const { least, most, wide } = narrow ? BY.hand : BY.desk
  return Math.min(most, Math.max(least, (w * wide) / SLAB.w))
}

/** Over what is there now, as far down as BY has it, the window has room for so many: from its head on, each as far from the
 * next as OPEN has them, and a little nearer to the eye than the table is. */
const HEAD = { tall: 118, half: 24, nearer: 1.12 }
function slotsIn(size: Size): number {
  const unit = nearBy(size, false) * Math.cos(CLOSE.up) * HEAD.nearer
  const free = size.h * (0.5 + BY.desk.y) - HEAD.tall - HEAD.half
  return 1 + Math.floor((free / unit - OPEN.first - OPEN.now / 2) / OPEN.each)
}

function closeTo({ x, y, z }: { x: number; y: number; z: number }, size: Size, narrow: boolean) {
  const { w, h } = size
  const by = narrow ? BY.hand : BY.desk
  const k = nearBy(size, narrow)
  const at = {
    x: x - (by.x * w) / k,
    y: y - z / Math.tan(CLOSE.up) - (by.y * h) / k / Math.sin(CLOSE.up),
  }
  return { k, box: { left: at.x - 1, top: at.y - 1, right: at.x + 1, bottom: at.y + 1 } }
}

export function aboveOf(all: readonly Island[], { open, narrow, above }: Asked & { above: AskedAbove }): Chart {
  const goals = goalsIn(all, above.order)
  const lies = { on: 'table' as const, lie: onTable({ metre: METRE, x: 0, y: 0 }) }
  const on = laid(goals, above, open)
  const is = on.find((o) => o.goal.island.id === open)
  if (is) {
    const at = { x: (narrow ? 0 : COMES.x + (is.x / METRE) * COMES.by) * METRE, y: COMES.y * METRE }
    const { spots, opened } = openedOf(is.goal, { ...at, narrow, slots: narrow ? OPEN.words : slotsIn(above.size) })
    const land = landOf(is.goal.island, at, spots)
    const { k, box } = closeTo({ ...at, z: opened.z }, above.size, narrow)
    return {
      lands: [land],
      box: union([land.box, box]),
      look: { pose: CLOSE, most: k, least: k, holds: true, whole: box, lens: CLOSE_LENS },
      above: { goals: [is], beyond: 0, behind: null, open: opened },
      lies,
    }
  }
  const whole = wholeOf(narrow)
  const piles = on.map((o) => ({ o, spots: pileOf(o.goal, o) }))
  return {
    lands: piles.map(({ o, spots }) => landOf(o.goal.island, o, spots)),
    box: whole,
    look: { pose: HIGH, most: 1, least: 0.1, nears: true, whole, lens: narrow ? LENS.hand : LENS.desk },
    above: {
      goals: piles.map(({ o, spots }) => ({
        ...o,
        tall: Math.max(0, ...spots.map((s) => (s.foot ?? 0) + (s.tall ?? 0))),
      })),
      beyond: goals.length - on.length,
      behind: behindOn(on),
      open: null,
    },
    lies,
  }
}
