// Goals (docs/plans/project-map.md): each goal is its work built up from the room's floor, as tall as it is far, with what
// came of it beside that and its name before both. What waits on the person comes out of its stack towards them, and what
// asks for them stands in front. Pure.
import { along, done, from, nearFor, saidBy, type Asked } from './order.ts'
import { type Chart, type Land, type Point, type Spot } from './map-layout.ts'
import type { Island, MakingPiece, ReportPiece, TaskPiece } from './map-model.ts'
import { inside, openIn } from './order-map.ts'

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

export function goalsOf(all: readonly Island[], { open, narrow }: Asked): Chart {
  const asked = all.filter((i) => i.goal !== null).toSorted((a, b) => rank(a) - rank(b))
  const cols = narrow ? 2 : colsOf(asked.length)
  // What comes first stands nearest: the row in front, from its left. A phone goes down from the top.
  const lined = Array.from({ length: Math.ceil(asked.length / cols) }, (_, r) => asked.slice(r * cols, (r + 1) * cols))
  const inRows = narrow ? lined : lined.toReversed()
  const { name, street, clear, up, turn, least } = narrow ? HAND : DESK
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
  return {
    ...done(
      { lands: is ? openIn(lands, is, narrow) : lands },
      { pose: from(turn, up), most: narrow ? 1.12 : nearFor(lands.length, 1.12), least },
    ),
    inside: inside(narrow),
  }
}
