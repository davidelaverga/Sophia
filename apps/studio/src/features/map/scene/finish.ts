// What each choice of graphics comes to in the room (app/graphics.ts, docs/plans/graphics.md). Pure.
import type { Level } from '../../../app/graphics.ts'
import type { Fineness } from './light.ts'

export interface Finish {
  /** Dots for each of the page's: never fewer, never more; and as if the screen had at least so many. */
  least: number
  most: number
  asks: number
  /** While something moves, this part of them; and all of them as soon as it rests, so what is written is as sharp in every one. */
  moves: number
  /** An edge is asked for in twice as many places. */
  fine: boolean
  /** What the table gives back: nothing; who sits at it, the board and her light; or those clearly, and that something is written there. */
  gives: 0 | 1 | 2
  /** Between one drawing and the next of what only lives, in milliseconds; and whether it does with nobody speaking. */
  each: number
  lives: boolean
  /** What stirs by itself in the room: nothing; the leaves; or the light of the window too. */
  airs: 0 | 1 | 2
  /** How finely the light on what stands on the table is worked out. */
  light: Fineness
}

const MEDIUM: Finish = {
  least: 0.9,
  most: 2,
  asks: 1,
  moves: 1,
  fine: true,
  gives: 1,
  each: 30,
  lives: true,
  airs: 1,
  light: { places: 900_000, turns: 96, each: 1 },
}
const LOW: Finish = {
  least: 0.66,
  most: 2,
  asks: 1,
  moves: 0.5,
  fine: false,
  gives: 0,
  each: 66,
  lives: false,
  airs: 0,
  light: { places: 160_000, turns: 40, each: 4 },
}
const AS: Readonly<Record<Level, Finish>> = {
  low: LOW,
  medium: MEDIUM,
  high: { ...MEDIUM, least: 1, asks: 2, gives: 2, each: 14, airs: 2 },
}
/** On a card that was slow from the first a stair is better than a page that waits, at rest too. */
const SPARED: Finish = { ...LOW, most: 1, moves: 1 }

/** `slow`: how the card was with the first few drawings (painter.ts). */
export const finishOf = (level: Level, slow: boolean): Finish => (slow && level === 'low' ? SPARED : AS[level])

export const dotsOf = (part: number, { least, most, asks }: Finish, screen: number): number =>
  Math.max(least, Math.min(most, Math.max(asks, screen || 1) * part))
