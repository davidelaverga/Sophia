// What stands on the table of the two gears just now (figure.ts), piece by piece as painter.ts draws it: the board, its pegs, the one and the other,
// and the dot on each that lets one count how far it went. As it is put together, each piece comes down to where it is.
import { type Made, type Solid } from './painter.ts'
import { BIG, cutOf, pairOf, turnsOf, type Point2 } from './shape.ts'

/** How high they are, as something solid. */
export const TALL = 0.42
const BASE = 0.2
/** From how high each comes down. */
const ABOVE = 2.6

export interface Standing {
  teeth: number
  turn: number
  /** How much of it is there yet, 0…1. */
  built: number
  lift: number
  board: number
  /** How large the small one is, for it may have just come. */
  grown: number
  is: (what: 'small' | 'big' | 'board' | 'peg') => Made
  dot: Made
}
export const smooth = (x: number): number => {
  const k = Math.min(1, Math.max(0, x))
  return k * k * (3 - 2 * k)
}

function onBoard({ built, board, is, teeth }: Standing): readonly Solid[] {
  if (board <= 0.02) return []
  const [there, pair] = [Math.min(1, board), pairOf(teeth)]
  const [floor, pegs] = [smooth(built / 0.22), smooth((built - 0.2) / 0.22)]
  const base = BASE * there
  const peg = (at: Point2, scale: number): Solid => ({
    what: 'peg',
    ...at,
    turn: 0,
    scale,
    tall: 0.46 * pegs,
    over: base,
    there: there * pegs,
    made: is('peg'),
  })
  const flat = { x: 0, y: 0, turn: 0, scale: 1 }
  return [
    { what: 'board', ...flat, tall: base, over: 0, there: there * floor, made: is('board') },
    peg(pair.small, 0.78),
    peg(pair.big, 1),
  ]
}
interface One {
  teeth: number
  at: Point2
  turn: number
  scale: number
  /** Where its dot is: how far out, and how far round. */
  dot: { r: number; a: number }
  there: number
  made: Made
}
function turning(
  { lift, board, dot: white }: Standing,
  { teeth, at, turn, scale, dot, there, made }: One,
): readonly Solid[] {
  const [tall, over] = [TALL * lift, BASE * Math.min(1, board) + (1 - there) * ABOVE]
  const mark = { x: at.x + dot.r * scale * Math.cos(dot.a), y: at.y + dot.r * scale * Math.sin(dot.a) }
  return [
    { what: 'gear', teeth, ...at, turn, scale, tall, over, there, made },
    { what: 'dot', ...mark, turn: 0, scale: 1, tall: 0.03, over: over + tall, there, made: white },
  ]
}
export function standing(is: Standing): readonly Solid[] {
  const { teeth, turn, built, grown } = is
  const [pair, turns] = [pairOf(teeth), turnsOf(teeth, turn)]
  const big: One = {
    teeth: BIG,
    at: pair.big,
    turn: turns.big,
    scale: 1,
    dot: { r: cutOf(BIG).pitch - 0.24, a: turns.big + Math.PI / 2 },
    there: smooth((built - 0.36) / 0.34),
    made: is.is('big'),
  }
  const small: One = {
    teeth,
    at: pair.small,
    turn: turns.small,
    scale: grown,
    dot: { r: cutOf(teeth).pitch - 0.13, a: turns.small + Math.PI / 2 - Math.PI / teeth },
    there: smooth((built - 0.62) / 0.34),
    made: is.is('small'),
  }
  return [...onBoard(is), ...turning(is, big), ...turning(is, small)]
}
