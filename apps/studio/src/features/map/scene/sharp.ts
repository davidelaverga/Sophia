// How finely the room is drawn while it moves (docs/plans/project-map.md). A card that can't keep up is given fewer dots to
// draw until it does, and all of them again as soon as nothing moves, so the move is smooth and what is looked at is sharp.
// Where fewer dots don't make it quicker they aren't what is slow, and it goes back. Pure: the time between frames is given.

/** A part of the screen's own dots, from all of them. */
export const LEVELS = [1, 0.8, 0.64, 0.5] as const
/** Slower than this from one frame to the next isn't smooth; and one this late wasn't drawing. */
const SLOW = 23
const LOST = 140
/** How many frames say how it goes, and how many of them are slow where it is the card and not one hitch. */
const ENOUGH = 9
const MOST = 6
/** How much quicker one step has to make it, to have been of use. */
const HELPS = 0.9

export interface Sharp {
  level: number
  /** The frames counted since the last step, how many were slow, and what they took. */
  frames: number
  slow: number
  took: number
  /** How long a frame took before the last step down; null before there was one. */
  before: number | null
  /** Fewer dots were tried and changed nothing. */
  settled: boolean
}

export const SHARP: Sharp = { level: 0, frames: 0, slow: 0, took: 0, before: null, settled: false }

/** One more frame of a move, this long after the one before. */
export function paced(s: Sharp, gap: number): Sharp {
  if (s.settled || gap > LOST) return s
  const [frames, slow, took] = [s.frames + 1, s.slow + (gap > SLOW ? 1 : 0), s.took + gap]
  if (frames < ENOUGH) return { ...s, frames, slow, took }
  const each = took / frames
  const fresh = { ...s, frames: 0, slow: 0, took: 0 }
  if (s.before !== null && each > s.before * HELPS) return { ...fresh, level: s.level - 1, before: null, settled: true }
  if (slow < MOST || s.level === LEVELS.length - 1) return { ...fresh, before: null }
  return { ...fresh, level: s.level + 1, before: each }
}

export const partOf = ({ level }: Sharp): number => LEVELS[level] ?? 1
