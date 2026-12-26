// How a line of the same person stands (docs/plans/your-figure.md): the one they are in the middle, large, and at each side who
// they would be with the next, smaller the farther. The line is moved as one, by a hand or to where it was told. Pure.

export interface Stands {
  x: number
  size: number
  there: number
}

/** The one beside the middle, and each after it: how far off, how large and how much there, all as parts of the middle one. */
const BESIDE = [
  { x: 0, size: 1, there: 1 },
  { x: 0.8, size: 0.58, there: 1 },
  { x: 1.26, size: 0.44, there: 0.86 },
  { x: 1.6, size: 0.34, there: 0.5 },
  { x: 1.84, size: 0.27, there: 0 },
] as const

/** `off`: how many places from the middle; `spread`: how far the line has come out from behind the one in the middle, 0…1. */
export function standsAt(off: number, spread = 1): Stands {
  const far = Math.min(BESIDE.length - 1, Math.abs(off))
  const [a, b] = [BESIDE[Math.floor(far)] ?? BESIDE[0], BESIDE[Math.ceil(far)] ?? BESIDE[0]]
  const by = far - Math.floor(far)
  const between = (from: number, to: number) => from + (to - from) * by
  return {
    x: Math.sign(off) * between(a.x, b.x) * spread,
    size: between(a.size, b.size),
    there: between(a.there, b.there) * (far < 0.5 ? 1 : Math.max(0, spread)),
  }
}

export interface Moving {
  at: number
  /** In places a second. */
  speed: number
}

/** A spring that goes a little past where it stops. */
const SPRING = { pulls: 210, holds: 21 }
const THERE = { at: 0.0008, speed: 0.01 }
export function sprung({ at, speed }: Moving, to: number, ms: number): Moving {
  let [is, by] = [at, speed]
  // In small steps: a frame that came late doesn't throw it.
  for (let left = Math.min(ms, 64) / 1000; left > 0; left -= 0.008) {
    const dt = Math.min(left, 0.008)
    by += (SPRING.pulls * (to - is) - SPRING.holds * by) * dt
    is += by * dt
  }
  return Math.abs(to - is) < THERE.at && Math.abs(by) < THERE.speed ? { at: to, speed: 0 } : { at: is, speed: by }
}

/** With as many as this the line goes round: past the last is the first again, and nobody is ever at an end of it. */
const ROUND = 3
export const goesRound = (many: number): boolean => many >= ROUND

const mod = (n: number, by: number) => ((n % by) + by) % by
/** Which of them is at a place of the line. */
export const oneAt = (place: number, many: number): number =>
  goesRound(many) ? mod(Math.round(place), many) : Math.min(many - 1, Math.max(0, Math.round(place)))

/** The place where one of them is, the nearest to where the line is now. */
export function placeOf(one: number, near: number, many: number): number {
  if (!goesRound(many)) return one
  const by = mod(one - near, many)
  return near + (by > many / 2 ? by - many : by)
}

/** How far one is from the middle, and how much of it is there: behind, where it goes from one end to the other, it isn't. */
export function offOf(one: number, at: number, many: number): { off: number; there: number } {
  if (!goesRound(many)) return { off: one - at, there: 1 }
  const off = mod(one - at + many / 2, many) - many / 2
  return { off, there: Math.min(1, (many / 2 - Math.abs(off)) * 2) }
}

const give = (over: number) => 0.45 * (1 - Math.exp(-over / 0.9))
/** Past either end of one that doesn't go round it gives, but less and less. */
export function heldAt(at: number, many: number): number {
  if (goesRound(many)) return at
  if (at < 0) return -give(-at)
  return at > many - 1 ? many - 1 + give(at - many + 1) : at
}

/** Let go with some speed, it goes on to the one it was going to. */
export function letGo({ at, speed }: Moving, many: number): number {
  const to = Math.round(at + speed * 0.12)
  return goesRound(many) ? to : Math.min(many - 1, Math.max(0, to))
}
