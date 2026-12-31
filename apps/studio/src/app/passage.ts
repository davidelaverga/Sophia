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

/** From which place she comes, and when that was left. */
interface Left {
  of: 'board' | 'face' | 'room'
  when: number
}

let way: WayIn | null = null
let given: Rects | null = null
let left: (At & Left) | null = null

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

/** Where she was as a place went, for whatever comes next to have her from there. */
export const leftAt = (at: At, of: Left['of'] = 'board'): void => {
  left = { ...at, of, when: performance.now() }
}
export function whereLeft(): At | null {
  const at = left
  left = null
  return at && { x: at.x, y: at.y, size: at.size }
}
/** Nothing has her yet from where she was left. */
export const isLeft = (): boolean => left !== null
/** Longer than that, it wasn't from there that one came. */
const FRESH = 1500
/** The same, where one has only just left it, and it wasn't one of these. */
export function justLeft(but: readonly Left['of'][] = []): At | null {
  if (!left || but.includes(left.of) || performance.now() - left.when > FRESH) return null
  return whereLeft()
}

/** Home was asked for, or a project’s room, and nothing else took one there: what one leaves may go on until it is. */
const ASKED = 400
const asked = { home: -Infinity, room: -Infinity }
const isAsked = (what: keyof typeof asked): boolean => performance.now() - asked[what] < ASKED
export const asksHome = (): void => {
  asked.home = performance.now()
}
export const asksRoom = (): void => {
  asked.room = performance.now()
}
export const isAskedHome = (): boolean => isAsked('home')
export const isAskedRoom = (): boolean => isAsked('room')

/** How often what it waits for is looked for, and no longer than this in all. */
const [LOOKS, WAITS] = [40, 1600]
/**
 * Drawn by any place that isn't Home as a board: the way in ends there. `there`: once that is on the page, for what a place stands on may
 * come a moment after it.
 */
export function Lands({ there }: { there?: string | undefined }): null {
  useEffect(() => {
    const since = performance.now()
    if (!there || document.querySelector(there)) {
      land()
      return undefined
    }
    const looks = setInterval(() => {
      if (!document.querySelector(there) && performance.now() - since < WAITS) return
      clearInterval(looks)
      land()
    }, LOOKS)
    return () => clearInterval(looks)
  }, [there])
  return null
}
