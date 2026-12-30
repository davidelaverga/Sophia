// What the board's own program (prototypes/board) hands to its page, as far as it is used here: its pieces, what they are made of, and the one who
// understands what was meant and does it. All of it is asked for as it runs (live-board.ts), and nothing of it is copied here.

import type {
  PageControl as Control,
  PageModel as Model,
  PageStep as Step,
  PageUsed as Used,
  Runs,
} from '../src/next/self/things/in-page.ts'

export type { Control, Model, Step, Used }
export type PieceKind = 'page' | 'picture' | 'proto' | 'explain' | 'report' | 'package'
export interface Round {
  question: string
  answers: readonly { text: string }[]
}
/** What it is going to be, told part by part before any of it is there. */
export interface Plan {
  goal?: string
  works?: 'flow' | 'model'
  states: readonly ({ id: string; name: string; sees: string } | undefined)[]
  controls: readonly (Control | undefined)[]
  learnings: readonly unknown[]
  round?: Round | null
}
export interface PackIs {
  title: string
  name: string
  goal?: string
  build?: readonly string[]
  checks?: readonly string[]
  simulated?: readonly string[]
  open?: readonly string[]
  decisions?: readonly string[]
  first?: string
  files?: readonly string[]
  version?: number | null
}
export interface PieceVersion {
  /** The page itself, or for a picture what is painted. */
  body?: string
  picture64?: string
  /** How it looked where it was tried, as a picture. */
  shot?: string | null
  said: string
  at?: number
  /** It is there, and still being tried. */
  fresh?: boolean
  unchecked?: string | null
  ways?: readonly { ok: boolean; name: string; steps: readonly { ok?: boolean; why?: string | null }[] }[] | null
  /** How each of its states looked as it was tried. */
  states?: readonly { id: string; name: string; shot: string }[] | null
  places?: object | null
  cuts?: object | null
  plan?: Plan
}
export interface Direction {
  name: string
  idea: string
  picture64: string | null
  error: string | null
  busy?: unknown
}
export interface Piece {
  id: string
  key: string
  kind: PieceKind
  title: string
  words: string
  state: string
  why: string
  lesson?: boolean
  lines: readonly { text: string; from: 'person' | 'sophia' }[]
  directions: readonly Direction[]
  picked: number | null
  /** The painting it is built from: of which piece, and which of its directions. */
  design?: { p: string; n: number; name: string } | null
  versions: readonly PieceVersion[]
  now: number
  changing: readonly { words: string }[]
  flow?: Plan
  /** What is being read for it. */
  reading?: string | null
  guess?: number | 'skip' | undefined
  /** So many signs of its page are written by now. */
  grown?: number
  model?: Model | null
  stage?: string | null
  lost?: { why: string } | null
  text?: string
  read?: readonly { title: string; url?: string | null }[]
  /** What another one can go on from; `version` is the one of `belongs` it was made from, the first being 1. */
  pack?: PackIs
  belongs?: string | null
  from: number
}

export interface Pieces {
  pieces: readonly Piece[]
  io: { changed: () => void; news: (p: Piece | null, text: string, kind?: string) => void }
  at: { view: 'room' | 'wall' | 'open'; focus: string | null }
  busy: (p: Piece) => boolean
  shown: (p: Piece) => PieceVersion | null
  stateOf: (p: Piece) => string
  brokenIn: (v: PieceVersion | null) => string[]
  facts: (p: Piece) => string
  goTo: (p: Piece, n: number) => boolean
  stop: (p: Piece) => void
  again: (p: Piece) => void
  repair: (p: Piece, words: string) => unknown
}
export interface Mind {
  io: {
    say: (text: string, who?: string) => void
    view: (view: 'room' | 'wall' | 'open') => void
    use: (p: Piece, steps: readonly Step[]) => Promise<Used>
    round: (p: Piece, what: object) => Promise<Used[number]>
    fresh: (p: Piece) => Promise<void>
  }
  said: { push: (line: object) => unknown }
  type: (text: string) => Promise<void> | undefined
  /** What was made the last time is there again, as it was. */
  goBackTo: (last: object) => void
  handle: (id: string | null, words: string) => Promise<void>
  inform: () => void
  rounded: (p: Piece, was: string | null | undefined, now: string) => void
  went: (p: Piece) => void
  choose: (p: Piece, n: number) => unknown
  chose: (p: Piece, n: number, made: unknown) => void
  guessed: (p: Piece, guess: number | 'skip') => Promise<void>
  settled: () => void
  pressed: (did: string, but?: Piece) => void
  inside: {
    on: { words: (who: 'Person' | 'Sophia', e: { delta: string; start_ms: number; end_ms: number }) => void }
    /** They want to see designs, and it is open how many. */
    readonly asked: unknown
    readonly deciding: number
  }
}
/** One page of an explanation, as the board has it. */
export interface Explained {
  code: string
  writing: boolean
  vars: Record<string, unknown>
  start?: Record<string, unknown>
  /** Each part of it is looked at once more before she speaks of it. */
  looks: ReadonlyMap<string, { state: string }>
}
export interface Tells {
  /** Whether she leads through it, or whoever reads has it in hand; and the pages of each piece. */
  inside: { readonly leading: boolean; readonly topics: ReadonlyMap<string, { pages: readonly Explained[] }> }
  io: { sound: () => { last: number } }
  hostOf: (p: Piece) => HTMLElement | null
  /** What was explained on it, in words; nothing where there is none of it yet. */
  know: (p: Piece) => { words: string } | null
}
/** A box in which a whole page runs, locked in: it reaches neither this page nor the web. */
export interface Stage extends Runs {
  show: (html: string) => Promise<unknown>
}
export interface Ui {
  ask: (what: string, body: object) => Promise<unknown>
  fonts: object
  stage: (device: string, size: { width: number; height: number }) => Stage
}
export interface Kit {
  frame: (is: object) => string
  is3d: (body: string) => boolean
}
/** All of it, once it is there. */
export interface Board {
  pieces: Pieces
  mind: Mind
  tells: Tells
  ui: Ui
  kit: Kit
  look: object
}
