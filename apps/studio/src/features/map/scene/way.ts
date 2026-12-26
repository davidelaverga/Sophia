// The way Sophia's light takes over the page (docs/plans/project-map.md): it goes from one place to the next in a curve that
// passes over no word, the straightest there is, and is smaller half way than where it stops. Pure; in the window's pixels.

export interface Px {
  x: number
  y: number
}

/** Something written, or a control: what she doesn't pass over. */
export interface Words {
  left: number
  top: number
  right: number
  bottom: number
}

export interface Way {
  from: Px
  to: Px
  /** How far its middle is from the straight line; and, where it goes round one word by one side and the next by the
      other, how far each half is besides. */
  bow: Px
  sway: Px
  /** How much smaller she is half way. */
  less: number
}

/** How round the ways are that are tried, as a part of how far it is: the straightest first, each to either side. */
const either = (sizes: readonly number[]) => [0, ...sizes.flatMap((n) => [n, -n])]
const BENDS = either([0.1, 0.2, 0.3, 0.42, 0.56, 0.7, 0.84, 1.1, 1.5])
  .flatMap((bow) => either([0.1, 0.2, 0.3]).map((sway) => ({ bow, sway })))
  .toSorted((a, b) => Math.abs(a.bow) + Math.abs(a.sway) * 1.5 - (Math.abs(b.bow) + Math.abs(b.sway) * 1.5))
/** On how many places of it each is looked at; what is this near its ends is where she stands, and not on the way. */
const STEPS = 48
/** The air she keeps from a word, and how much smaller she is half way; where she doesn't fit so, she goes as a spark. */
const FITS = [
  { air: 5, less: 0.4 },
  { air: 3, less: 0.72 },
  { air: 0, less: 1 },
]

/** 0 at both ends, 1 half way. */
const hump = (t: number) => 4 * t * (1 - t)
const wave = (t: number) => Math.sin(2 * Math.PI * t)

/** How far from the straight line a way is at this part of it. */
const offAt = ({ bow, sway }: Way, t: number): Px => ({
  x: bow.x * hump(t) + sway.x * wave(t),
  y: bow.y * hump(t) + sway.y * wave(t),
})

const pointOf = (way: Way, t: number): Px => {
  const { from, to } = way
  const off = offAt(way, t)
  return { x: from.x + (to.x - from.x) * t + off.x, y: from.y + (to.y - from.y) * t + off.y }
}

/** How large she is on the way, as a part of how large she is where she stops: the smaller she goes, the sooner she is it. */
export const sizeAt = (t: number, less: number) => 1 - less * hump(t) ** (1 - 0.8 * less)

/** On how many places of a way she is over a word, or off the page. */
export function crossed(way: Way, r: number, words: readonly Words[], page: Words, air = 0): number {
  return Array.from({ length: STEPS - 1 }, (_, i) => (i + 1) / STEPS).filter((t) => {
    const { x, y } = pointOf(way, t)
    const wide = r * sizeAt(t, way.less) + air
    const off = x < page.left + wide || x > page.right - wide || y < page.top + wide || y > page.bottom - wide
    return off || words.some((w) => x + wide > w.left && x - wide < w.right && y + wide > w.top && y - wide < w.bottom)
  }).length
}

/** The straightest way over the fewest words; what she stands on or leaves from is no obstacle to getting there. */
export function wayFrom(from: Px, to: Px, r: number, words: readonly Words[], page: Words): Way {
  const [dx, dy] = [to.x - from.x, to.y - from.y]
  const beside = (part: number): Px => ({ x: -dy * part, y: dx * part })
  let best: Way = { from, to, bow: beside(0), sway: beside(0), less: 0 }
  let least = Number.POSITIVE_INFINITY
  for (const { air, less } of FITS)
    for (const { bow, sway } of BENDS) {
      const way = { from, to, bow: beside(bow), sway: beside(sway), less }
      const over = crossed(way, r, words, page, air)
      if (over < least) [best, least] = [way, over]
      if (over === 0) return best
    }
  return best
}

/** How far from the straight line she is when she would be at `at` on it, and how much of the way that is. */
export function bentAt(way: Way, at: Px): Px & { size: number } {
  const { from, to } = way
  const far = Math.hypot(to.x - from.x, to.y - from.y)
  const gone = far < 1 ? 1 : Math.hypot(at.x - from.x, at.y - from.y) / far
  const t = Math.max(0, Math.min(1, gone))
  return { ...offAt(way, t), size: sizeAt(t, way.less) }
}
