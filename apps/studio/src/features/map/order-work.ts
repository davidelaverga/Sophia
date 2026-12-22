// Tasks (docs/plans/project-map.md): the work of every goal, by who it waits for. Each task is a piece on the room's floor
// with its name upright at its side, in columns that go back from one line, where each group has its name. What waits on
// this person is at the left, larger, and says what it asks; what is done is a stack until it is pressed. Pure.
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
import type { Chart, Land, Point, Spot } from './map-layout.ts'
import type { Island, Piece, TaskPiece } from './map-model.ts'

const TASK: Named = { w: 60, h: 50, name: 212, row: 76, col: 40 }
/** What waits on this person says what it asks. */
const CALL: Named = { w: 142, h: 96, name: 330, row: 84, col: 44 }
const IN_HAND: { task: Named; call: Named } = {
  task: { w: 46, h: 40, name: 268, row: 30, col: 0 },
  call: { w: 70, h: 62, name: 244, row: 62, col: 0 },
}
/** Room for a group's name before it, or over it on a phone; and between one group and the next. */
const NAME = 64
const OVER = 72
const STREET = { desk: 76, hand: 46 }
/** Beside the one that is open the others are out of the window: it is read alone. */
const APART = 760
/** What is done, stacked. */
const DONE = { w: 128, h: 88, gap: 22, tall: 13, high: 12 }
const MOST = { cards: 18, piles: 4, down: 8 }

/** Its group says how it stands, so it says who has it. */
function whoOf(piece: Piece): { piece: Piece; says?: string } {
  if (piece.kind !== 'task' || piece.standing === 'yours' || piece.standing === 'waiting') return { piece }
  return { piece, says: piece.doer ?? (piece.standing === 'planned' ? 'Unassigned' : piece.note) }
}

/** A group from the left end of the line its name is on, back; or, on a phone, from its name down. */
function zoneOf(island: Island, { x, y }: Point, size: Named, how: { narrow?: boolean; opens?: boolean } = {}): Land {
  const pieces: readonly Piece[] = [...island.tasks, ...island.results].slice(0, MOST.cards)
  const cols = how.narrow ? 1 : Math.max(1, Math.ceil(pieces.length / MOST.down))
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
  const w = Math.max(210, across(heaps, DONE))
  const box = { left: x, top: narrow ? y : top, right: x + w, bottom: narrow ? top + DONE.h : y }
  const spots = tasks.flatMap((piece, i): Spot[] => {
    const place = at[i % heaps]
    const foot = Math.floor(i / heaps) * (DONE.tall + 2)
    return place ? [{ piece, ...place, foot, tall: DONE.tall, onFloor: true, piled: true }] : []
  })
  const { reads: _reads, ...land } = groupOn(island, {
    box,
    name: { x, y: narrow ? y + 6 : y - NAME + 26 },
    spots,
    beyond: 0,
  })
  return { ...land, enters: true }
}

/** The work of every goal, by who it waits for. */
function groupsOf(all: readonly Island[]) {
  const tasks = all.flatMap((i) => i.tasks)
  const making = all.flatMap((i) => i.results.filter((r) => r.kind === 'making'))
  const of = (...standing: TaskPiece['standing'][]) => tasks.filter((t) => standing.includes(t.standing))
  return {
    yours: group('yours', 'For you', of('yours')),
    active: group('active', 'Active', of('moving', 'waiting'), making),
    next: group('next', 'Up next', of('planned')),
    complete: group('complete', 'Complete', of('done')),
    closed: group('closed', 'Closed', of('stopped')),
  }
}

const has = (island: Island) => island.tasks.length + island.results.length > 0

/** On from here by so much: to the right on a desk, and down on a phone. */
const onBy = ({ x, y }: Point, by: number, narrow: boolean): Point =>
  narrow ? { x: 0, y: y + by } : { x: x + by, y: 0 }

export function workOf(all: readonly Island[], { open, narrow }: Asked): Chart {
  const { yours, active, next, complete, closed } = groupsOf(all)
  const size = narrow ? IN_HAND : { task: TASK, call: CALL }
  const street = narrow ? STREET.hand : STREET.desk
  const lands: Land[] = []
  let at: Point = { x: 0, y: 0 }
  for (const island of [yours, active, next, complete, closed].filter(has)) {
    const isOpen = open === island.id
    const apart = isOpen ? APART : 0
    const from = lands.length > 0 ? onBy(at, apart, narrow) : at
    const land =
      island === complete && !isOpen
        ? heapOf(island, from, narrow)
        : zoneOf(island, from, island === yours ? size.call : size.task, { narrow, opens: isOpen })
    lands.push(land)
    at = onBy({ x: land.box.right, y: land.box.bottom }, street + apart, narrow)
  }
  return done({ lands }, { pose: lookFrom(-2, 50, narrow), most: 1.1, least: narrow ? 0.88 : 0.66, holds: true })
}
