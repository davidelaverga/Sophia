// What someone's own figure attends to on their Home (docs/plans/figure-at-home.md). It is them, and not Sophia: she feels, and it looks and does. It
// looks at whatever happens on the page, and what it does with its body is only for what its person just did: it never has a mood of its own, nor one
// that somebody guessed. It is seen by nobody else. This page's only, outside React.
import type { Gesture } from './gestures.ts'

export interface Spot {
  x: number
  y: number
}
/** Something on the page, wherever it is by then; or a place that is told. */
export type Where = HTMLElement | (() => Spot | null)

/** A talk aloud: how loud whoever speaks is, whether it is Sophia, and where she is. */
export interface Aloud {
  loud: () => number
  hers: () => boolean
  at: () => Spot | null
}

interface Looked {
  at: Where
  from: number
  until: number
}

export const middleOf = (el: HTMLElement | null | undefined): Spot | null => {
  if (!el?.isConnected) return null
  const { left, top, width, height } = el.getBoundingClientRect()
  return width > 0 ? { x: left + width / 2, y: top + height / 2 } : null
}
const spotOf = (at: Where): Spot | null => (typeof at === 'function' ? at() : middleOf(at))

/** So long one thing is looked at; and how soon it is turned to, as one does. */
const LOOKS = 1700
const LATE = 90

let looked: Looked | null = null
interface Doing {
  gesture: Gesture
  since: number
}
let doing: Doing | null = null
let aloud: Aloud | null = null

/** Something happened there. */
export function looksTo(at: Where, lasts = LOOKS): void {
  const now = performance.now()
  looked = { at, from: now + LATE, until: now + LATE + lasts }
}
/** Its person did something: it is the one thing it does now. */
export function doesIt(gesture: Gesture, after = 0): void {
  doing = { gesture, since: performance.now() + after }
}
export function talksAloud(talk: Aloud | null): void {
  aloud = talk
}

/** Where it looks now, and why; null with nothing to look at but the pointer. */
export function attendsNow(now: number): { at: Spot | null; loud: number | null; hears: boolean } {
  const hers = aloud?.hers() ?? false
  const seen = looked && now >= looked.from && now < looked.until ? spotOf(looked.at) : null
  // What happens is looked at for a moment, though one talks: and then her again.
  const at = seen ?? aloud?.at() ?? null
  return { at, loud: aloud && !hers ? aloud.loud() : null, hears: hers }
}
export const doingNow = () => doing

/** What is asked of it while it can't be drawn yet waits for that, and no longer than this: later it would be for nothing one remembers. */
const WAITS = 5000
let begun: Doing | null = null
/** What it does, for whoever draws it: it begins with the first picture of it, however long that took to come. */
export function doesNow(now: number): Doing | null {
  if (!doing || doing === begun || now < doing.since) return doing
  begun = now - doing.since < WAITS ? { ...doing, since: now } : null
  doing = begun
  return doing
}
