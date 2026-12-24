// The map on the table of the room (docs/plans/studio-room.md), seen from over it: every goal in one row across its middle,
// and what someone has in their hands before them, as cards at a table. What waits on this person is on their own side. Who
// has something and isn't here has a place too, with their name and nobody on the chair: the board says it is theirs, not
// that they came. What is nobody's, not begun or done stays with its goal. A thread from a goal to what of it is out is drawn
// only while one of the two is pointed at; with all goals in a row none has to cross another. Pure.
import type { Box, Chart, Hold, Land, Point, Spot } from './map-layout.ts'
import { LOOSE, type Hand, type Island, type Piece, type TaskPiece } from './map-model.ts'
import { alone, tabled } from './order-goals.ts'
import { from, type Asked, type AtTable } from './order.ts'
import { pileOf, type Card } from './pile.ts'
import { onTable } from './set/lie.ts'
import { TABLE } from './set/place.ts'

/** More goals than this don't fit across the table: the map is then clear of it (order-clear.ts). */
export const ACROSS = 8

/** How many of the map's units a metre of the room is; and the table's own places below are in metres, y away from the person. */
const METRE = 250
const at = (x: number, y: number): Point => ({ x: x * METRE, y: -y * METRE })

const CARD: Card = { w: 0.78 * METRE, h: 0.33 * METRE, tall: 7 }
/** What waits on this person says what it asks. */
const CALL: Card = { w: 0.86 * METRE, h: 0.36 * METRE, tall: 9 }
/** Before each seat, from the one beside her light to the nearest. */
const HANDS: readonly (readonly [number, number])[] = [
  [0.54, 1.33],
  [0.95, 0.98],
  [1.15, 0.62],
  [1.25, 0.26],
]
const HERS = at(0, 0.98)
/** On this person's own side: so many beside each other, and how far away. */
const MINE = { y: -1.13, most: 3, by: 0.05 }
/** Three of them are that much narrower, for the table is round. */
const THREE = 0.74 * METRE
/** The goals: where their row is, how long at the most, and how wide each may be. */
const ROW = { y: -0.17, long: 3.2, least: 0.38, most: 0.62 }
const BLOCK = { w: 0.23, h: 0.17, tall: 7, high: 60 }
const PAGE = { w: 0.12, h: 0.15, tall: 5 }
const NAMED = { under: 0.05, deep: 0.5 }
/** A name on the wood, by what they have. */
const LABEL = 0.05
/** And over it, as high as it is. */
const SAID = 0.12

/** What is looked at: the table, who sits behind it, and the chairs at its sides. */
const SEEN: Box = { left: -2.1 * METRE, top: -2.45 * METRE, right: 2.1 * METRE, bottom: 1.5 * METRE }
const UP = 62

const isOut = ({ standing, by }: TaskPiece) =>
  standing === 'yours' || (by !== null && (standing === 'moving' || standing === 'waiting'))

const keyOf = (by: Hand) => (by.kind === 'sophia' ? 'sophia' : (by.id ?? `name:${by.name}`))

interface Out {
  piece: TaskPiece
  goal: string
}

/** What is out of its goal, by whose it is. */
function handsOf(all: readonly Island[]) {
  const yours: Out[] = []
  const hands = new Map<string, { by: Hand; has: Out[] }>()
  for (const island of all)
    for (const piece of island.tasks.filter(isOut)) {
      const out = { piece, goal: island.title }
      if (piece.standing === 'yours') yours.push(out)
      else if (piece.by) {
        const key = keyOf(piece.by)
        const hand = hands.get(key) ?? { by: piece.by, has: [] }
        hand.has.push(out)
        hands.set(key, hand)
      }
    }
  return { yours, hands }
}

type Seat = Pick<AtTable, 'side' | 'seat'>
const SEATS: readonly Seat[] = HANDS.flatMap((_, seat) => [
  { side: -1 as const, seat },
  { side: 1 as const, seat },
])
const same = (a: Seat, b: Seat) => a.side === b.side && a.seat === b.seat

interface Placed {
  hold: Hold
  spots: Spot[]
}

function laid(has: readonly Out[], who: Pick<Hold, 'id' | 'name' | 'seated'>, where: Point): Placed {
  const spots = pileOf(
    has.map((o) => o.piece),
    where,
    CARD,
    // Whose it is stands beside it, its light says it is under way, and its goal comes forward as it is pointed at.
    has[0]?.piece.standing === 'waiting' ? has[0].piece.state : '',
  ).map((s) => ({ ...s, away: true as const }))
  // Between them and what they have; hers is before it, for others have theirs behind it.
  const side = who.id === 'sophia' ? CARD.h / 2 + LABEL * METRE : -CARD.h / 2 - SAID * METRE
  // At the outer end of it, clear of what the one beside them has.
  const ends = where.x > 0
  const under = { x: where.x + (ends ? 1 : -1) * (CARD.w / 2 - 2), y: where.y + side, ends }
  return { hold: { ...who, ...under, keys: new Set(has.map((o) => o.piece.key)) }, spots }
}

/** Everyone who has something: at their seat, or, where they aren't here, at one that is free; none left, it stays at its goal. */
function people(hands: ReturnType<typeof handsOf>['hands'], here: readonly AtTable[]): Placed[] {
  const free = SEATS.filter((s) => !here.some((h) => same(h, s)))
  return [...hands].flatMap(([key, { by, has }]): Placed[] => {
    if (by.kind === 'sophia') return [laid(has, { id: key, name: by.name, seated: false }, HERS)]
    const one = here.find((h) => h.id === by.id)
    const seat = one ?? free.shift()
    const [x, y] = (seat && HANDS[seat.seat]) ?? []
    if (!seat || x === undefined || y === undefined) return []
    return [laid(has, { id: key, name: one?.name ?? by.name, seated: one?.figure === true }, at(x * seat.side, y))]
  })
}

/** What waits on this person, beside each other before them. */
function mine(yours: readonly Out[]): Placed[] {
  if (yours.length === 0) return []
  const shown = yours.slice(0, MINE.most)
  const rest = yours.slice(MINE.most)
  const card = shown.length === MINE.most ? { ...CALL, w: THREE } : CALL
  const step = card.w + MINE.by * METRE
  const left = -((shown.length - 1) * step) / 2
  const y = at(0, MINE.y).y
  const spots = shown.flatMap((out, i) => {
    const last = i === shown.length - 1
    const pieces = [out.piece, ...(last ? rest.map((r) => r.piece) : [])]
    return pileOf(pieces, { x: left + i * step, y }, card)
  })
  const hold: Hold = {
    id: 'you',
    name: 'For you',
    seated: false,
    x: left - card.w / 2,
    y: y + CALL.h / 2 + LABEL * METRE,
    keys: new Set(yours.map((o) => o.piece.key)),
  }
  return [{ hold, spots: spots.map((s) => ({ ...s, away: true as const })) }]
}

const BUILT: readonly TaskPiece['standing'][] = ['done', 'stopped', 'waiting', 'moving', 'yours', 'planned']

/** What stays at a goal, one over another: what is done is what it is built of. */
function stack(tasks: readonly TaskPiece[], where: Point): Spot[] {
  const squeeze = Math.min(1, BLOCK.high / Math.max(1, tasks.length * (BLOCK.tall + 1)))
  let foot = 0
  return tasks
    .toSorted((a, b) => BUILT.indexOf(a.standing) - BUILT.indexOf(b.standing))
    .map((piece): Spot => {
      const tall = (piece.standing === 'planned' ? 2.5 : BLOCK.tall) * squeeze
      const spot: Spot = { piece, ...where, w: BLOCK.w * METRE, h: BLOCK.h * METRE, foot, tall, piled: true }
      foot += tall + squeeze
      return spot
    })
}

/** A goal in the row: its work and what came of it side by side, and its name before both. */
function goalAt(island: Island, middle: number, wide: number, out: ReadonlyMap<string, Spot>): Land {
  const here = island.tasks.filter((t) => !out.has(t.key))
  const both = BLOCK.w + 0.03 + PAGE.w
  const left = middle - both / 2
  const line = ROW.y
  const work = island.goal ? stack(here, at(left + BLOCK.w / 2, line)) : []
  const sheets: readonly Piece[] = island.results
  const made = pileOf(sheets, at(island.goal ? left + both - PAGE.w / 2 : middle, line), {
    w: PAGE.w * METRE,
    h: PAGE.h * METRE,
    tall: PAGE.tall,
  }).map((s): Spot => ({ ...s, piled: true }))
  const corner = at(middle - wide / 2, line + BLOCK.h / 2)
  const front = at(0, line - BLOCK.h / 2 - NAMED.under).y
  const box = {
    left: corner.x,
    top: corner.y,
    right: corner.x + wide * METRE,
    bottom: front + NAMED.deep * METRE,
  }
  return {
    island,
    form: 'tower',
    enters: true,
    ...at(middle, line),
    name: { x: at(left, 0).x, y: front, w: (wide - 0.03) * METRE },
    aim: { x: box.left, y: box.top, w: wide * METRE },
    spots: [...work, ...made, ...island.tasks.flatMap((t) => out.get(t.key) ?? [])],
    beyond: 0,
    box,
  }
}

export function roundOf(all: readonly Island[], { open, seats = [] }: Asked): Chart {
  const look = { pose: from(0, UP), most: 2, least: 0.4 }
  const is = all.find((i) => i.id === open)
  const lie = { on: 'table' as const, lie: onTable({ metre: METRE, x: 0, y: 0 }) }
  if (is) return tabled({ lands: alone(is), box: alone(is)[0]?.box ?? SEEN, look, inside: from(0, 58), lies: lie })
  const { yours, hands } = handsOf(all)
  const placed = [...people(hands, seats), ...mine(yours)]
  const out = new Map(placed.flatMap((p) => p.spots.map((s) => [s.piece.key, s])))
  const wide = Math.max(ROW.least, Math.min(ROW.most, ROW.long / all.length))
  const lands = all.map((island, i) => goalAt(island, (i - (all.length - 1) / 2) * wide, wide, out))
  return {
    lands,
    box: { left: -TABLE.r * METRE, top: -TABLE.r * METRE, right: TABLE.r * METRE, bottom: TABLE.r * METRE },
    look: { ...look, whole: SEEN },
    lies: lie,
    holds: placed.map((p) => p.hold),
  }
}

/** Where the thread of a goal begins: what of it is on the row. */
export const rootOf = ({ x, y }: Land): Point => ({ x, y })

/** The reports outside any goal have no work to be out. */
export const hasThreads = ({ island, spots }: Land): boolean => island.id !== LOOSE && spots.some((s) => s.away)
