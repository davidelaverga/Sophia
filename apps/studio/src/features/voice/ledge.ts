// The one surface at the foot of the room (docs/plans/one-place-two-ways.md): what is pressed there is on it, and what is said or
// asked comes out of it and goes back in. Here, where each part of it goes: a part is on a spring, so it is never seen to
// jump, and sent elsewhere on its way it turns with the speed it has. Pure; Ledge.tsx has it on the page.

export interface Part {
  x: number
  y: number
  w: number
  h: number
  r: number
}
const KEYS = ['x', 'y', 'w', 'h', 'r'] as const

export interface Sprung {
  at: Part
  speed: Part
  to: Part
}
const NONE: Part = { x: 0, y: 0, w: 0, h: 0, r: 0 }
export const resting = (at: Part): Sprung => ({ at, speed: NONE, to: at })

/** How stiff the spring is and how soon it settles: it goes past its place a little, once. */
const STIFF = 230
const DAMPS = 23
/** Longer than this between two drawings is taken in more steps than one: a spring let go for long flies off. */
const STEP = 1 / 120

export function sprung({ at, speed, to }: Sprung, seconds: number): Sprung {
  const [now, goes] = [{ ...at }, { ...speed }]
  for (let left = Math.min(seconds, 0.064); left > 0; left -= STEP) {
    const dt = Math.min(left, STEP)
    for (const k of KEYS) {
      goes[k] += ((to[k] - now[k]) * STIFF - goes[k] * DAMPS) * dt
      now[k] += goes[k] * dt
    }
  }
  return { at: { ...now, w: Math.max(0, now.w), h: Math.max(0, now.h), r: Math.max(0, now.r) }, speed: goes, to }
}

export const rests = ({ at, speed, to }: Sprung): boolean =>
  KEYS.every((k) => Math.abs(to[k] - at[k]) < 0.15 && Math.abs(speed[k]) < 2)

/** All of these together, and so much round them. */
export function round(all: readonly Part[], by: number, r: number): Part | null {
  if (all.length === 0) return null
  const [left, top] = [Math.min(...all.map((p) => p.x)), Math.min(...all.map((p) => p.y))]
  const [right, foot] = [Math.max(...all.map((p) => p.x + p.w)), Math.max(...all.map((p) => p.y + p.h))]
  return { x: left - by, y: top - by, w: right - left + 2 * by, h: foot - top + 2 * by, r }
}

/** What is on the ledge itself: all that is in one row with the dock, or on a phone what is just over it too. What is elsewhere
 * is a part of its own. */
const OVER = 96
export function rowOf(dock: Part, others: readonly Part[], phone: boolean): { on: Part[]; off: Part[] } {
  const middle = dock.y + dock.h / 2
  const inRow = (p: Part) => (phone ? p.y + p.h > dock.y - OVER : p.y < middle && p.y + p.h > middle)
  return { on: [dock, ...others.filter(inRow)], off: others.filter((p) => !inRow(p)) }
}

/** Where a part comes out of the ledge and goes back into it: as wide as it is there, and no higher than its edge. */
export const inLedge = (part: Part, ledge: Part): Part => {
  const w = Math.min(part.w * 0.6, ledge.w)
  const x = Math.min(ledge.x + ledge.w - w, Math.max(ledge.x, part.x + part.w / 2 - w / 2))
  return { x, y: ledge.y + ledge.h * 0.25, w, h: ledge.h * 0.5, r: ledge.h * 0.25 }
}

/** What comes out of it is still part of it: it goes down to the ledge, wherever that is near. */
export const rooted = (part: Part, ledge: Part): Part => {
  const gap = ledge.y - (part.y + part.h)
  return gap >= 0 && gap < 40 ? { ...part, h: part.h + gap + ledge.h / 2 } : part
}
