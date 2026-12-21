// Where everything on the map stands (docs/plans/project-map.md). Places are fixed: a goal's name at its island's heart,
// its work to the left of it and what came of the work to the right, each in the next free place of its side, so a new
// piece joins at the edge and moves none. Islands are set down in the project's order, each in the nearest open water to
// the first. The same project always draws the same map, for everyone in it. Pure; one unit is a pixel at zoom 1.
import type { Island, Piece } from './map-model.ts'

export interface Point {
  x: number
  y: number
}

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/** The heart: room for the goal's name, its outcome and how far it is. */
export const HEART = { w: 372, h: 156 }
export const TASK = { w: 184, h: 56 }
export const SHEET = { w: 116, h: 138 }

/** The work's places, nearest the heart first. */
const WORK: readonly Point[] = [
  { x: -361, y: -52 },
  { x: -379, y: 34 },
  { x: -352, y: 122 },
  { x: -186, y: -152 },
  { x: -121, y: 158 },
  { x: -444, y: -140 },
  { x: -600, y: -84 },
  { x: -614, y: 4 },
  { x: -589, y: 94 },
  { x: -444, y: 212 },
  { x: -197, y: 246 },
  { x: -320, y: -236 },
  { x: -65, y: -238 },
  { x: -679, y: -176 },
  { x: -553, y: -266 },
  { x: -685, y: 186 },
]

/** What came of it. */
const RESULTS: readonly Point[] = [
  { x: 318, y: -38 },
  { x: 479, y: 24 },
  { x: 323, y: 124 },
  { x: 103, y: 180 },
  { x: 475, y: -146 },
  { x: 121, y: -178 },
  { x: 641, y: -62 },
  { x: 638, y: 112 },
  { x: 482, y: 198 },
  { x: 267, y: 300 },
  { x: 99, y: 352 },
  { x: 636, y: -230 },
]

/** The open water kept between two coasts. */
const WATER = 250

export interface Spot {
  piece: Piece
  x: number
  y: number
  w: number
  h: number
}

export interface Land {
  island: Island
  /** The heart's place on the map. */
  x: number
  y: number
  /** Its pieces, each at its place on the map. */
  spots: readonly Spot[]
  /** Pieces that found no place: they are in the list, and the island says how many. */
  beyond: number
  box: Box
}

export interface Chart {
  lands: readonly Land[]
  box: Box
}

const sizeOf = (piece: Piece) => (piece.kind === 'task' ? TASK : SHEET)

const reach = (points: readonly { x: number; y: number; w: number; h: number }[]): Box => ({
  left: Math.min(...points.map((p) => p.x - p.w / 2)),
  top: Math.min(...points.map((p) => p.y - p.h / 2)),
  right: Math.max(...points.map((p) => p.x + p.w / 2)),
  bottom: Math.max(...points.map((p) => p.y + p.h / 2)),
})

/** The pieces of one side at its places, around the heart. */
const seat = (pieces: readonly Piece[], places: readonly Point[]): Spot[] =>
  places.flatMap((at, i) => {
    const piece = pieces[i]
    return piece ? [{ piece, ...at, ...sizeOf(piece) }] : []
  })

/** The places of the `n` pieces of a side and of a few more, by threes. */
const upTo = (n: number, places: readonly Point[], size: { w: number; h: number }) =>
  n === 0 ? [] : places.slice(0, Math.ceil((n + 1) / 3) * 3).map((p) => ({ ...p, ...size }))

/**
 * What an island keeps clear: its own reach, with room for the next piece of each side, so one more task or report
 * seldom changes where its neighbours stand.
 */
function kept(island: Island): Box {
  return reach([
    { x: 0, y: 0, ...HEART },
    ...upTo(island.tasks.length, WORK, TASK),
    ...upTo(island.results.length, RESULTS, SHEET),
  ])
}

const shift = (box: Box, by: Point): Box => ({
  left: box.left + by.x,
  top: box.top + by.y,
  right: box.right + by.x,
  bottom: box.bottom + by.y,
})

const apart = (a: Box, b: Box) =>
  a.right + WATER <= b.left || b.right + WATER <= a.left || a.bottom + WATER <= b.top || b.bottom + WATER <= a.top

const TURN = Math.PI * (3 - Math.sqrt(5))

/** The nearest place to the first island where this one touches no other: a spiral, wider than tall as a screen is. */
function openWater(box: Box, taken: readonly Box[]): Point {
  for (let i = 0; i < 6_000; i += 1) {
    const r = 34 * Math.sqrt(i)
    const at = { x: Math.round(r * Math.cos(i * TURN) * 1.5), y: Math.round(r * Math.sin(i * TURN)) }
    if (taken.every((t) => apart(shift(box, at), t))) return at
  }
  return { x: 0, y: Math.max(...taken.map((t) => t.bottom)) + WATER - box.top }
}

function landOf(island: Island, at: Point): Land {
  const seated = [...seat(island.tasks, WORK), ...seat(island.results, RESULTS)]
  const spots = seated.map((s) => ({ ...s, x: s.x + at.x, y: s.y + at.y }))
  return {
    island,
    ...at,
    spots,
    beyond: island.tasks.length + island.results.length - seated.length,
    box: reach([{ ...at, ...HEART }, ...spots]),
  }
}

export function chartOf(islands: readonly Island[]): Chart {
  const taken: Box[] = []
  const lands = islands.map((island) => {
    const box = kept(island)
    const at = openWater(box, taken)
    taken.push(shift(box, at))
    return landOf(island, at)
  })
  return { lands, box: lands.length > 0 ? union(lands.map((l) => l.box)) : { left: 0, top: 0, right: 0, bottom: 0 } }
}

export const union = (boxes: readonly Box[]): Box => ({
  left: Math.min(...boxes.map((b) => b.left)),
  top: Math.min(...boxes.map((b) => b.top)),
  right: Math.max(...boxes.map((b) => b.right)),
  bottom: Math.max(...boxes.map((b) => b.bottom)),
})

export const boxAround = reach

const MAKING = 'making:'

/** The piece an address names. A report that was still being made then is found by the task it came from. */
export function spotAt(chart: Chart, key: string): Spot | null {
  const spots = chart.lands.flatMap((l) => l.spots)
  const task = key.startsWith(MAKING) ? key.slice(MAKING.length) : null
  const made = (p: Piece) => task !== null && p.kind === 'report' && p.taskId === task
  return spots.find((s) => s.piece.key === key) ?? spots.find((s) => made(s.piece)) ?? null
}
