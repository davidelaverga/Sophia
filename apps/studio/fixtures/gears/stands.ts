// What stands on the table of the two gears just now (figure.ts), piece by piece as painter.ts draws it: the board, its pegs, the one and the other,
// and the dot on each that lets one count how far it went. As it is put together, each piece comes down to where it is; and the one that is
// pointed at comes up a little.
import type { Coat, PartId, Piece } from './finish.ts'
import { strip, type Mesh } from './mesh.ts'
import type { Made, Solid } from './painter.ts'
import { BIG, cutOf, type Pair, type Point2 } from './shape.ts'

/** How high they are, as something solid. */
export const TALL = 0.42
const BASE = 0.2
/** From how high each comes down, and how far up one comes that is pointed at. */
const ABOVE = 2.6
const RISES = 0.2

export interface Standing {
  teeth: number
  angles: Readonly<Record<PartId, number>>
  pair: Pair
  /** How much of it is there yet, 0…1. */
  built: number
  lift: number
  board: number
  /** How large the small one is, for it may have just come. */
  grown: number
  /** How much there is of a third one, as large as the small one, at the other side of the big one; and of the small one’s handle. 0…1. */
  third: number
  handle: number
  /** How much each is pointed at, 0…1. */
  up: Readonly<Record<PartId, number>>
  is: (what: Piece) => Omit<Made, 'top' | 'under'>
  coats: Readonly<Record<PartId, { top: Coat; under: Coat }>>
  dot: Made
}
export const smooth = (x: number): number => {
  const k = Math.min(1, Math.max(0, x))
  return k * k * (3 - 2 * k)
}

const NO: Coat = { colour: [1, 1, 1], upTo: 0 }
function onBoard({ built, board, is, pair }: Standing): readonly Solid[] {
  if (board <= 0.02) return []
  const there = Math.min(1, board)
  const [floor, pegs] = [smooth(built / 0.22), smooth((built - 0.2) / 0.22)]
  const base = BASE * there
  const plain = { top: NO, under: NO }
  const peg = (at: Point2, scale: number): Solid => ({
    what: 'peg',
    ...at,
    turn: 0,
    scale,
    tall: 0.46 * pegs,
    over: base,
    there: there * pegs,
    lit: 0,
    made: { ...is('peg'), ...plain },
  })
  const flat = { x: 0, y: 0, turn: 0, scale: 1, lit: 0 }
  return [
    { what: 'board', ...flat, tall: base, over: 0, there: there * floor, made: { ...is('board'), ...plain } },
    peg(pair.small, 0.78),
    peg(pair.big, 1),
  ]
}
/** Where each comes in, as it is put together. */
const COMES = { big: 0.36, small: 0.62 } as const
function turning(is: Standing, which: PartId): readonly Solid[] {
  const [teeth, scale] = which === 'big' ? [BIG, 1] : [is.teeth, is.grown]
  const [there, at, turn] = [smooth((is.built - COMES[which]) / 0.34), is.pair[which], is.angles[which]]
  const up = is.up[which]
  const [tall, over] = [TALL * is.lift, BASE * Math.min(1, is.board) + (1 - there) * ABOVE + up * RISES]
  // Its dot is by one of its teeth: the small one’s is at its top as it begins.
  const [r, a] = which === 'big' ? [0.24, 0] : [0.13, Math.PI / teeth]
  const [far, round] = [(cutOf(teeth).pitch - r) * scale, turn + Math.PI / 2 - a]
  const mark = { x: at.x + far * Math.cos(round), y: at.y + far * Math.sin(round) }
  return [
    {
      what: 'gear',
      teeth,
      ...at,
      turn,
      scale,
      tall,
      over,
      there,
      lit: up,
      made: { ...is.is(which), ...is.coats[which] },
    },
    {
      what: 'dot',
      ...mark,
      turn: 0,
      scale: Math.min(1, scale),
      tall: 0.03,
      over: over + tall,
      there,
      lit: 0,
      made: is.dot,
    },
  ]
}
/** Between its teeth and those of the big one there is as much room as at the other side: it is turned half round. */
function third(is: Standing): readonly Solid[] {
  if (is.third < 0.01) return []
  const { small, big } = is.pair
  const [x, there, turn] = [2 * big.x - small.x, smooth(is.third), is.angles.small + Math.PI]
  const [r, tall] = [cutOf(is.teeth).pitch - 0.13, TALL * is.lift]
  const round = turn + Math.PI / 2 - Math.PI / is.teeth
  const made = { ...is.is('small'), top: NO, under: NO }
  const at = { over: (1 - there) * ABOVE * is.lift, there, lit: 0, scale: 0.82 + 0.18 * there }
  return [
    { what: 'gear', teeth: is.teeth, x, y: small.y, turn, tall, made, ...at },
    {
      what: 'dot',
      x: x + r * Math.cos(round),
      y: small.y + r * Math.sin(round),
      turn: 0,
      tall: 0.03,
      made: is.dot,
      ...at,
      over: at.over + tall,
    },
  ]
}
/** An arm from its middle, and something to hold at the end of it: it goes round with the small one. */
const ARM = 0.66
const HOLDS: Mesh = {
  key: 'arm',
  points: () =>
    strip(
      Array.from({ length: 9 }, (_, i) => ({ x: (ARM * i) / 8, y: 0 })),
      0.27,
    ),
}
function handle(is: Standing): readonly Solid[] {
  if (is.handle < 0.01 || is.built < 1) return []
  const [there, a, at] = [smooth(is.handle), is.angles.small + 0.5, is.pair.small]
  const over = BASE * Math.min(1, is.board) + TALL * is.lift + is.up.small * RISES + (1 - there) * 1.4
  const made = { ...is.is('peg'), top: NO, under: NO }
  const one = { there, lit: 0, made }
  const end = { x: at.x + ARM * Math.cos(a), y: at.y + ARM * Math.sin(a) }
  return [
    { what: 'mesh', mesh: HOLDS, ...at, turn: a, scale: 1, tall: 0.11, over, ...one },
    { what: 'peg', ...at, turn: 0, scale: 0.86, tall: 0.17, over, ...one },
    { what: 'peg', ...end, turn: a, scale: 0.92, tall: 0.62, over: over + 0.05, ...one },
  ]
}
export const standing = (is: Standing): readonly Solid[] => [
  ...onBoard(is),
  ...turning(is, 'big'),
  ...turning(is, 'small'),
  ...third(is),
  ...handle(is),
]
