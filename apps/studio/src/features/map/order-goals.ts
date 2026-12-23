// Goals (docs/plans/project-map.md): each goal is its work built up from the room's floor, as tall as it is far, with what
// came of it beside that and its name before both. What waits on the person comes out of its stack towards them, and what
// asks for them stands in front. Pure.
import { along, done, from, nearFor, saidBy, type Asked } from './order.ts'
import { type Box, type Chart, type Land, type Point, type Spot } from './map-layout.ts'
import type { Island, MakingPiece, ReportPiece, TaskPiece } from './map-model.ts'
import { inside, openIn, setOut, STRAIGHT } from './order-map.ts'
import { onTable } from './set/lie.ts'
import { TABLE } from './set/place.ts'

const BLOCK = { w: 172, h: 104 }
const PAGE = { w: 96, h: 116 }
const BETWEEN = 26
const TOWER = { w: BLOCK.w + BETWEEN + PAGE.w, h: PAGE.h }
/** The least across of one with no reports: its stack, and its name before it. */
const ALONE = 200
/** No stack is taller than this, however much its goal holds. */
const TALLEST = 178
/** How tall each stands in its goal's stack: what is done or under way is built, what isn't yet is a thin floor over it. */
const FLOOR: Readonly<Record<TaskPiece['standing'], number>> = {
  done: 27,
  moving: 27,
  waiting: 27,
  yours: 27,
  stopped: 7,
  planned: 7,
}
/** From the ground up. */
const BUILT: readonly TaskPiece['standing'][] = ['done', 'stopped', 'waiting', 'moving', 'yours', 'planned']
/** What waits on this person stands out of the stack, towards them. */
const OUT = 30

/** How much floor what stands `tall` hides behind it, seen from this high. */
const hides = (tall: number, up: number) => tall / Math.tan((up * Math.PI) / 180)

/** A desk's goals and a phone's: from how high, the room each leaves for its name before it, and what is between them. */
const DESK = { up: 31, name: 128, street: 104, clear: 36, turn: -8, least: 0.44 }
/** On the table of the room: from higher, so that all of it is seen, and closer together. */
const ON_TABLE = { up: 40, name: 148, street: 84, clear: 34, turn: 0, least: 0.4 }
const HAND = { up: 46, name: 236, street: 62, clear: 34, turn: -3, least: 0.4 }

function stackOf(tasks: readonly TaskPiece[], at: Point): Spot[] {
  let foot = 0
  const squeeze = Math.min(1, TALLEST / tasks.reduce((sum, t) => sum + FLOOR[t.standing] + 2, 1))
  return tasks
    .toSorted((a, b) => BUILT.indexOf(a.standing) - BUILT.indexOf(b.standing))
    .map((piece): Spot => {
      const tall = FLOOR[piece.standing] * squeeze
      const y = at.y + (piece.standing === 'yours' ? OUT : 0)
      const spot: Spot = { piece, x: at.x, y, ...BLOCK, foot, tall, piled: true }
      foot += tall + 2 * squeeze
      return spot
    })
}

const thick = (p: ReportPiece | MakingPiece) => 9 + Math.min(p.kind === 'report' ? p.cited : 4, 8) * 1.6

function pileOf(results: readonly (ReportPiece | MakingPiece)[], at: Point): Spot[] {
  let foot = 0
  return results.map((piece, i): Spot => {
    const tall = thick(piece)
    // Never quite one over the other, as a hand leaves them.
    const [x, y] = [at.x + ((i * 5) % 9) - 4, at.y + ((i * 7) % 11) - 5]
    const spot: Spot = { piece, x, y, ...PAGE, foot, tall, piled: true }
    foot += tall + 1
    return spot
  })
}

const tallest = (island: Island) =>
  Math.max(
    40,
    Math.min(
      TALLEST,
      island.tasks.reduce((sum, t) => sum + FLOOR[t.standing] + 2, 0),
    ),
  )

/** A goal from its near left corner, where its name begins: its stack, and what came of it a little behind. */
function towerOf(island: Island, { x, y }: Point, name: number): Land {
  const { w, h } = TOWER
  const front = y + h
  // Of one with nothing made yet the room for it is not looked at: it stands in the middle of the window.
  const right = x + (island.results.length > 0 ? w : ALONE)
  const box = { left: x, top: y, right, bottom: front + name }
  return {
    island,
    form: 'tower',
    enters: true,
    x: x + w / 2,
    y: y + h / 2,
    name: { x, y: front + OUT * 0.6 + 14, w },
    aim: { x, y, w },
    spots: [
      ...stackOf(island.tasks, { x: x + BLOCK.w / 2, y: front - BLOCK.h / 2 }),
      ...pileOf(island.results, { x: x + w - PAGE.w / 2, y: y + PAGE.h / 2 }),
    ],
    beyond: 0,
    box,
  }
}

/** What asks for the person first, then what moves, then what hasn't begun, and what is done last. */
function rank(island: Island): number {
  if (island.tasks.some((t) => t.standing === 'yours')) return 0
  if (island.tasks.some((t) => t.standing === 'moving') || island.results.some((r) => r.kind === 'making')) return 1
  return island.total > 0 && island.done === island.total ? 3 : 2
}

const colsOf = (n: number) => (n < 4 ? Math.max(1, n) : Math.min(4, Math.ceil(n / 2)))

/** How much of the table what lies on it may take, from its middle to its edge; and who sits behind it, in metres. */
const LAID = 0.98
/** What is piled up is seen farther back than it lies: it is that much nearer to the person. */
const NEARER = 0.1
const BEHIND = { out: 0.62, up: 0.86 }

/** On the table of the room, as large as it can be there; what is looked at is all of the table, and who sits behind it. */
export function tabled(chart: Chart): Chart {
  const { left, top, right, bottom } = chart.box
  const metre = Math.hypot(right - left, bottom - top) / 2 / (TABLE.r * LAID)
  const r = TABLE.r * metre
  const [x, y] = [(left + right) / 2, (top + bottom) / 2 - r * NEARER]
  const up = Math.tan(chart.look?.pose.up ?? 1)
  const whole: Box = { left: x - r, top: y - r - (BEHIND.out + BEHIND.up / up) * metre, right: x + r, bottom: y + r }
  return {
    ...chart,
    ...(chart.look && { look: { ...chart.look, whole } }),
    lies: { on: 'table', lie: onTable({ metre, x, y }) },
  }
}

/** In the room the one that is open has the table to itself. */
export const alone = (island: Island): Land[] => [setOut(island, { x: 0, y: 0 }, false)]
/** The same from straight over it, where its name and what can be done with it take the floor under them. */
export const aloneStraight = (island: Island): Land[] =>
  [setOut(island, { x: 0, y: 0 }, false, true)].map((l) => ({
    ...l,
    box: { ...l.box, top: l.box.top - 20, bottom: l.box.bottom + 24 },
  }))

/** With the room open and clear a goal is its name and, under it, one strip of all its work, as long as every other's: how far
 * it is, is how much of that is built. What came of it is under that. From straight over them. */
const STRIP = { w: 372, h: 54, gap: 5, most: 96, name: 76, under: 20, tall: 10 }
const LEAF = { w: 44, h: 54, gap: 12, most: 6, tall: 9 }
const CELL = { x: 72, y: 58, cols: 3 }
const STANDS: readonly TaskPiece['standing'][] = ['done', 'stopped', 'waiting', 'moving', 'yours', 'planned']

function stripAt(island: Island, { x, y }: Point): Land {
  const n = Math.max(1, island.tasks.length)
  const w = Math.min(STRIP.most, (STRIP.w - (n - 1) * STRIP.gap) / n)
  const line = y + STRIP.name + STRIP.h / 2
  const work = island.tasks
    .toSorted((a, b) => STANDS.indexOf(a.standing) - STANDS.indexOf(b.standing))
    .map((piece, i): Spot => ({
      piece,
      x: x + i * (w + STRIP.gap) + w / 2,
      y: line,
      w,
      h: STRIP.h,
      ...(piece.standing !== 'planned' && { tall: STRIP.tall }),
    }))
  const under = line + STRIP.h / 2 + STRIP.under
  const made = island.results.slice(0, LEAF.most).map((piece, i): Spot => ({
    piece,
    x: x + i * (LEAF.w + LEAF.gap) + LEAF.w / 2,
    y: under + LEAF.h / 2,
    w: LEAF.w,
    h: LEAF.h,
    tall: LEAF.tall,
  }))
  const box = { left: x, top: y, right: x + STRIP.w, bottom: under + LEAF.h }
  return {
    island,
    form: 'goal',
    enters: true,
    x: (box.left + box.right) / 2,
    y: (box.top + box.bottom) / 2,
    name: { x, y, w: STRIP.w },
    aim: { x, y, w: STRIP.w },
    spots: [...work, ...made],
    beyond: island.results.length - made.length,
    box,
  }
}

function stripsOf(goals: readonly Island[], open: string | null): Chart {
  const cols = goals.length < CELL.cols + 1 ? Math.max(1, goals.length) : CELL.cols
  const tall = STRIP.name + STRIP.h + STRIP.under + LEAF.h
  const is = goals.find((g) => g.id === open)
  const lands = is
    ? aloneStraight(is)
    : goals.map((g, i) => stripAt(g, { x: (i % cols) * (STRIP.w + CELL.x), y: Math.floor(i / cols) * (tall + CELL.y) }))
  return {
    ...done({ lands }, { pose: STRAIGHT, most: nearFor(lands.length, 1.12), least: 0.5, lens: 2.6 }),
    inside: STRAIGHT,
    clear: true,
  }
}

export function goalsOf(all: readonly Island[], { open, narrow, room, clear: straight }: Asked): Chart {
  const asked = all.filter((i) => i.goal !== null).toSorted((a, b) => rank(a) - rank(b))
  if (straight) return stripsOf(asked, open)
  const cols = narrow ? 2 : colsOf(asked.length)
  // What comes first stands nearest: the row in front, from its left. A phone goes down from the top.
  const lined = Array.from({ length: Math.ceil(asked.length / cols) }, (_, r) => asked.slice(r * cols, (r + 1) * cols))
  const inRows = narrow ? lined : lined.toReversed()
  const { name, street, clear, up, turn, least } = narrow ? HAND : room ? ON_TABLE : DESK
  const lefts = along(
    Array.from({ length: cols }, () => TOWER.w),
    street,
  )
  let y = 0
  const lands = inRows.flatMap((row) => {
    // The names of the row behind are read over the tallest of this one.
    y += hides(Math.max(...row.map((g) => tallest(g))), up) + clear
    const top = y
    y += TOWER.h + name
    return row.map((g, c) => towerOf(g, { x: lefts[c] ?? 0, y: top }, narrow ? name : saidBy(asked.length, name)))
  })
  // The one that is open is set out to be read, as the map has it.
  const is = lands.find((l) => l.island.id === open)
  const laid = is ? (room ? alone(is.island) : openIn(lands, is, narrow)) : lands
  const chart = {
    ...done({ lands: laid }, { pose: from(turn, up), most: narrow ? 1.12 : nearFor(lands.length, 1.12), least }),
    inside: inside(narrow),
  }
  return room ? tabled(chart) : chart
}
