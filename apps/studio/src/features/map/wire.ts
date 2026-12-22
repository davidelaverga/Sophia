// The way a thread takes from a card on Home to its piece on the table under it: down, through the air between the other
// cards and never behind one, so both its ends and all of its way are seen. Pure.
import type { Box, Point } from './map-layout.ts'

export interface Wire {
  /** The ring it leaves the card by, against its edge. */
  from: Point
  d: string
  /** Where it passes at this height. */
  xAt: (y: number) => number
}

/** What else stands in the air: where the other cards rest, and how wide the air is. */
export interface Air {
  others: readonly Box[]
  wide: number
}
const NOTHING: Air = { others: [], wide: 0 }

/** How far from a card's corner a thread may leave it, and how far off its edge the ring it leaves by stands. */
const EDGE = 34
const RING = 4
/** The air it keeps from another card: enough for the little that one moves under the pointer. */
const AIR = 10
/** How far up its side a thread leaves a card, clear of the round of its corner, where the way down is beside it. */
const UP = 46
/** What stands over a card's upper edge: the face of who wrote it. */
const FACE = 22
/** As far as it goes into a wide space between two cards. */
const INTO = 26

const at = (n: number) => String(Math.round(n * 10) / 10)
const p = (x: number, y: number) => `${at(x)} ${at(y)}`
const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))

/** A stretch of the way: from one place to a lower one, by where it heads first and where it comes from last. */
interface Bend {
  from: Point
  out: Point
  into: Point
  to: Point
}
/** Straight down out of one, and straight down into the other. */
function bend(from: Point, to: Point): Bend {
  const by = Math.max(12, (to.y - from.y) * 0.52)
  return { from, out: { x: from.x, y: from.y + by }, into: { x: to.x, y: to.y - by }, to }
}
/** Out of a card's side, and round into the way down at `x`. */
function round(from: Point, x: number): Bend {
  const h = Math.max(20, Math.abs(x - from.x))
  return {
    from,
    out: { x: from.x + (x - from.x) * 0.6, y: from.y },
    into: { x, y: from.y + h * 0.4 },
    to: { x, y: from.y + h },
  }
}

const bent = (t: number, a: number, b: number, c: number, d: number) =>
  (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d

/** Where a bend passes at height `y`: it only ever goes down, so half and half again finds it. */
function passes({ from, out, into, to }: Bend, y: number): number {
  let [low, high] = [0, 1]
  for (let i = 0; i < 20; i += 1) {
    const t = (low + high) / 2
    if (bent(t, from.y, out.y, into.y, to.y) < y) low = t
    else high = t
  }
  return bent(low, from.x, out.x, into.x, to.x)
}

/** The bends one after another, straight down between them; `edge` is where on the card its ring stands. */
function joined(edge: Point, bends: readonly [Bend, ...Bend[]]): Wire {
  const { from } = bends[0]
  const drawn = bends.map(
    ({ from: a, out, into, to: b }) => `V${at(a.y)}C${p(out.x, out.y)} ${p(into.x, into.y)} ${p(b.x, b.y)}`,
  )
  return {
    from,
    d: `M${p(edge.x, edge.y)}L${p(from.x, from.y)}${drawn.join('')}`,
    xAt: (y) => {
      const on = bends.find((b) => y <= b.to.y) ?? bends.at(-1)
      return on ? passes(on, y) : from.x
    },
  }
}

/** Whether it goes behind this card on its way down. */
function behind({ from, xAt }: Wire, to: Point, { left, top, right, bottom }: Box): boolean {
  const end = Math.min(bottom, to.y)
  for (let y = Math.max(from.y, top - FACE); y < end; y += 6) {
    const x = xAt(y)
    if (x > left - AIR / 2 && x < right + AIR / 2) return true
  }
  return false
}

/** The spaces from top to bottom that none of these stands in. */
function spaces(boxes: readonly Box[], wide: number): { low: number; high: number }[] {
  const found: { low: number; high: number }[] = []
  let low = AIR
  for (const b of boxes.toSorted((m, n) => m.left - n.left)) {
    if (b.left - AIR > low) found.push({ low, high: b.left - AIR })
    low = Math.max(low, b.right + AIR)
  }
  if (wide - AIR > low) found.push({ low, high: wide - AIR })
  return found
}

const between = (box: Box, a: number, b: number) => box.left < Math.max(a, b) && box.right > Math.min(a, b)

/** From the card into the way down at `x`: by its side where that is beside it, by its lower edge where it is not. */
function first(card: Box, x: number, lower: readonly Box[]): { edge: Point; bend: Bend } {
  const side = x < card.left ? card.left : card.right
  if (Math.abs(x - side) > RING * 2 && (x < card.left || x > card.right)) {
    const y = card.bottom - UP
    return { edge: { x: side, y }, bend: round({ x: side + Math.sign(x - side) * RING, y }, x) }
  }
  const from = { x: clamp(x, card.left + EDGE, card.right - EDGE), y: card.bottom + RING }
  const roof = lower.filter((b) => b.top > from.y && between(b, from.x, x)).map((b) => b.top - RING)
  const y = Math.min(from.y + Math.max(24, Math.abs(x - from.x) * 0.9), ...roof)
  return { edge: { x: from.x, y: card.bottom }, bend: bend(from, { x, y }) }
}

/** Down the space at `x`, and from under the lowest card in between over to the piece. */
function through(card: Box, x: number, to: Point, lower: readonly Box[]): Wire | null {
  const { edge, bend: out } = first(card, x, lower)
  const under = lower.filter((b) => between(b, x, to.x)).map((b) => b.bottom + RING * 2)
  const floor = Math.max(out.to.y, ...under)
  return to.y - floor < 24 ? null : joined(edge, [out, bend({ x, y: floor }, to)])
}

/**
 * The way from a card to its piece: from its lower edge, from as near over the piece as the card goes, leaving straight
 * and arriving straight; where another card stands in between, by the nearest space beside it. Only where there is no
 * such space does it hang behind one.
 */
export function wireOf(card: Box, to: Point, { others, wide }: Air = NOTHING): Wire {
  const near = clamp(to.x, card.left + EDGE, card.right - EDGE)
  const from = { x: near, y: card.bottom + RING }
  const straight = joined({ x: near, y: card.bottom }, [bend(from, to)])
  const lower = others.filter((b) => b.bottom > card.bottom - UP && b.top < to.y)
  const free = (wire: Wire) => !lower.some((b) => behind(wire, to, b))
  if (free(straight)) return straight
  const far = (x: number) => 2 * Math.abs(x - clamp(x, card.left + EDGE, card.right - EDGE)) + Math.abs(x - to.x)
  const ways = spaces(lower, wide)
    .map(({ low, high }) => {
      const into = Math.min(INTO, (high - low) / 2)
      return clamp(near, low + into, high - into)
    })
    .toSorted((a, b) => far(a) - far(b))
    .map((x) => through(card, x, to, lower))
  return ways.find((wire) => wire !== null && free(wire)) ?? straight
}
