// Any section as a list (docs/plans/project-map.md): the same pieces, small, one under another, each with all that is said
// of it on its own line, seen from right over them so every column is straight. What stands together keeps its name over
// its rows. In Goals a goal is one row, its work laid beside its name, and pressed it is its rows. Pure.
import type { Order } from '../../app/map.ts'
import { rad, type Pose } from './camera.ts'
import { chartOf, type Chart, type Land, type Spot } from './map-layout.ts'
import { piecesOf, type Island, type Piece } from './map-model.ts'
import { monthsOf } from './order-knowledge.ts'
import { groupsOf, has } from './order-work.ts'
import { group, type Asked } from './order.ts'

/** What of a stage a list takes: from its left, how wide it is, and whether a line of it has columns. */
export interface Rows {
  left: number
  wide: number
  columns: boolean
}

/** What is beside a piece's name on its line: where it is from, who has it, and how it stands or when it was. */
export interface Line {
  from: string
  who: string
  state: string
  /** What it asks of this person, under its name. */
  asks: string | null
  /** How much of the list its row takes. */
  tall: number
}

/** From right over it, and the eye keeps still: nothing leans, and a column is one from its first row to its last. */
const OVER: Pose = { turn: 0, up: rad(90), held: 1, leans: 0 }

/** A list is as wide as its columns are still read as one line. */
const WIDEST = 1040
const PHONE = 720
/** What the field and what it offers take of the right; and the least a list is left beside them. */
const FIELD = 428
const NARROWEST = 760
/** The app's own margin, where a section's name begins (section-stage.css, --ws-side). */
const sideOf = (w: number) => (w < PHONE ? 16 : Math.max(Math.min(44, Math.max(24, w * 0.03)), (w - 1420) / 2 + 44))

export function rowsIn(w: number): Rows {
  const side = Math.round(sideOf(w))
  // What the field offers comes down at the right, over nothing of the list where there is room for both.
  const beside = w - side - FIELD
  return { left: side, wide: Math.min(WIDEST, beside >= NARROWEST ? beside : w - 2 * side), columns: w >= PHONE }
}

const TASK = { w: 38, h: 28, tall: 9 }
const SHEET = { w: 25, h: 31, tall: 6 }
/** From the row's edge to its words, whichever of the two it is. */
export const WORDS = 54
/** A row, one that asks something or, on a phone, says the rest under its name; and one that is a goal. */
const TALL = { row: 44, more: 62, goal: 60, held: 96 }
/** As much as is said in words of what is new, and what each of them takes, on a desk and on a phone. */
export const LINES = { most: 4, desk: 34, hand: 58 }
/** A group's name over its rows, and what is between one group and the next. */
const NAME = 32
const BETWEEN = 34
/** A goal's work beside its name: from what part of the row on, and each of it. */
const STRIP = { from: 0.5, under: 58, task: { w: 40, h: 26 }, sheet: { w: 22, h: 28 }, gap: 7 }

/** Over the rows of a goal that is open: its name, and on a phone what can be done to it under that. */
const OPEN = { name: 62, acts: 56 }

const asksOf = (piece: Piece) => (piece.kind === 'task' && piece.standing === 'yours' ? piece.asks : null)

/** Work nobody has says so; what waits on this person is theirs. */
const whoOf = (piece: Piece): string => {
  if (piece.kind === 'making') return 'Sophia'
  if (piece.kind === 'report')
    return piece.cited === 0 ? '' : `${String(piece.cited)} ${piece.cited === 1 ? 'source' : 'sources'}`
  return piece.doer ?? (piece.standing === 'yours' ? 'You' : 'Unassigned')
}

const lineOf = (piece: Piece, from: string, says?: string): Omit<Line, 'tall'> => ({
  from,
  who: whoOf(piece),
  state: says ?? (piece.kind === 'task' ? piece.state : piece.note),
  asks: asksOf(piece),
})

interface Row {
  piece: Piece
  line: Omit<Line, 'tall'>
}

const tallOf = ({ line }: Row, { columns }: Rows) => (line.asks || !columns ? TALL.more : TALL.row)

function spotIn({ piece, line }: Row, y: number, { wide }: Rows, row: number): Spot {
  const size = piece.kind === 'task' ? TASK : SHEET
  // A task that isn't begun is its outline here too.
  const { tall, ...of } = size
  return {
    piece,
    x: TASK.w / 2,
    y,
    ...of,
    ...(piece.standing !== 'planned' && { tall }),
    size: 0.5,
    named: wide - WORDS,
    line: { ...line, tall: row },
  }
}

type Place = { from: number; how: Rows; name?: number }

/** What stands together, its name over its rows. */
function listed(
  island: Island,
  rows: readonly Row[],
  { from, how, name = NAME }: Place,
  more: Partial<Land> = {},
): Land {
  let y = from + name
  const spots = rows.map((row) => {
    const tall = tallOf(row, how)
    y += tall
    return spotIn(row, y - tall / 2, how, tall)
  })
  return {
    island,
    form: 'zone',
    reads: true,
    x: how.wide / 2,
    y: (from + y) / 2,
    name: { x: 0, y: from, w: how.wide },
    aim: { x: 0, y: from, w: how.wide },
    spots,
    beyond: 0,
    box: { left: 0, top: from, right: how.wide, bottom: y },
    ...more,
  }
}

/** A goal in one row: its name, and beside it, or under it on a phone, all its work as it stands, closer together where
 * there is much of it. */
function goalIn(island: Island, { from, how }: Place): Land {
  const tall = how.columns ? TALL.goal : TALL.held
  const mid = from + (how.columns ? TALL.goal / 2 : STRIP.under + STRIP.sheet.h / 2)
  const pieces = piecesOf(island)
  const sizes = pieces.map((p) => (p.kind === 'task' ? STRIP.task : STRIP.sheet))
  const start = how.columns ? how.wide * STRIP.from : 0
  const takes = sizes.reduce((sum, s) => sum + s.w + STRIP.gap, 0)
  const by = Math.min(1, (how.wide - start) / Math.max(1, takes))
  let x = start
  const spots = pieces.map((piece, i): Spot => {
    const { w, h } = sizes[i] ?? STRIP.task
    const spot: Spot = {
      piece,
      x: x + (w * by) / 2,
      y: mid,
      w: w * by,
      h,
      ...(piece.standing !== 'planned' && { tall: TASK.tall }),
      size: 0.5,
      piled: true,
    }
    x += (w + STRIP.gap) * by
    return spot
  })
  return {
    island,
    form: 'tower',
    enters: true,
    x: how.wide / 2,
    y: mid,
    name: { x: 0, y: from + 8, w: how.columns ? start - 20 : how.wide },
    aim: { x: 0, y: from, w: how.wide },
    spots,
    beyond: 0,
    box: { left: 0, top: from, right: how.wide, bottom: from + tall },
  }
}

const NEW = 'new'
const isNews = ({ id }: Island) => id === `group:${NEW}`

/** By the goal each is of. */
const fromOf = (all: readonly Island[]) => new Map(all.flatMap((i) => piecesOf(i).map((p) => [p.key, i.title])))

/** What this section has, as it is grouped there. */
function groupsIn(order: Order, all: readonly Island[], { changed, year }: Asked): Island[] {
  if (order === 'work') return Object.values(groupsOf(all)).filter(has)
  if (order === 'knowledge') return monthsOf(all, year)
  if (order !== 'updates') return all.filter((i) => piecesOf(i).length > 0)
  const isNew = ({ key }: Piece) => changed.has(key)
  const [tasks, results] = [all.flatMap((i) => i.tasks.filter(isNew)), all.flatMap((i) => i.results.filter(isNew))]
  return [group(NEW, 'Since you last looked', tasks, results)]
}

/** What the words leave of it: all of a goal when they find the goal itself. */
function leftOf(island: Island, keeps: ReadonlySet<string> | null | undefined): Island {
  if (!keeps || keeps.has(island.id)) return island
  return {
    ...island,
    tasks: island.tasks.filter((p) => keeps.has(p.key)),
    results: island.results.filter((p) => keeps.has(p.key)),
  }
}

/** What is new, with what of it is no piece said under its name. */
function newsIn(island: Island, rows: readonly Row[], { from, how }: Place, { lines }: Asked): Land {
  const told = lines.slice(0, LINES.most)
  const name = NAME + told.length * (how.columns ? LINES.desk : LINES.hand)
  return listed(island, rows, { from, how, name }, { lines: told, beyond: lines.length - told.length })
}

/** A goal that is open: what can be done to it is where the others have their work, or under its name on a phone. */
function openGoal(goal: Island, rows: readonly Row[], { from, how }: Place): Land {
  const { columns, wide } = how
  const acts = columns ? { x: wide * STRIP.from, y: from - 2 } : { x: 0, y: from + STRIP.under - 12 }
  const name = columns ? OPEN.name : OPEN.name + OPEN.acts
  return listed(goal, rows, { from, how, name }, { form: 'tower', enters: true, acts })
}

const isKept = (island: Island, keeps: Asked['keeps']) =>
  !keeps || keeps.has(island.id) || piecesOf(island).some((p) => keeps.has(p.key))

function landsOf(order: Order, all: readonly Island[], how: Rows, asked: Asked): Land[] {
  const from = fromOf(all)
  let y = 0
  const put = (land: Land, by: number) => {
    y = land.box.bottom + by
    return land
  }
  // Under its goal's own name a row doesn't say it again.
  const own = order === 'map' || order === 'goals'
  const rows = (island: Island): Row[] =>
    piecesOf(island).map((piece) => ({
      piece,
      line: lineOf(piece, own ? '' : (from.get(piece.key) ?? ''), asked.changed.get(piece.key)),
    }))
  if (order === 'goals')
    return all
      .filter((i) => i.goal !== null && isKept(i, asked.keeps))
      .map((goal) =>
        goal.id === asked.open
          ? put(openGoal(goal, rows(goal), { from: y + 8, how }), BETWEEN)
          : put(goalIn(goal, { from: y, how }), 0),
      )
  return groupsIn(order, all, asked)
    .map((island) => leftOf(island, asked.keeps))
    .filter((island) => has(island) || isNews(island))
    .map((island) => {
      if (isNews(island)) return put(newsIn(island, rows(island), { from: y, how }, asked), BETWEEN)
      return put(listed(island, rows(island), { from: y, how }, own && island.goal ? { form: 'tower' } : {}), BETWEEN)
    })
}

/** This section as a list; with nothing in it, as it is without. Where nothing is new Updates has all of it, as the map does. */
export function rowsOf(order: Order, all: readonly Island[], how: Rows, asked: Asked): Chart {
  const lands = landsOf(
    order === 'updates' && asked.changed.size + asked.lines.length === 0 ? 'map' : order,
    all,
    how,
    asked,
  )
  const bottom = lands.at(-1)?.box.bottom ?? 0
  if (lands.length === 0) return chartOf([])
  return {
    lands,
    box: { left: 0, top: 0, right: how.wide, bottom },
    look: { pose: OVER, most: 1, least: 1, holds: true, rolls: true },
  }
}
