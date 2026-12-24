// How her light goes about on the way in (docs/plans/one-moment.md): springs that carry their speed, so wherever she is told to
// go next she turns there from where she is. A little past where she stops, and back. Pure.

export interface Moving {
  at: number
  /** A second. */
  speed: number
}
export interface Pull {
  pulls: number
  holds: number
}
export const PULLS = {
  /** From one place to another. */
  goes: { pulls: 118, holds: 15.5 },
  /** Her size, and what she answers with. */
  size: { pulls: 190, holds: 15 },
} satisfies Record<string, Pull>

const STEP = 0.006
/** A frame that came late doesn't throw her. */
const MOST = 0.05

export function sprung({ at, speed }: Moving, to: number, dt: number, { pulls, holds }: Pull): Moving {
  let [is, by] = [at, speed]
  for (let left = Math.min(dt, MOST); left > 0; left -= STEP) {
    const t = Math.min(left, STEP)
    by += (pulls * (to - is) - holds * by) * t
    is += by * t
  }
  return { at: is, speed: by }
}

const THERE = { at: 0.15, speed: 3 }
export const isThere = ({ at, speed }: Moving, to: number): boolean =>
  Math.abs(to - at) < THERE.at && Math.abs(speed) < THERE.speed

/** What she answers with, as a push: the letter written, what was wrong, what went well, what she brought. */
export type Says = 'key' | 'no' | 'yes' | 'gives'
export const PUSH: Readonly<Record<Says, { x: number; y: number; size: number }>> = {
  key: { x: 14, y: 0, size: 46 },
  no: { x: 620, y: 0, size: -60 },
  yes: { x: 0, y: -640, size: 260 },
  gives: { x: 0, y: 0, size: 150 },
}
