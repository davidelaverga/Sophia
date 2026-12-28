// What the two gears are made of (figure.ts), and the paint on each: paint goes on from the middle outwards, over what there was, and can be taken off the
// teeth again. The look of the toy is written as one line, so that each of its versions keeps it.
import { Spring } from '../../src/next/self/spring.ts'
import type { Made } from './painter.ts'
import { BIG, cutOf } from './shape.ts'

export type Rgb = readonly [number, number, number]
export const rgb = (hex: string): Rgb => {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => (Number.parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2)
  return [r, g, b]
}
type Stuff = Omit<Made, 'top' | 'under'>
const of = (colour: string, more: Partial<Stuff> & { dark?: string } = {}): Stuff => {
  const { dark = colour, ...others } = more
  return { colour: rgb(colour), deep: rgb(dark), grain: 1, wood: 0, gloss: 0, clear: 0, flat: 0, ...others }
}
export type PartId = 'small' | 'big'
export type Piece = PartId | 'board' | 'peg'
export type Finish = Readonly<Record<Piece, Stuff>>

const OAK = of('#edbd83', { dark: '#c98f52', wood: 1, gloss: 0.12, grain: 0.95 })
const BOARD = of('#c4946a', { dark: '#a0714b', wood: 1, gloss: 0.08, grain: 0.62 })
const NUT = of('#a56c47', { dark: '#74482c', wood: 1, gloss: 0.12, grain: 1.2 })
const WHITE = of('#ffffff')
export const FINISHES = {
  drawn: { small: of('#e2573f', { flat: 1 }), big: of('#cfc8f4', { flat: 1 }), board: WHITE, peg: WHITE },
  clay: { small: of('#ff7f68', { gloss: 0.1 }), big: of('#a99cf5', { gloss: 0.1 }), board: WHITE, peg: WHITE },
  wood: { small: NUT, big: OAK, board: BOARD, peg: NUT },
  card: { small: of('#ff6a3d'), big: of('#5a44c4'), board: of('#f6f4fb'), peg: of('#ffb52e') },
  clear: {
    small: of('#ff8d8f', { clear: 0.75, gloss: 1 }),
    big: of('#62d0c4', { clear: 0.75, gloss: 1 }),
    board: of('#eef6f8', { gloss: 0.6 }),
    peg: of('#ffffff', { gloss: 0.6 }),
  },
} as const satisfies Record<string, Finish>
export type FinishId = keyof typeof FINISHES

/** Between two of them, so far. */
export function mixed(a: Stuff, b: Stuff, k: number): Stuff {
  const at = (x: number, y: number) => x + (y - x) * k
  const three = (x: Rgb, y: Rgb): Rgb => [at(x[0], y[0]), at(x[1], y[1]), at(x[2], y[2])]
  return {
    colour: three(a.colour, b.colour),
    deep: three(a.deep, b.deep),
    grain: b.grain,
    wood: at(a.wood, b.wood),
    gloss: at(a.gloss, b.gloss),
    clear: at(a.clear, b.clear),
    flat: at(a.flat, b.flat),
  }
}

/* ── How the toy looks, as one line ── */
export interface Look {
  base: 'wood' | 'card' | 'clear'
  small: string | null
  big: string | null
  /** Its teeth have no paint on them, whatever is painted. */
  bare: boolean
  /** The small one has a handle to be turned by. */
  handle: boolean
}
export const PLAIN: Look = { base: 'wood', small: null, big: null, bare: false, handle: false }
export const written = ({ base, small, big, bare, handle }: Look): string =>
  [base, small && `small:${small}`, big && `big:${big}`, bare && 'bare', handle && 'handle'].filter(Boolean).join(' ')
export function lookFrom(line: string): Look {
  const [base = 'wood', ...others] = line.split(' ')
  const paint = (of_: PartId) => others.find((one) => one.startsWith(`${of_}:`))?.slice(of_.length + 1) ?? null
  const known = (['card', 'clear'] as const).find((one) => one === base) ?? 'wood'
  return {
    base: known,
    small: paint('small'),
    big: paint('big'),
    bare: others.includes('bare'),
    handle: others.includes('handle'),
  }
}

/* ── The paint on one of them ── */
export interface Coat {
  colour: Rgb
  /** How far from its middle it is painted. */
  upTo: number
}
const NONE: Coat = { colour: [1, 1, 1], upTo: 0 }
/** Past its teeth, and up to the feet of them. */
const reach = (teeth: number, bare: boolean) => (bare ? cutOf(teeth).root * 0.99 : cutOf(teeth).tip * 1.04)
export class Paint {
  private colour: string | null = null
  private bare = false
  private under: Coat = NONE
  private readonly r = new Spring(0, 22, 9.6)
  private readonly which: PartId
  constructor(which: PartId) {
    this.which = which
  }
  private size(teeth: number): number {
    return this.which === 'big' ? BIG : teeth
  }
  /** It is that colour, or none; and it is on its teeth, or isn't. `still`: it is so already. */
  is(colour: string | null, bare: boolean, still = false): void {
    if (colour === (this.gone ? null : this.colour) && bare === this.bare && !still) return
    if (colour !== null) this.covers(colour)
    this.bare = bare
    this.gone = colour === null
    if (still) this.r.at(this.gone ? 0 : 99)
  }
  /** Another goes over the one there is, from the middle; the same one goes on from where it had gone back to. */
  private covers(colour: string): void {
    if (colour === this.colour) return
    this.under = { colour: rgb(this.colour ?? colour), upTo: this.colour ? this.r.x : 0 }
    this.r.at(0)
    this.colour = colour
  }
  private gone = true
  step(dt: number, teeth: number): void {
    const to = this.gone ? 0 : reach(this.size(teeth), this.bare)
    this.r.to(to).step(dt)
    if (this.r.x > to) this.r.x = this.r.v < 0 || this.r.x - to > 0.02 ? this.r.x : to
    if (this.gone && this.r.x < 0.01) this.colour = null
    // What was under it is gone with the teeth, and once it is covered.
    if (this.bare || this.r.x >= to * 0.98) this.under = { ...this.under, upTo: Math.min(this.under.upTo, this.r.x) }
  }
  get coats(): { top: Coat; under: Coat } {
    return { top: this.colour ? { colour: rgb(this.colour), upTo: Math.max(0, this.r.x) } : NONE, under: this.under }
  }
}
export const NO_COATS = { top: NONE, under: NONE }
