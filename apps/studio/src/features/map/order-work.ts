// Tasks (docs/plans/project-map.md): the work of every goal, by who it waits for. Each task is a piece on the room's floor
// with its name upright at its side, in columns that go back from the line where its group has its name. What waits on this
// person is larger and says what it asks, in front of all the rest, or at the left of them where there is too much to go
// back; what is done is a stack until it is pressed. Pure.
import { WAITS_ON_YOU } from '../../app/yours.ts'
import {
  acrossNamed,
  deepOf,
  done,
  group,
  groupOn,
  lookFrom,
  namedAt,
  rows,
  across,
  type Asked,
  type Named,
} from './order.ts'
import { rad } from './camera.ts'
import { union, type Chart, type Land, type Point, type Spot } from './map-layout.ts'
import type { Island, Piece, TaskPiece } from './map-model.ts'

const TASK: Named = { w: 84, h: 68, name: 204, row: 60, col: 36 }
/** With more than so many one behind another they are seen from farther, and two lines of a name take more of the floor. */
const DEEP = { from: 4, row: 88 }
/** What waits on this person says what it asks. */
const CALL: Named = { w: 176, h: 124, name: 272, row: 72, col: 40 }
const IN_HAND: { task: Named; call: Named } = {
  task: { w: 46, h: 40, name: 268, row: 30, col: 0 },
  call: { w: 70, h: 62, name: 244, row: 62, col: 0 },
}
/** Room for a group's name before it, or over it on a phone; and between one group and the next. */
const NAME = 64
const OVER = 72
const STREET = { desk: 48, hand: 46 }
/** Beside the one that is open the others are out of the window: it is read alone. */
const APART = 760
/** From how high it is seen, how near at the most, and what of a desk's window it may take. */
const UP = 50
const NEAREST = 1.4
const WINDOW = { w: 1384, h: 720 }
/** Between what is in front and the names of the rest. */
const FRONT = 46
/** What is done, stacked. */
const DONE = { w: 128, h: 88, gap: 22, tall: 13, high: 12 }
const MOST = { cards: 18, piles: 4, down: 5 }

const colsFor = (n: number) => Math.max(1, Math.ceil(n / MOST.down))

/** Its group says how it stands, so it says who has it. */
export function whoOf(piece: Piece): { piece: Piece; says?: string } {
  if (piece.kind !== 'task' || piece.standing === 'yours' || piece.standing === 'waiting') return { piece }
  return { piece, says: piece.doer ?? (piece.standing === 'planned' ? 'Unassigned' : piece.note) }
}

/** A group from the left end of the line its name is on, back; or, on a phone, from its name down. */
function zoneOf(
  island: Island,
  { x, y }: Point,
  size: Named,
  how: { narrow?: boolean; opens?: boolean; cols?: number } = {},
): Land {
  const pieces: readonly Piece[] = [...island.tasks, ...island.results].slice(0, MOST.cards)
  const cols = how.narrow ? 1 : (how.cols ?? colsFor(pieces.length))
  const [deep, w] = [deepOf(pieces.length, cols, size), acrossNamed(cols, size)]
  const back = !how.narrow
  const land = groupOn(island, {
    box: back
      ? { left: x, top: y - NAME - deep, right: x + w, bottom: y }
      : { left: x, top: y, right: x + w, bottom: y + OVER + deep },
    name: back ? { x, y: y - NAME + 26 } : { x, y: y + 6 },
    spots: namedAt(pieces.map(whoOf), size, cols, { x, y: back ? y - NAME : y + OVER, back }),
    beyond: island.tasks.length + island.results.length - pieces.length,
  })
  return how.opens ? { ...land, enters: true } : land
}

/** What is done is stacked out of the way: pressed, it is laid out like the rest. */
function heapOf(island: Island, { x, y }: Point, narrow: boolean): Land {
  const { tasks } = island
  const heaps = Math.min(MOST.piles, Math.max(1, Math.ceil(tasks.length / DONE.high)))
  // From above a stack is hardly taller than its top: a phone has its name over it as every other's is.
  const top = narrow ? y + OVER + 30 : y - NAME - DONE.h
  const at = rows(heaps, DONE, heaps, { x, y: top })
  const w = Math.max(184, across(heaps, DONE))
  const box = { left: x, top: narrow ? y : top, right: x + w, bottom: narrow ? top + DONE.h : y }
  const spots = tasks.flatMap((piece, i): Spot[] => {
    const place = at[i % heaps]
    const foot = Math.floor(i / heaps) * (DONE.tall + 2)
    return place ? [{ piece, ...place, foot, tall: DONE.tall, piled: true }] : []
  })
  const { reads: _reads, ...land } = groupOn(island, {
    box,
    name: { x, y: narrow ? y + 6 : y - NAME + 26 },
    spots,
    beyond: 0,
  })
  return { ...land, enters: true }
}

export const YOURS = 'group:yours'
export const COMPLETE = 'group:complete'

/** When it was finished, of what says so: the last of it is seen first. */
const doneAt = ({ todo }: TaskPiece): number => Date.parse(todo?.doneAt ?? '') || 0

/** The work of every goal, by who it waits for. */
export function groupsOf(all: readonly Island[]) {
  const tasks = all.flatMap((i) => i.tasks)
  const making = all.flatMap((i) => i.results.filter((r) => r.kind === 'making'))
  const of = (...standing: TaskPiece['standing'][]) => tasks.filter((t) => standing.includes(t.standing))
  return {
    yours: group('yours', WAITS_ON_YOU, of('yours')),
    active: group('active', 'Active', of('moving', 'waiting'), making),
    next: group('next', 'Up next', of('planned')),
    complete: group(
      'complete',
      'Complete',
      of('done').toSorted((a, b) => doneAt(b) - doneAt(a)),
    ),
    closed: group('closed', 'Closed', of('stopped')),
  }
}

const countOf = ({ tasks, results }: Island) => tasks.length + results.length
/** How many stand one behind another, in as many columns as they take. */
const downOf = (island: Island) => {
  const n = Math.min(countOf(island), MOST.cards)
  return Math.ceil(n / colsFor(n))
}
export const has = (island: Island) => countOf(island) > 0

/** One group after another from a corner on: to the right on a desk, and down on a phone. */
function oneByOne(groups: readonly Island[], { open, narrow }: Asked): Land[] {
  const most = Math.max(0, ...groups.filter((g) => g.id !== COMPLETE || g.id === open).map(downOf))
  const size = narrow ? IN_HAND : { task: most < DEEP.from ? TASK : { ...TASK, row: DEEP.row }, call: CALL }
  const lands: Land[] = []
  let at = 0
  for (const island of groups) {
    const isOpen = open === island.id
    const apart = isOpen ? APART : 0
    const from = at + (lands.length > 0 ? apart : 0)
    const corner = narrow ? { x: 0, y: from } : { x: from, y: 0 }
    const land =
      island.id === COMPLETE && !isOpen
        ? heapOf(island, corner, narrow)
        : zoneOf(island, corner, island.id === YOURS ? size.call : size.task, { narrow, opens: isOpen })
    lands.push(land)
    at = narrow ? land.box.bottom + STREET.hand + apart : land.box.right + STREET.desk + apart
  }
  return lands
}

/** What waits on this person before the rest of it, as many side by side as the rest is wide. */
function inFront(yours: Island, rest: readonly Land[], open: boolean): Land[] {
  const wide = Math.max(...rest.map((l) => l.box.right))
  const count = Math.min(yours.tasks.length, MOST.cards)
  const cols = Math.max(1, Math.min(count, Math.floor((wide + CALL.col) / (acrossNamed(1, CALL) + CALL.col))))
  const y = FRONT + NAME + deepOf(count, cols, CALL) + (open ? APART : 0)
  return [zoneOf(yours, { x: 0, y }, CALL, { cols }), ...rest]
}

/** How near a desk's window sees all of these, as they lie. */
function nearness(lands: readonly Land[]): number {
  const { left, top, right, bottom } = union(lands.map((l) => l.box))
  return Math.min(WINDOW.w / (right - left), WINDOW.h / ((bottom - top) * Math.sin(rad(UP))))
}

/** Everything in its place: what waits on the person in front, where the rest leaves more to be seen that way. */
function setOutAll(all: readonly Island[], asked: Asked): Land[] {
  const { yours, active, next, complete, closed } = groupsOf(all)
  const rest = [active, next, complete, closed].filter(has)
  const inRow = (how: Asked) => oneByOne([yours, ...rest].filter(has), how)
  if (asked.narrow || !has(yours) || rest.length === 0) return inRow(asked)
  const inDepth = (how: Asked) => inFront(yours, oneByOne(rest, how), how.open !== null)
  // Which of the two it is doesn't turn on what is open: a stack that is laid out moves nothing but its neighbours.
  const closedUp = { ...asked, open: null }
  return nearness(inDepth(closedUp)) > nearness(inRow(closedUp)) ? inDepth(asked) : inRow(asked)
}

export function workOf(all: readonly Island[], asked: Asked): Chart {
  const { narrow } = asked
  return done(
    { lands: setOutAll(all, asked) },
    {
      pose: lookFrom(-2, UP, narrow),
      most: narrow ? 1.1 : NEAREST,
      least: narrow ? 0.88 : 0.66,
      holds: true,
    },
  )
}
