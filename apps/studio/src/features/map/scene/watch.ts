// How it goes while something moves in the room (docs/plans/graphics.md): not one hitch, but how long a frame took for a good while. A card that only
// keeps up with fewer dots (sharp.ts) doesn't keep up. Pure: the time between frames is given.

/** So many frames say how it goes, and it has to be the same twice running. */
const ENOUGH = 48
const TWICE = 2
/** More than this from one frame to the next isn't smooth, and this late nothing was being drawn. */
const SLOW = 24
const LOST = 400
/** From this many steps down it is only smooth for having fewer dots. */
const STEPS = 2

export interface Watch {
  gaps: readonly number[]
  /** How it went the last time, and how many times that is by now. */
  slow: boolean | null
  times: number
}
export const WATCH: Watch = { gaps: [], slow: null, times: 0 }

/** One more frame, this long after the one before; and what is known by it, if anything is. */
export function watched(
  w: Watch,
  gap: number,
  steps: number,
): { watch: Watch; went: { slow: boolean; took: number } | null } {
  if (gap > LOST) return { watch: w, went: null }
  const gaps = [...w.gaps, gap]
  if (gaps.length < ENOUGH) return { watch: { ...w, gaps }, went: null }
  const took = gaps.toSorted((a, b) => a - b)[ENOUGH / 2] ?? 0
  const slow = took > SLOW || steps >= STEPS
  const times = slow === w.slow ? w.times + 1 : 1
  if (times < TWICE) return { watch: { gaps: [], slow, times }, went: null }
  return { watch: { gaps: [], slow: null, times: 0 }, went: { slow, took } }
}
