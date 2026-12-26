// The map (docs/plans/project-map.md): every goal with its work and what came of it, together on the room's floor, its
// name upright before them. Nothing is under them: what is of one goal is what stands together. Each piece takes the next
// free place of its goal and each goal the next of the map, so one that joins moves none. Gone into, a goal sets its pieces
// out to be read, each with its own name, and the others leave it the room. Pure.
import type { Pose } from './camera.ts'
import { boxOf, cells, type Box, type Chart, type Land, type Point, type Spot } from './map-layout.ts'
import type { Island, Piece } from './map-model.ts'
import {
  across,
  acrossNamed,
  BESIDE,
  captioned,
  deepOf,
  done,
  down,
  from,
  LEAF,
  LEAF_IN_HAND,
  lookFrom,
  namedAt,
  nearFor,
  rows,
  saidBy,
  wideOf,
  type Asked,
  type Named,
} from './order.ts'

// ── A goal on the map ───────────────────────────────────────────────────────────────────────────────────────────────

const BLOCK = { w: 104, h: 66, gap: 18, cols: 2, rows: 8 }
const PAGE = { w: 82, h: 100, gap: 18, rows: 4 }
/** Between its work and what came of it. */
const BY = 40
/** What the least of them takes. */
const LEAST = 250

/** A desk's map and a phone's: the room for a name before its goal, and between one goal and the next, for her light. */
interface Ways {
  /** How many reports stand side by side, and that many where no work is beside them. */
  pages: number
  loose: number
  name: number
  street: Point
  /** How much farther forward every other column stands: goals are places, and not a table's cells. */
  shift: number
}
/** How wide for its height the map is, as it is seen. */
const SHAPE = 2.5
const WAYS: { desk: Ways; hand: Ways } = {
  desk: { pages: 3, loose: 5, name: 178, street: { x: 128, y: 96 }, shift: 74 },
  hand: { pages: 2, loose: 4, name: 266, street: { x: 84, y: 84 }, shift: 0 },
}
/** How wide a goal may be, and its name, whatever stands behind it. */
const wideFor = ({ pages }: Ways) => across(BLOCK.cols, BLOCK) + BY + across(pages, PAGE)
/** A phone goes down, two and two. */
const IN_HAND = 2

type Shape = typeof BLOCK
const pagesOf = ({ goal }: Island, { pages, loose }: Ways): Shape => ({ ...PAGE, cols: goal ? pages : loose })

interface Taken {
  spots: Spot[]
  /** How far from its back its front is. */
  deep: number
}

/** The first pieces in rows from the back left, on the floor. */
function stood(pieces: readonly Piece[], size: Shape, at: Point): Taken {
  const some = pieces.slice(0, size.cols * size.rows)
  const places = rows(some.length, size, size.cols, at)
  return {
    spots: some.flatMap((piece, i) => {
      const place = places[i]
      return place ? [{ piece, ...place }] : []
    }),
    deep: down(Math.ceil(some.length / size.cols), size),
  }
}

const deepest = (tasks: number, results: number, pages: Shape) =>
  Math.max(
    PAGE.h,
    down(Math.min(BLOCK.rows, Math.ceil(tasks / BLOCK.cols)), BLOCK),
    down(Math.min(pages.rows, Math.ceil(results / pages.cols)), pages),
  )
/** What it keeps clear: itself with one more of each, so one that joins seldom moves its neighbours. */
const kept = (island: Island, ways: Ways) =>
  deepest(island.tasks.length + 1, island.results.length + 1, pagesOf(island, ways))

function goalOn(island: Island, { x, y }: Point, ways: Ways): Land {
  const { goal, tasks, results } = island
  const work = stood(tasks, BLOCK, { x, y })
  const made = stood(results, pagesOf(island, ways), { x: goal ? x + across(BLOCK.cols, BLOCK) + BY : x, y })
  const spots = [...work.spots, ...made.spots]
  // Its name is before what stands there, and not before the room it keeps.
  const front = y + Math.max(BLOCK.h, work.deep, made.deep)
  const right = Math.max(x + LEAST, ...spots.map((s) => s.x + s.w / 2))
  const box = { left: x, top: y, right, bottom: front + ways.name }
  return {
    ...onFloor(island, box),
    form: 'goal',
    name: { x, y: front + 20, w: wideFor(ways) },
    spots,
    beyond: tasks.length + results.length - spots.length,
  }
}

const onFloor = (island: Island, box: Box) => ({
  island,
  enters: true,
  x: (box.left + box.right) / 2,
  y: (box.top + box.bottom) / 2,
  aim: { x: box.left, y: box.top, w: box.right - box.left },
  box,
})

// ── A goal one is in ────────────────────────────────────────────────────────────────────────────────────────────────

const TASK: { desk: Named; hand: Named } = {
  desk: { w: 60, h: 50, name: 212, row: 76, col: 40 },
  hand: { w: 46, h: 40, name: 268, row: 56, col: 0 },
}
/** The most of its tasks in a column, and columns; the most reports side by side. */
const SET = { down: 4, cols: 3, pages: 3 }
/** From straight over them a column is as long on the screen as on the floor: fewer to each, and closer. */
const FLAT = { down: 3, task: { ...TASK.desk, row: 54 } }
/** Room for a report's name before its sheets, and between them and the row behind. */
const SAID = 78
const BEHIND = 22
/** Between its work and what came of it; and room for its name, and what it is for, before them or over them. */
const ROOM = { by: 56, name: 196, over: 330, under: 44 }

/** Its work goes back from the line its name is on, and what came of it stands beside that. */
function setOnDesk({ tasks, results }: Island, straight: boolean) {
  const { down: most, task } = straight ? FLAT : { down: SET.down, task: TASK.desk }
  const cols = Math.min(SET.cols, Math.ceil(tasks.length / most))
  const by = tasks.length > 0 ? acrossNamed(cols, task) + ROOM.by : 0
  const made = results.map((piece, i) =>
    captioned(piece, LEAF, {
      x: by + (i % SET.pages) * (LEAF.name + BESIDE),
      line: -SAID - Math.floor(i / SET.pages) * (LEAF.h + SAID + BEHIND),
    }),
  )
  const spots = [...namedAt(said(tasks), task, cols, { x: 0, y: -14, back: true }), ...made]
  const right = Math.max(wideOf(task) * 2, ...spots.map((s) => reachOf(s)))
  const top = Math.min(-LEAF.h, ...spots.map((s) => s.y - s.h / 2))
  return { spots, box: { left: 0, top, right, bottom: ROOM.name }, name: { x: 0, y: 26 } }
}
/** Where a piece ends to the right, its name with it. */
const reachOf = ({ x, w, named = 0, under }: Spot) => (under ? x - w / 2 + named : x + w / 2 + 16 + named)

const said = (some: readonly Piece[]) => some.map((piece) => ({ piece }))

/** A phone goes down from its name. */
function setInHand({ tasks, results }: Island) {
  const under = ROOM.over + deepOf(tasks.length, 1, TASK.hand) + (tasks.length > 0 ? ROOM.under : 0)
  return {
    spots: [
      ...namedAt(said(tasks), TASK.hand, 1, { x: 0, y: ROOM.over, back: false }),
      ...namedAt(said(results), LEAF_IN_HAND, 1, { x: 0, y: under, back: false }),
    ],
    box: {
      left: -14,
      top: 0,
      right: acrossNamed(1, LEAF_IN_HAND),
      bottom: under + deepOf(results.length, 1, LEAF_IN_HAND) + 20,
    },
    name: { x: 0, y: 6 },
  }
}

const moved = ({ left, top, right, bottom }: Box, by: Point): Box => ({
  left: left + by.x,
  top: top + by.y,
  right: right + by.x,
  bottom: bottom + by.y,
})

/** A goal with all that is of it set out to be read, from its far left corner: the map's and Goals' own. */
export function setOut(island: Island, corner: Point, narrow: boolean, straight = false): Land {
  const { spots, box, name } = narrow ? setInHand(island) : setOnDesk(island, straight)
  const by = { x: corner.x - box.left, y: corner.y - box.top }
  const at = moved(box, by)
  return {
    ...onFloor(island, at),
    form: 'goal',
    name: { x: name.x + by.x, y: name.y + by.y, w: at.right - name.x - by.x },
    spots: spots.map((s) => ({ ...s, x: s.x + by.x, y: s.y + by.y })),
    beyond: 0,
  }
}
/** From where it is read: as near to straight on as leaves everything standing. */
export const inside = (narrow: boolean) => lookFrom(-3, 52, narrow)
/** With the room open and clear nothing is at an angle, one goal no more than all of them. */
export const STRAIGHT: Pose = { ...lookFrom(0, 90, false), leans: 0.3 }

// ── All of them ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** How far the others leave the one that is open. */
const APART = 420

const middleOf = ({ left, top, right, bottom }: Box): Point => ({ x: (left + right) / 2, y: (top + bottom) / 2 })

/** To which side of the one that is open another stands; to none when it is straight before it or behind it, or beside. */
const side = (n: number, middle: number, half: number) => (Math.abs(n - middle) < half ? 0 : Math.sign(n - middle))

/** The one that is open sets itself out from where it stood, and the rest give way to every side. */
export function openIn(lands: readonly Land[], open: Land, narrow: boolean): Land[] {
  const is = setOut(open.island, { x: 0, y: 0 }, narrow)
  const [was, now] = [middleOf(open.box), middleOf(is.box)]
  const at = { x: was.x - now.x, y: was.y - now.y }
  const [size, own] = [boxOf(is), boxOf(open)]
  const gives = { x: (size.w - own.w) / 2 + APART, y: (size.h - own.h) / 2 + APART }
  return lands.map((l) => {
    if (l === open) return shifted(is, at)
    const by = { x: side(l.x, open.x, own.w / 2) * gives.x, y: side(l.y, open.y, own.h / 2) * gives.y }
    return shifted(l, by)
  })
}

const shifted = (land: Land, by: Point): Land => ({
  ...land,
  x: land.x + by.x,
  y: land.y + by.y,
  name: { ...land.name, x: land.name.x + by.x, y: land.name.y + by.y },
  aim: { ...land.aim, x: land.aim.x + by.x, y: land.aim.y + by.y },
  spots: land.spots.map((s) => ({ ...s, x: s.x + by.x, y: s.y + by.y })),
  box: moved(land.box, by),
})

export function mapOf(all: readonly Island[], { open, narrow }: Pick<Asked, 'open' | 'narrow'>): Chart {
  const ways = narrow ? WAYS.hand : WAYS.desk
  const { name, street, shift } = ways
  const wide = wideFor(ways)
  const cellOf = narrow
    ? all.map((_, i) => ({ col: i % IN_HAND, row: Math.floor(i / IN_HAND) }))
    : cells(all.length, SHAPE, { w: wide, h: 380 })
  const deep: number[] = []
  all.forEach((island, i) => {
    const row = cellOf[i]?.row ?? 0
    deep[row] = Math.max(deep[row] ?? 0, kept(island, ways))
  })
  const topOf = (row: number) => deep.slice(0, row).reduce((sum, h) => sum + h + name + street.y, 0)
  const stands = { ...ways, name: narrow ? name : saidBy(all.length, name) }
  const lands = all.map((island, i) => {
    const { col, row } = cellOf[i] ?? { col: 0, row: 0 }
    return goalOn(island, { x: col * (wide + street.x), y: topOf(row) + (col % 2) * shift }, stands)
  })
  const is = lands.find((l) => l.island.id === open)
  const chart = done(
    { lands: is ? openIn(lands, is, narrow) : lands },
    {
      pose: narrow ? from(-4, 48) : from(-13, 41),
      most: narrow ? 0.94 : nearFor(all.length, 0.94),
      least: narrow ? 0.34 : 0.42,
      nears: true,
    },
  )
  return { ...chart, inside: inside(narrow) }
}
