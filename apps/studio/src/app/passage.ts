// From the way in to Home without a cut (docs/plans/one-moment.md). The way in and Home are two pages, each its own chunk: what
// stands on the one is told here to the other, so that it goes on from there. Home takes the pieces from where they are; any
// other place is only told to be there. Nothing is kept: it is of this page and this moment.
import { useEffect } from 'react'

/** Where her light is, by its middle, and how large. */
export interface At {
  x: number
  y: number
  size: number
}
export type Rects = ReadonlyMap<string, DOMRect>

export interface WayIn {
  /** Each piece that stands on it, by its name. */
  rects: () => Rects
  her: () => At
  /** Home has them: they are seen there from now on. */
  taken: () => void
  /** The place there is has none of them: they go. */
  land: () => void
  /** She has brought something. */
  gives: () => void
  /** What she does on Home, for her to be doing the same as she gets there. */
  does: (mode: Does) => void
}
export type Does = 'think' | 'rest'

let way: WayIn | null = null
let given: Rects | null = null
let left: At | null = null

/** The way in is up, until what is returned is called. */
export function openWay(is: WayIn): () => void {
  way = is
  given = null
  return () => {
    // A page out of sight draws no frame: what was given goes with the way in all the same.
    given = null
    if (way === is) way = null
  }
}

/** What stands on it, for Home to go on from: asked again before the next frame, the same; null where nobody came that way. */
export function take(): Rects | null {
  if (given) return given
  if (!way) return null
  given = way.rects()
  way.taken()
  requestAnimationFrame(() => (given = null))
  return given
}

export const land = (): void => way?.land()
export const gives = (): void => way?.gives()
export const does = (mode: Does): void => way?.does(mode)
export const herAt = (): At | null => way?.her() ?? null

/** Where she was as Home went, for the way in to have her from there. */
export const leftAt = (at: At): void => {
  left = at
}
export function whereLeft(): At | null {
  const at = left
  left = null
  return at
}

/** Home was asked for, and nothing else took one there: what one leaves may go on until it is. */
const ASKED = 400
let asked = -Infinity
export const asksHome = (): void => {
  asked = performance.now()
}
export const isAskedHome = (): boolean => performance.now() - asked < ASKED

/** Drawn by any place that isn't Home as a board: the way in ends there. */
export function Lands(): null {
  useEffect(land, [])
  return null
}
