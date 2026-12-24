// The map with the room open and clear (docs/plans/studio-room.md): each goal is a row read from its left, what it is for,
// what is done, what is under way and what is left, each with who has it, and at the end what came of it. Everything of one
// goal is on its line, so nothing has to be joined to be understood. What is done is one pile once there is too much for the
// row. Pressed, a goal is set out alone. Pure.
import type { Chart, Land, Spot } from './map-layout.ts'
import type { Island, TaskPiece } from './map-model.ts'
import { aloneStraight, sheeted } from './order-goals.ts'
import { STRAIGHT } from './order-map.ts'
import { whoOf } from './order-work.ts'
import { done, from, nearFor, type Asked } from './order.ts'
import { pileOf, type Card } from './pile.ts'

const NAME = { w: 236, by: 28 }
const CARD: Card = { w: 178, h: 90, tall: 8 }
const SHEET: Card = { w: 58, h: 74, tall: 9 }
/** A report's name is beside it. */
const SAID = 120
const GAP = 14
const ROW = 112
/** The most on a line of each: more of the work is under what is done, or counted; more reports are under the last. */
const MOST = { tasks: 5, reports: 2 }

/** As it goes: what is done, then what is under way, what waits on this person, and what is left. */
const ORDER: readonly TaskPiece['standing'][] = ['done', 'stopped', 'moving', 'waiting', 'yours', 'planned']

/** What each place of the line holds: one task, or a pile of what is done. */
function lineOf(tasks: readonly TaskPiece[]): (readonly TaskPiece[])[] {
  const all = tasks.toSorted((a, b) => ORDER.indexOf(a.standing) - ORDER.indexOf(b.standing))
  if (all.length <= MOST.tasks) return all.map((t) => [t])
  const [over, rest] = [all.filter((t) => t.standing === 'done'), all.filter((t) => t.standing !== 'done')]
  const places = [...(over.length > 0 ? [over.toReversed()] : []), ...rest.map((t) => [t])]
  if (places.length <= MOST.tasks) return places
  // What is left the longest way off is under the last of them.
  return [...places.slice(0, MOST.tasks - 1), places.slice(MOST.tasks - 1).flat()]
}

function rowOf(island: Island, y: number): Land {
  const begins = NAME.w + NAME.by
  const line = y + CARD.h / 2
  const work = lineOf(island.tasks).flatMap((some, i): Spot[] => {
    const [first] = some
    // What waits on this person says that, and what it asks once it is open.
    const says = first && (whoOf(first).says ?? first.note)
    return pileOf(some, { x: begins + i * (CARD.w + GAP) + CARD.w / 2, y: line }, CARD, says)
  })
  const start = begins + (island.goal ? MOST.tasks * (CARD.w + GAP) + GAP : 0)
  const cols = island.goal ? MOST.reports : MOST.reports * 2 + 1
  const each = SHEET.w + SAID + GAP * 3
  const shown = island.results.slice(0, cols)
  const under = island.results.slice(cols)
  const made = shown.flatMap((piece, i) => {
    const some = [piece, ...(i === cols - 1 ? under : [])]
    const spots = pileOf(some, { x: start + i * each + SHEET.w / 2, y: line }, SHEET)
    return spots.map((s, n): Spot => (n === 0 ? { ...s, named: SAID } : s))
  })
  const right = begins + MOST.tasks * (CARD.w + GAP) + GAP + MOST.reports * each
  return {
    island,
    form: 'tower',
    enters: true,
    x: right / 2,
    y: line,
    name: { x: 0, y: y + 2, w: NAME.w },
    aim: { x: 0, y, w: right },
    spots: [...work, ...made],
    beyond: 0,
    box: { left: 0, top: y, right, bottom: y + CARD.h + 8 },
  }
}

export function clearOf(all: readonly Island[], { open, room }: Asked): Chart {
  const is = all.find((i) => i.id === open)
  const lands = is ? aloneStraight(is) : all.map((island, i) => rowOf(island, i * ROW))
  // From straight over them, and from farther through a longer lens: a column is a column.
  const look = { pose: { ...from(0, 90), leans: 0.3 }, most: nearFor(lands.length, 1), least: 0.62, lens: 1.75 }
  const chart: Chart = { ...done({ lands }, look), inside: STRAIGHT, clear: true }
  return room ? sheeted(chart) : chart
}
