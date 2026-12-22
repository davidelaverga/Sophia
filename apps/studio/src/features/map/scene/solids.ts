// What the model is made of (docs/plans/project-map.md): a base for each goal and on it a solid for each piece, shaped by
// what the records say and nothing else. Work that is done is a block; work not started is only its outline on the base;
// what is under way is low, with Sophia's violet or its own light at its foot; what waits on this person is lit warm; a
// report is a stack of sheets, thicker the more sources it cites. Pure: heights and colours, no drawing.
import { floorOf, OFF, PLOT, SHEET, TOP, type Chart, type Land, type Spot } from '../map-layout.ts'
import type { Piece, Standing } from '../map-model.ts'

/** A colour as the drawing takes it: 0…1 for each of red, green and blue. */
export type Colour = readonly [number, number, number]

/** The model's own colours, by the names map-tokens.css gives them. */
export const STUFFS = ['base', 'built', 'under-way', 'waiting', 'yours', 'stopped', 'sheet', 'making'] as const
export type Stuff = (typeof STUFFS)[number]

export interface Palette {
  /** The top of each, and its side in the shade. */
  stuffs: Readonly<Record<Stuff, { top: Colour; side: Colour }>>
  sophia: Colour
  you: Colour
  shade: Colour
  /** The room it all stands in, by day and in the evening. */
  room: Readonly<Record<'day' | 'night', Room>>
}

/** The air over the room, the air at its far end, its floor, and what the window gives. */
export const ROOM = ['high', 'low', 'floor', 'sunlit'] as const
export type Room = Readonly<Record<(typeof ROOM)[number], Colour>>

const TASK_TALL: Readonly<Record<Standing, number>> = {
  done: 26,
  moving: 13,
  waiting: 13,
  yours: 26,
  stopped: 5,
  planned: 0,
}
const SHEETS = { least: 10, each: 2.8, most: 10 }

/** What is asked of the model now, besides what stands on it. */
export interface Now {
  /** The goal looked at, the piece looked at, and the one under the pointer. */
  land: string | null
  chosen: string | null
  pointed: string | null
  /** What the field's words find; null while nothing is looked for. */
  found: ReadonlySet<string> | null
  /** The project's own records Sophia reads or a report rests on. */
  read: ReadonlySet<string>
  /** Her report in the making, and how many pages she has opened for it; null when she isn't at one. */
  making: { key: string; opened: number } | null
  /** What the pages around a sheet are over: it is lowered, to make room for them. */
  low: ReadonlySet<string>
  /** What is of the same goal as the piece under the pointer, where a section has all of them apart: the rest steps back. */
  kin?: ReadonlySet<string> | undefined
  /** What was lifted off the model and is held up to the person (Home): a lit plate is left in its place. */
  up?: ReadonlySet<string>
  /** An empty table offers nothing: a first goal is placed on the map alone. */
  bare?: boolean
  /** How much taller than on the map everything stands: seen from low, a model is told by its heights. */
  tall?: number
}

/** How little of a piece is left standing while something else is looked for; under the pages, nothing of it. */
const BLANK = 0.3

/** While something is looked for, all the rest is a blank model: low, with no colour and no light of its own. */
const blank = (key: string, now: Now) => now.found !== null && !now.found.has(key)

/** What is left in a piece's place while it is held up. */
const PLATE = 4

function fullOf(piece: Piece, now: Now): number {
  if (now.up?.has(piece.key)) return PLATE
  if (piece.kind === 'task') return TASK_TALL[piece.standing]
  const opened = now.making?.key === piece.key ? now.making.opened : 0
  return SHEETS.least + Math.min(piece.kind === 'report' ? piece.cited : opened, SHEETS.most) * SHEETS.each
}

/** Work not started has no height yet: it is a place cut in its base. */
export const isPlace = ({ piece, tall }: Pick<Spot, 'piece' | 'tall'>, now: Now): boolean =>
  tall === undefined && fullOf(piece, now) === 0

/** What the pages around a sheet are over is in the base, unless something is looked for. */
const isLow = (key: string, now: Now) => now.found === null && now.low.has(key)

/** How tall a piece stands. A report being made grows by a sheet for every page she has opened for it. */
export const tallOf = ({ piece, tall, size = 1 }: Pick<Spot, 'piece' | 'tall' | 'size'>, now: Now): number =>
  (tall ?? fullOf(piece, now) * size) *
  (now.tall ?? 1) *
  (blank(piece.key, now) ? BLANK : isLow(piece.key, now) ? 0 : 1)

const TASK_STUFF: Readonly<Record<Standing, Stuff>> = {
  done: 'built',
  moving: 'under-way',
  waiting: 'waiting',
  yours: 'yours',
  stopped: 'stopped',
  planned: 'base',
}
const stuffOf = (piece: Piece): Stuff =>
  piece.kind === 'task' ? TASK_STUFF[piece.standing] : piece.kind === 'report' ? 'sheet' : 'making'

export const KINDS = { base: 0, block: 1, sheets: 2 } as const

export interface Solid {
  /** The same through what a piece becomes: a report keeps the place and the solid of the research that made it. */
  id: string
  kind: (typeof KINDS)[keyof typeof KINDS]
  round: number
  bevel: number
  /** The base it stands on: its shadow stays on it. */
  on: Solid | null
  /** How soon after the first it comes up when the map opens. */
  order: number
  /** Everything about it that can change, in the order the drawing reads it. */
  to: readonly number[]
  /** Only drawn on the base: work not started. */
  outline: boolean
  warm: boolean
  /** Standing on the room's floor, how high what stands there is: that is its shadow. None for what lies on another. */
  casts?: number
  /** Its first page has its lines from near too: its name isn't printed there. */
  lined?: true
}

/** The order of a solid's changing values, as `to` holds them. */
export const AT = {
  z: 0,
  tall: 1,
  grown: 2,
  dim: 3,
  top: 4,
  side: 7,
  seam: 10,
  glow: 13,
  x: 14,
  y: 15,
  w: 16,
  h: 17,
} as const

const RISE = { pointed: 7, chosen: 16, found: 44, picked: 78, read: 26 }

/** How far a piece is raised over the base for what is asked of it now; what several ask, the most. */
export function raisedBy(key: string, now: Now): number {
  if (now.found) return now.found.has(key) ? (now.pointed === key ? RISE.picked : RISE.found) : 0
  return Math.max(
    now.pointed === key ? RISE.pointed : 0,
    now.chosen === key ? RISE.chosen : 0,
    now.read.has(key) ? RISE.read : 0,
  )
}

/** From how high a piece stands: its base's floor, or what it is piled on, which is as low as that when all is blank. */
export const footOf = ({ piece, foot = TOP, onFloor }: Pick<Spot, 'piece' | 'foot' | 'onFloor'>, now: Now): number =>
  !blank(piece.key, now) ? foot : foot > TOP && !onFloor ? TOP + (foot - TOP) * BLANK : onFloor ? foot * BLANK : foot

/** The height of a piece's top over the ground: where its words lie. */
export const topOf = (spot: Pick<Spot, 'piece' | 'foot' | 'tall' | 'size' | 'onFloor'>, now: Now): number =>
  footOf(spot, now) + tallOf(spot, now) + raisedBy(spot.piece.key, now)

/** How far the other projects step back for the one that is pointed at. */
const AWAY = 0.78

/** What steps forward together: a goal, or, among a person's projects, all of one of them. */
export const wholeOf = ({ of, island }: Land): string => of ?? island.id

/** How far what stands on one that isn't pointed at goes back, and its base, for the one that is. */
const stepsBack = (land: Land, now: Now, by: number): number =>
  now.land === null || now.land === wholeOf(land) ? 0 : land.of ? AWAY : by

/** How far a piece steps back: 0 not at all, 1 into the base. */
function dimOf(key: string, land: Land, now: Now): number {
  if (now.found) return now.found.has(key) ? 0 : 0.86
  if (now.read.has(key) || now.chosen === key || now.making?.key === key) return 0
  if (now.low.has(key)) return 0.9
  if (now.making || now.chosen) return 0.5
  if (now.kin && !now.kin.has(key)) return 0.5
  return stepsBack(land, now, 0.5)
}

/** A report keeps the solid of the research that made it, so its stack settles instead of being swapped. */
function idOf(piece: Piece): string {
  const task = piece.kind === 'making' ? piece.task.id : piece.kind === 'report' ? piece.taskId : null
  return task ? `made:${task}` : piece.key
}

const GLOW: Partial<Record<Stuff, number>> = { 'under-way': 0.85, yours: 1, making: 1 }

/** The light at a piece's foot: its own, or Sophia's violet on what is read, or was looked for and found. */
function glowOf(key: string, stuff: Stuff, now: Now): number {
  if (now.found) return now.found.has(key) ? 1 : 0
  return now.read.has(key) || now.up?.has(key) ? 1 : (GLOW[stuff] ?? 0)
}

interface OnBase {
  spot: Spot
  land: Land
  /** None where it stands on the room's own floor. */
  base: Solid | null
  order: number
}

/** How high what stands on the floor here is, all of it; 0 for what lies on something else. */
function castOf(spot: Spot, { spots }: Land, now: Now): number {
  if (footOf(spot, now) > 1) return 0
  const over = spots.filter((s) => Math.abs(s.x - spot.x) < spot.w / 2 && Math.abs(s.y - spot.y) < spot.h / 2)
  return Math.max(...over.map((s) => footOf(s, now) + tallOf(s, now)))
}

/** A report named beside it has lines on it; the one that is open has its name there. */
const linedOf = ({ piece, named }: Spot, now: Now) =>
  piece.kind !== 'task' && named !== undefined && now.chosen !== piece.key ? { lined: true as const } : {}

function pieceSolid({ spot, land, base, order }: OnBase, now: Now, palette: Palette): Solid {
  const { piece, x, y, w, h } = spot
  const stuff = stuffOf(piece)
  const { top, side } = palette.stuffs[blank(piece.key, now) ? 'base' : stuff]
  const warm = stuff === 'yours'
  const sheets = piece.kind !== 'task'
  const tall = tallOf(spot, now)
  return {
    id: idOf(piece),
    kind: sheets ? KINDS.sheets : KINDS.block,
    round: (sheets ? 8 : 13) * (spot.size ?? 1),
    bevel: sheets ? 1 : 2.4,
    on: base,
    order,
    to: [
      footOf(spot, now) + raisedBy(piece.key, now),
      tall,
      // What is into the base leaves no place cut in it either.
      isLow(piece.key, now) ? 0.9 : 1,
      dimOf(piece.key, land, now),
      ...top,
      ...side,
      ...(warm ? palette.you : palette.sophia),
      glowOf(piece.key, stuff, now),
      x,
      y,
      w,
      h,
    ],
    outline: isPlace(spot, now),
    warm,
    ...linedOf(spot, now),
    ...(base === null && !isPlace(spot, now) && { casts: castOf(spot, land, now) }),
  }
}

/** How much of a goal is done, along the front edge of its base; what isn't a goal has no such edge. */
const EDGELESS: ReadonlySet<Land['form']> = new Set(['zone'])
function edgeOf({ form, island }: Land, holds: boolean): number {
  if (EDGELESS.has(form)) return -1
  return holds && island.total > 0 ? island.done / island.total : 0
}

/** How far a base steps back: behind what is looked for, or beside the goal the person is in. */
function backOf(land: Land, holds: boolean, now: Now): number {
  if (now.found) return holds ? 0 : 0.8
  return stepsBack(land, now, 0.45)
}

function baseSolid(land: Land, order: number, now: Now, palette: Palette): Solid {
  const { box, island } = land
  const { top, side } = palette.stuffs.base
  // While something is looked for, only the goals that hold some of it are lit.
  const { found } = now
  const holds = !found || found.has(island.id) || land.spots.some((s) => found.has(s.piece.key))
  const size = land.size ?? 1
  return {
    id: `base:${island.id}`,
    kind: KINDS.base,
    round: 30 * size,
    bevel: 3.4,
    on: null,
    order,
    to: [
      OFF * size,
      floorOf(land) - OFF * size,
      1,
      backOf(land, holds, now),
      ...top,
      ...side,
      ...palette.sophia,
      edgeOf(land, holds),
      land.x,
      land.y,
      box.right - box.left,
      box.bottom - box.top,
    ],
    outline: false,
    warm: false,
  }
}

/** The ground plan of a first goal: only drawn, for nothing of it is built. */
function plotSolids(palette: Palette): Solid[] {
  const { box, places } = PLOT
  const { top, side } = palette.stuffs.base
  const whole = { x: box.right / 2, y: box.bottom / 2, w: box.right, h: box.bottom }
  return [whole, ...places].map((at, i) => ({
    id: `plot:${String(i)}`,
    kind: KINDS.block,
    round: i === 0 ? 30 : at.w === SHEET.w ? 8 : 13,
    bevel: 0,
    on: null,
    order: i * 2,
    to: [0, 0, 1, 0, ...top, ...side, ...palette.sophia, 0, at.x, at.y, at.w, at.h],
    outline: true,
    warm: false,
  }))
}

/** The whole model, each base before what stands on it. */
export function solidsOf(chart: Chart, now: Now, palette: Palette): Solid[] {
  if (chart.lands.length === 0) return now.bare ? [] : plotSolids(palette)
  return chart.lands.flatMap((land, i) => {
    if (land.form === 'ground') return []
    const base = land.bare ? null : baseSolid(land, i * 2, now, palette)
    return [
      ...(base ? [base] : []),
      ...land.spots.map((s, n) => pieceSolid({ spot: s, land, base, order: i * 2 + 5 + n * 0.7 }, now, palette)),
    ]
  })
}
