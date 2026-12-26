// Going from one place to the next by distance (docs/plans/project-map.md): a person who goes on coming nearer, or going
// farther, where there is no more of it crosses to what is there. Nobody crosses by chance: the turn that reached the edge
// ends there whatever it has left, and only one that begins at the edge counts; it gives at first, and let go of too soon
// it comes back. One that crossed is spent, and never takes the next edge with it. Pure: the time is given.

export interface Pull {
  /** How much of it there is, in the wheel's own pixels; farther is over 0. */
  amount: number
  /** When it was last turned. */
  at: number
  /** The turn that is going on began at the edge. */
  armed: boolean
  /** Until then it has only just crossed. */
  spent: number
  /** What is left of a turn that crossed: it does nothing more, there or here. */
  rest: boolean
}

export const STILL: Pull = { amount: 0, at: -Infinity, armed: false, spent: -Infinity, rest: false }

/** What it takes to cross, and the most of it that one step of a wheel is. */
const NEEDS = 330
const STEP = 120
/** Without a step for so long the next is another turn; and for so long, it was let go of. */
const QUIET = 170
export const LET_GO = 520
/** How long the way across takes. */
const SPENT = 1150

export interface Turn {
  /** How much, in pixels: over 0 it goes farther. */
  by: number
  /** There is no more of it that way here, and somewhere to go. */
  edge: boolean
  now: number
}

export function turned(was: Pull, { by, edge, now }: Turn): Pull {
  const since = now - was.at
  const rest = now < was.spent || (was.rest && since <= QUIET)
  const armed = edge && !rest && (since > QUIET || was.armed)
  const same = Math.sign(by) === Math.sign(was.amount) && since < LET_GO
  const step = Math.sign(by) * Math.min(Math.abs(by), STEP)
  return { spent: was.spent, at: now, rest, armed, amount: armed ? (same ? was.amount : 0) + step : 0 }
}

/** How much of the way it is: from 1 on it crosses. */
export const partOf = ({ amount }: Pull) => Math.min(1, Math.abs(amount) / NEEDS)

export const crossed = (now: number): Pull => ({ ...STILL, at: now, spent: now + SPENT, rest: true })

/** How much of the pull is seen: soon at first, and less the more it is pulled. */
export const seenOf = (part: number) => 1 - (1 - part) ** 2

/** How far two fingers close, as a part of how far apart they began, to go all the way. */
const CLOSES = Math.log(1 / 0.58)
export const pinchOf = (from: number, now: number) =>
  Math.min(1, Math.max(0, Math.log(from / Math.max(1, now)) / CLOSES))
