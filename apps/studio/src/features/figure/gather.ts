// Where each person is in the room around Sophia's light (docs/plans/table-figures.md), once someone in it has a figure.
// They are around a table she is at the head of: on a wide stage at its two sides, who is nearer the middle farther away
// from us, so what she says and what she made stay between them; on a narrow one along its near side, under her line. Pure.

import { seatOn, type SetPlace } from '../map/set/place.ts'

export interface Room {
  width: number
  /** What is free of the stage for them, from its top: under her words where they are under her, and over the dock. */
  from: number
  to: number
}

export interface Seat {
  /** The middle of it, and where its name ends, from the stage's left and top. */
  x: number
  foot: number
  /** Across a figure. */
  size: number
  /** At the table of the Studio's set: on which seat, and how far over their foot the table's edge hides them. */
  table?: { side: -1 | 1; seat: number; hides: number }
}

/** Narrower than this and there is no side to her. */
export const WIDE = 960
/** What is hers in the middle, to each side of it; and the stage's edge. */
const HERS = 224
const EDGE = 40
/** From one to the next, at the least on a wide stage and on a phone, and at the most. A figure has air around it: it is
 * larger than its place. */
const APART = { least: 78, phone: 64, most: 150 }
const AIR = 1.55
/** As small as a figure still says who it is; what is said under it; and as much of the stage's height as it takes. */
const SMALL = 76
const NAME = 36
const TALL = 0.42
/** The one farthest away, against the nearest: how large, and how much of its size higher. */
const FAR = { size: 0.84, up: 0.2 }
/** How much of its size is someone, and not the air over their head. */
const HEAD = 0.92
const ROWS = 2

const clamp = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n))

/** As few rows as they fit in, as many in each as in the first; null when they don't. */
function rowsOf(count: number, across: number, least: number): number[] | null {
  for (let rows = 1; rows <= ROWS; rows += 1) {
    const most = Math.ceil(count / rows)
    if (most * least <= across) return Array.from({ length: rows }, (_, r) => (r < rows - 1 ? most : count - most * r))
  }
  return null
}

/** One side of her, by how far each is from the middle: the last of a row beside her, the ones before it nearer to us. */
function side(count: number, { width, from, to }: Room): (Omit<Seat, 'x'> & { out: number })[] | null {
  const across = width / 2 - HERS - EDGE
  const rows = rowsOf(count, across, APART.least)
  if (!rows) return null
  // Nobody at this side yet: none of it to share.
  const apart = clamp(across / (rows[0] || 1), APART.least, APART.most)
  // A second row is behind the first, and over it: nobody's name is behind someone's head.
  const row = (to - from) / rows.length
  const size = Math.min(apart * AIR, (to - from - NAME) * TALL, (row - NAME) / (HEAD + FAR.up * 0.6))
  return rows.flatMap((n, behind) =>
    Array.from({ length: n }, (_, i) => {
      const step = (n > 1 ? i / (n - 1) : 0) * 0.6
      const far = step + behind * 0.4
      return {
        out: HERS + apart * (n - i - 0.5),
        foot: to - size * FAR.up * step - behind * (size * HEAD + NAME),
        size: size * (1 - (1 - FAR.size) * far),
      }
    }),
  )
}

/** Who is at each side of her, from the nearest to us to the one beside her. */
export interface Sides {
  left: readonly string[]
  right: readonly string[]
}

/**
 * Who is at each side now, of those in the room (`ids`, as they came): everyone stays at the side they were at, someone new
 * goes to the one with fewer, and only when one has two more than the other does the one beside her go across.
 */
export function sided(was: Sides, ids: readonly string[]): Sides {
  const left = was.left.filter((id) => ids.includes(id))
  const right = was.right.filter((id) => ids.includes(id))
  for (const id of ids)
    if (!left.includes(id) && !right.includes(id)) (left.length <= right.length ? left : right).push(id)
  while (Math.abs(left.length - right.length) > 1) {
    const [more, fewer] = left.length > right.length ? [left, right] : [right, left]
    fewer.push(...more.splice(-1))
  }
  return { left, right }
}

/** Both as close to her as the other. */
function around({ left, right }: Sides, room: Room): Seat[] | null {
  const seats = [side(left.length, room), side(right.length, room)] as const
  if (!seats[0] || !seats[1]) return null
  const at = (way: number) => (s: { out: number; foot: number; size: number }) => ({
    x: room.width / 2 + way * s.out,
    foot: s.foot,
    size: s.size,
  })
  return [...seats[0].map(at(-1)), ...seats[1].map(at(1)).toReversed()]
}

/** Along the near side: who is in the middle is nearest. */
function before(count: number, { width, from, to }: Room): Seat[] | null {
  const across = width - EDGE / 2
  const rows = rowsOf(count, across, APART.phone)
  if (!rows) return null
  const tall = (to - from) / rows.length - NAME
  return rows.flatMap((n, r) => {
    const apart = clamp(across / n, APART.phone, APART.most)
    const size = Math.min(apart * AIR, tall)
    return Array.from({ length: n }, (_, i) => {
      const off = i - (n - 1) / 2
      const far = n < 3 ? 0 : Math.abs(off) / ((n - 1) / 2)
      return { x: width / 2 + off * apart, foot: to - r * (size + NAME) - far * size * 0.1, size }
    })
  })
}

/** Everyone's place; null where they don't fit as figures, and the room has them as it always did. */
export function gather(who: Sides, room: Room): ReadonlyMap<string, Seat> | null {
  const ids = [...who.left, ...who.right.toReversed()]
  if (ids.length === 0) return null
  const seats = room.width >= WIDE ? around(who, room) : before(ids.length, room)
  if (!seats?.every((s) => s.size >= SMALL * FAR.size)) return null
  return new Map(ids.flatMap((id, i) => (seats[i] ? [[id, seats[i]] as const] : [])))
}

/** Which seat each at one side takes, by who came first: beside nobody first, and nobody moves for who comes after. */
const TAKEN = { wide: [1, 2, 0, 3], tall: [1, 3, 0, 2] }
/** How much of a figure's box is under what they sit on. */
const UNDER = 0.05

/** At the table, on which side of her and how many from her each is, of those who came in this order. */
export function takenBy(ids: readonly string[]): ReadonlyMap<string, { side: -1 | 1; seat: number }> {
  const { left, right } = sided({ left: [], right: [] }, ids)
  const at = (way: -1 | 1) => (id: string, i: number) => {
    const seat = TAKEN.wide[i]
    return seat === undefined ? [] : [[id, { side: way, seat }] as const]
  }
  return new Map([...left.flatMap(at(-1)), ...right.flatMap(at(1))])
}

function seatedAt(place: SetPlace, way: -1 | 1, i: number): Seat | null {
  const seat = TAKEN[place.which][i]
  const at = seat === undefined ? null : seatOn(place, way, seat)
  if (!at || seat === undefined) return null
  const { x, size, ends } = at
  const foot = at.foot + size * UNDER
  return { x, size, foot: foot + NAME, table: { side: way, seat, hides: foot - ends } }
}

/** Everyone on a seat of the table in the Studio's set; null where one of them would be out of the stage. */
export function seated({ left, right }: Sides, place: SetPlace, { width, to }: Room): ReadonlyMap<string, Seat> | null {
  const at = (way: -1 | 1) => (id: string, i: number) => [id, seatedAt(place, way, i)] as const
  const all = left.map(at(-1)).concat(right.map(at(1)))
  const fits = (s: Seat) => Math.abs(s.x - width / 2) + s.size * 0.3 <= width / 2 && s.foot - NAME <= to + s.size * 0.2
  const seats = all.flatMap(([id, seat]) => (seat && fits(seat) ? [[id, seat] as const] : []))
  return seats.length === all.length && all.length > 0 ? new Map(seats) : null
}
