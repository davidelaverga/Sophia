// Tasks on the board of the room (docs/plans/studio-room.md): the work of every goal, by who it waits for, each group a
// column with its name over it and each task a card with its own words on it. What waits on this person is first and larger,
// and says what it asks. A column that holds more than is seen says how many, and has the whole board once it is opened. A
// task that is open is as large as what is written on it, beside its own column; what no longer fits is off the board. Pure.
import { rad, type Pose } from './camera.ts'
import type { Box, Chart, Land, Spot } from './map-layout.ts'
import type { Island } from './map-model.ts'
import { groupOn, type Asked } from './order.ts'
import { COMPLETE, groupsOf, has, whoOf, YOURS } from './order-work.ts'
import { onBoard } from './set/lie.ts'
import { BOARD } from './set/place.ts'

/** The board, in the map's units; how far in from its frame it is written on, and between one column and the next. */
const WIDE = 1360
const METRE = WIDE / BOARD.w
const HIGH = BOARD.h * METRE
const IN = { side: 40, top: 26, bottom: 28 }
const APART = 26
/** Room for a column's name, and for how many more it holds under its last card. */
const NAME = 44
const MORE = 30
/** A card, one that asks something of this person, and between one and the next; how far each stands out of the board. */
const CARD = { h: 77, gap: 11, tall: 7 }
const CALL = { w: 344, h: 124 }
/** A column is no wider than its words are read well in. */
const WIDEST = 330
/** Opened, a column has all of the board. */
const OPEN = { cols: 4 }

const FREE = WIDE - 2 * IN.side
const DEEP = HIGH - IN.top - NAME - IN.bottom

/** From straight before it, and from far enough to have who sits before it in sight. */
const POSE: Pose = { turn: 0, up: rad(90), held: 1, leans: 0 }
const LENS = 1.75
/** What is looked at: the board with its frame, and under it the heads of who sits before it. */
const FRAME = 16
const HEADS = 130
const WHOLE: Box = { left: -FRAME, top: -FRAME, right: WIDE + FRAME, bottom: HIGH + HEADS }

const downIn = (h: number, deep: number) => Math.max(1, Math.floor((deep + CARD.gap) / (h + CARD.gap)))

const DONE = 2

interface Column {
  island: Island
  w: number
  /** How tall its cards are, how many side by side, and whether it has the board to itself. */
  h: number
  cols: number
  open: boolean
}

function columnAt({ island, w, h, cols, open }: Column, x: number): Land {
  const pieces = [...island.tasks, ...island.results]
  // What is done is out of the way: the last of it, and how much more there is.
  const most = island.id === COMPLETE && !open ? DONE : downIn(h, DEEP) * cols
  const some = pieces.slice(0, pieces.length > most ? Math.min(most, downIn(h, DEEP - MORE) * cols) : most)
  const wide = (w - (cols - 1) * APART) / cols
  const top = IN.top + NAME
  const spots = some.map((piece, i): Spot => ({
    ...whoOf(piece),
    x: x + (i % cols) * (wide + APART) + wide / 2,
    y: top + Math.floor(i / cols) * (h + CARD.gap) + h / 2,
    w: wide,
    h,
    tall: CARD.tall,
  }))
  const bottom = Math.max(top + h, ...spots.map((s) => s.y + s.h / 2))
  const beyond = pieces.length - some.length
  return {
    ...groupOn(island, {
      box: { left: x, top: IN.top, right: x + w, bottom },
      name: { x: x + 2, y: IN.top },
      spots,
      beyond,
    }),
    ...((beyond > 0 || open) && { enters: true }),
    ...(beyond > 0 && { more: { x: x + 4, y: bottom + 8 } }),
  }
}

/** All of them side by side, from the left. */
function columnsOf(groups: readonly Island[], free: number): Column[] {
  const calls = groups.some((g) => g.id === YOURS)
  const rest = groups.length - (calls ? 1 : 0)
  const each = Math.min(WIDEST, (free - (calls ? CALL.w : 0) - (groups.length - 1) * APART) / Math.max(1, rest))
  return groups.map((island) =>
    island.id === YOURS
      ? { island, w: CALL.w, h: CALL.h, cols: 1, open: false }
      : { island, w: each, h: CARD.h, cols: 1, open: false },
  )
}

function inARow(columns: readonly Column[]): Land[] {
  let x = IN.side
  return columns.map((column) => {
    const land = columnAt(column, x)
    x += column.w + APART
    return land
  })
}

/** The task that is open, beside its column; as many of the others as there is still room for, nearest first. */
function withOpen(columns: readonly Column[], page: NonNullable<Asked['page']>): Land[] | null {
  const own = columns.findIndex(({ island }) => island.tasks.some((t) => t.key === page.key))
  const column = columns[own]
  if (!column) return null
  let free = FREE - column.w - APART - page.w
  const near = columns.map((_, i) => i).toSorted((a, b) => Math.abs(a - own) - Math.abs(b - own))
  const stay = new Set([own])
  for (const i of near.slice(1)) {
    const takes = (columns[i]?.w ?? 0) + APART
    if (takes > free) break
    free -= takes
    stay.add(i)
  }
  let x = IN.side
  return columns.flatMap((c, i): Land[] => {
    if (!stay.has(i)) return []
    const land = columnAt(c, x)
    x += c.w + APART
    if (i !== own) return [land]
    const left = x
    x += page.w + APART
    return [openedIn(land, page, left)]
  })
}

/** Its card comes out of the column and grows beside it. */
function openedIn(land: Land, page: NonNullable<Asked['page']>, left: number): Land {
  const top = Math.max(IN.top, Math.min(IN.top + NAME, HIGH - IN.bottom - page.h))
  const itself = { x: left + page.w / 2, y: top + page.h / 2, w: page.w, h: page.h, page: true as const, tall: 22 }
  const piece = land.island.tasks.find((t) => t.key === page.key)
  const others = land.spots.filter((s) => s.piece.key !== page.key)
  return {
    ...land,
    spots: piece ? [...others, { piece, ...itself }] : others,
    box: { ...land.box, right: left + page.w, bottom: Math.max(land.box.bottom, top + page.h) },
  }
}

const LIES = onBoard({ metre: METRE, x: WIDE / 2, y: HIGH / 2 })

/** With nothing round it, only the columns. */
const BARE: Box = { left: 0, top: 0, right: WIDE, bottom: HIGH }

export function boardOf(all: readonly Island[], { open, page, room }: Asked): Chart {
  const groups = Object.values(groupsOf(all)).filter(has)
  // A task that is open is read among the others, from wherever it was pressed.
  const alone = page ? undefined : groups.find((g) => g.id === open)
  const columns: Column[] = alone
    ? [{ island: alone, w: FREE, h: CARD.h, cols: OPEN.cols, open: true }]
    : columnsOf(groups, FREE)
  return {
    lands: (page && withOpen(columns, page)) ?? inARow(columns),
    box: room ? WHOLE : BARE,
    look: { pose: POSE, most: 1.12, least: 0.55, holds: true, whole: room ? WHOLE : BARE, lens: LENS },
    ...(room ? { lies: { on: 'board' as const, lie: LIES } } : { clear: true }),
  }
}
