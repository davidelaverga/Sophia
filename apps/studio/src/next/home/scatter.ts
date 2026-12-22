// Where the things on Home stand on a desk (design 02 section 1.4: arranged by someone, not laid out by a grid). Each has
// its own size, and heads for its own part of the air: the first large on one side, the others around it. None covers
// another. Where it can, one meets the edge of a neighbour, so the whole reads as placed and not as fallen. A thing a
// person carried stands where they left it, and the others make room. One that already stands stays where it is as long
// as there is room for all, so nothing moves away from the eye for another's sake. Pure: sizes in, places out.

export interface Sized {
  readonly id: string
  readonly w: number
  readonly h: number
  /** Where a person left it: its middle, as a part of the air each way. */
  readonly at?: Spot | undefined
  /** Where it stands already. */
  readonly was?: Box | undefined
}

export interface Spot {
  readonly x: number
  readonly y: number
}

export interface Box {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** The least air between two things. */
export const GAP = 22
/** Between one place that is tried and the next. */
const GRID = 8
/** What a place that meets no neighbour's edge costs, in pixels of distance. */
const LOOSE = 26
/** What closer together has to spare, in height, to be worth its look; and what it is worth that nothing moves. */
const SPARES = 60
const STAYS = 90
/** How much the air grows when something finds no place in it. */
const GROWS = 24

/** The middle each heads for, by how many there are: the first leads. */
const HEADS: Readonly<Record<number, readonly Spot[]>> = {
  1: [{ x: 0.5, y: 0.5 }],
  2: [
    { x: 0.32, y: 0.56 },
    { x: 0.76, y: 0.42 },
  ],
  3: [
    { x: 0.26, y: 0.6 },
    { x: 0.62, y: 0.3 },
    { x: 0.88, y: 0.62 },
  ],
  4: [
    { x: 0.24, y: 0.62 },
    { x: 0.58, y: 0.24 },
    { x: 0.9, y: 0.34 },
    { x: 0.64, y: 0.82 },
  ],
}
const MANY: readonly Spot[] = [
  { x: 0.22, y: 0.64 },
  { x: 0.58, y: 0.2 },
  { x: 0.9, y: 0.28 },
  { x: 0.56, y: 0.82 },
  { x: 0.88, y: 0.86 },
]

/** Against the sides, where the loose way takes more air than there is. */
const PACKED: readonly Spot[] = [
  { x: 0, y: 1 },
  { x: 0.5, y: 0 },
  { x: 1, y: 0 },
  { x: 0.5, y: 1 },
  { x: 1, y: 1 },
]

const beyond = (n: number): Spot => ({ x: 0.2 + ((n * 0.29) % 0.7), y: 0.5 + ((n * 0.37) % 0.5) })
const LOOSELY = (n: number, count: number): Spot => (HEADS[count] ?? MANY)[n] ?? beyond(n)
const PACKED_IN = (n: number): Spot => PACKED[n] ?? beyond(n)

const between = (n: number, low: number, high: number) => Math.max(low, Math.min(Math.max(low, high), n))

const boxAt = ({ w, h }: Sized, left: number, top: number): Box => ({ left, top, right: left + w, bottom: top + h })

const clear = (box: Box, taken: readonly Box[]) =>
  taken.every(
    (t) =>
      box.left >= t.right + GAP || box.right + GAP <= t.left || box.top >= t.bottom + GAP || box.bottom + GAP <= t.top,
  )

const meets = (a: Box, taken: readonly Box[]) =>
  taken.some(
    (t) =>
      a.top === t.top || a.bottom === t.bottom || a.left === t.left || a.right === t.right || a.top === t.bottom + GAP,
  )

/** Every place worth trying along one way: the grid's, and those where an edge would meet a neighbour's. */
function along(size: number, room: number, edges: readonly (readonly [number, number])[]): number[] {
  const most = Math.max(0, Math.round(room - size))
  const grid = Array.from({ length: Math.floor(most / GRID) + 1 }, (_, i) => i * GRID)
  const met = edges.flatMap(([a, b]) => [a, b - size, b + GAP, a - GAP - size]).filter((n) => n >= 0 && n <= most)
  return [...new Set([...grid, most, ...met])]
}

/** The free place nearest to where it heads; null when there is none, or when the air is lower than it is. */
function nearest(it: Sized, to: Spot, taken: readonly Box[], air: { w: number; h: number }): Box | null {
  if (it.h > air.h) return null
  const [cx, cy] = [
    between(to.x * air.w, it.w / 2, air.w - it.w / 2),
    between(to.y * air.h, it.h / 2, air.h - it.h / 2),
  ]
  const lefts = along(
    it.w,
    air.w,
    taken.map((t) => [t.left, t.right] as const),
  )
  const tops = along(
    it.h,
    air.h,
    taken.map((t) => [t.top, t.bottom] as const),
  )
  let best: { box: Box; far: number } | null = null
  for (const left of lefts) {
    for (const top of tops) {
      const box = boxAt(it, left, top)
      const far = Math.hypot(left + it.w / 2 - cx, top + it.h / 2 - cy) + (meets(box, taken) ? 0 : LOOSE)
      if ((best === null || far < best.far) && clear(box, taken)) best = { box, far }
    }
  }
  return best?.box ?? null
}

/** Where a carried thing stands: under the hand, never out of the air. */
const carried = (it: Sized, at: Spot, air: { w: number; h: number }): Box =>
  boxAt(
    it,
    Math.round(between(at.x * air.w - it.w / 2, 0, air.w - it.w)),
    Math.round(between(at.y * air.h - it.h / 2, 0, air.h - it.h)),
  )

interface Headed {
  it: Sized
  to: Spot
}

interface Around {
  air: { w: number; h: number }
  fixed: readonly Box[]
  /** The one in the person's hand. */
  inHand: Sized | undefined
}

const within = (box: Box, { w, h }: { w: number; h: number }) => box.right <= w && box.bottom <= h

/** The place that is its own: under the hand, where it stands already, or where it was left. */
function ownOf(it: Sized, { air, inHand }: Around): Box | null {
  const box = it.was && it !== inHand ? boxAt(it, it.was.left, it.was.top) : null
  if (box && within(box, air)) return box
  return it.at ? carried(it, it.at, air) : null
}

/** Each in turn, around those before it; it stops at the first that finds no place. */
function placed(headed: readonly Headed[], around: Around) {
  const { air, fixed, inHand } = around
  const places = new Map<string, Box>()
  const taken = [...fixed]
  for (const { it, to } of headed) {
    const own = ownOf(it, around)
    const stays = own !== null && (it === inHand || clear(own, taken))
    const box = stays ? own : nearest(it, to, taken, air)
    if (!box) break
    places.set(it.id, box)
    taken.push(box)
  }
  return places
}

export interface Scattered {
  readonly places: ReadonlyMap<string, Box>
  /** How tall the air had to be. */
  readonly h: number
}

type Heads = (n: number, count: number) => Spot

/** All of them, each heading for its own part, in air that grows downwards until they fit. */
function settled(first: readonly Sized[], things: readonly Sized[], around: Around, heads: Heads): Scattered {
  const order = new Map(things.map((t, i) => [t.id, i]))
  const headed = first.map((it) => ({ it, to: it.at ?? heads(order.get(it.id) ?? 0, things.length) }))
  const { air } = around
  const most = things.reduce((sum, t) => sum + t.h + GAP, air.h)
  for (let h = air.h; ; h += GROWS) {
    const places = placed(headed, { ...around, air: { w: air.w, h } })
    if (places.size === things.length || h > most) return { places, h }
  }
}

const isIn = (inHand: Sized | undefined) => (t: Sized) => Number(t === inHand)

/** Placed afresh: loosely, or closer together where that spares a good deal of height. */
function afresh(first: readonly Sized[], things: readonly Sized[], around: Around): Scattered {
  const loose = settled(first, things, around, LOOSELY)
  if (loose.h === around.air.h) return loose
  const packed = settled(first, things, around, PACKED_IN)
  return packed.h + SPARES < loose.h ? packed : loose
}

/**
 * Places `things`, in their order, in air of `w` by `h`, around what already stands in it (`fixed`). `held` is the one
 * in the person's hand: it is placed first, where the hand has it. The air grows downwards when they don't fit. Those
 * that stand already stay, and the rest finds room around them, unless that takes far more height than starting over; in
 * an arrangement of the person's own they always do.
 */
export function scatter(
  things: readonly Sized[],
  air: { w: number; h: number },
  fixed: readonly Box[] = [],
  held: string | null = null,
): Scattered {
  const bare = things.map(({ was: _, ...t }): Sized => t)
  const inOrder = (all: readonly Sized[]) => {
    const inHand = all.find((t) => t.id === held && t.at)
    const own = isIn(inHand)
    const first = all.toSorted(
      (a, b) => own(b) - own(a) || Number(!!b.at) - Number(!!a.at) || Number(!!b.was) - Number(!!a.was),
    )
    return { first, inHand }
  }
  const start = inOrder(bare)
  const again = afresh(start.first, bare, { air, fixed, inHand: start.inHand })
  if (!things.some((t) => t.was)) return again
  const { first, inHand } = inOrder(things)
  const h = Math.max(air.h, ...things.map((t) => t.was?.bottom ?? 0))
  const stays = settled(first, things, { air: { w: air.w, h }, fixed, inHand }, LOOSELY)
  const theirs = held === null && things.some((t) => t.at)
  return theirs || stays.h <= again.h + STAYS ? stays : again
}
