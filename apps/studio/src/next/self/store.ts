// What there is now in the person's own space, besides the talk that is served: what she is doing, what she asks, what was said aloud, what
// she made, and what of it is open. One for the page, for what she made stays as one goes Home and back. Outside React.
import { useSyncExternalStore } from 'react'
import { goesWithAccount } from '../../app/own-things.ts'
import type { Near } from '../../features/personal/face/told.ts'
import type { Mode, Runs } from '../../features/light/her/feels.ts'
import type { Taste } from './taste.ts'
import type { Thing, Where, Who } from './types.ts'

export type { Mode } from '../../features/light/her/feels.ts'
export interface Act {
  label: string
  run: () => void
  /** Not what is asked for first. */
  quiet?: boolean
  /** It is on, or off, and pressed again it is the other. */
  on?: boolean
  /** None of them is the one to press first: they are asked to be told apart. */
  equal?: boolean
  /** It is an answer about what was said, and no more of the talk. */
  aside?: boolean
  /** It is on the page already, where it is pressed: on Home it isn't shown twice. */
  there?: boolean
  /** Drawn by its name, where a drawing says it sooner. */
  icon?: 'bell'
}
export interface HerIs {
  is: Mode
  /** Hers, but where something the person asked for can't be: then it says that. */
  name: string
  says: string
  /** A few words more, only where without them one would doubt. */
  short: string
  /** All of it, for whoever asks why, or hears the page. */
  why: string
  acts: readonly Act[]
  near: Near
  /** Where in the browser it is allowed is drawn. */
  allows: boolean
  /** Where she is at work; null for her own place. */
  at: Where | null
}
/** What was said aloud, or answered by a press: it is seen word by word, as it is said. */
export interface Live {
  key: string
  who: Who
  words: readonly string[]
  shown: number
  at: Date
  /** The line it is of whoever tells it (director.ts). */
  line: string | null
  /** The word she isn't sure she heard, by its place; and the one that was put right. */
  doubt: number | null
  put: number | null
  /** What was open as it was said: it is of that, wherever that is looked at again. */
  with?: string | null
  /** It is written down by the service too, under that id: what is served of it isn't seen besides (said.ts). */
  turn?: string
}
/** Something that runs, whoever speaks meanwhile: what it is, and what of it she is at. */
export interface Work {
  key: string
  says: string
  step: string
  /** When it began, on the page's clock. */
  since: number
  /** She only takes in what was said: seen in her light, and not told. */
  isThought: boolean
  /** She looks something up, or reads; otherwise she makes something. */
  looks?: boolean
  /** It is done, and only its light goes out slowly: nothing is told of it. */
  isOver?: boolean
}
export interface Done {
  what: string
  how: 'ok' | 'no' | 'stop'
  when: Date
}
export interface Self {
  /** The person and their space, as they were when all this was said and made. */
  whose: string | null
  /** Null while the talk itself says it (now.ts). */
  her: HerIs | null
  /** All that runs just now; what stands by her name is one of it, if she is at one. */
  works: readonly Work[]
  /** Where her light is at something, whoever speaks meanwhile; what is told of her comes before it. */
  hand: Where | null
  choices: readonly Act[]
  live: readonly Live[]
  /** How the person likes things; null where that isn't kept. */
  taste: Taste | null
  /** The ways something is shown for them to choose, by their keys, in the order they are asked. */
  picks: readonly string[]
  /** What comes out of what is seen already, and from where that is: each by its key. */
  heirs: Readonly<Record<string, string>>
  /** One of them was heard wrong, and is being put right where it is; from that word, where one was pressed. */
  fixing: string | null
  word: number | null
  things: readonly Thing[]
  open: string | null
  /** Another one that is looked at with it, beside it. */
  also: string | null
  /** Put away, and another by what was changed just now: they come up, to be seen to be. */
  fresh: readonly string[]
  /** Of the ways that are asked, the one that is spoken of: it is the large one. Null where they are all alike. */
  leads: string | null
  /** The part of it that is looked at. */
  part: string | null
  /** Everything that was said is seen, and not only now. */
  reads: boolean
  /** All that is put away is spread out, and not only what there is room for. */
  spreads: boolean
  /** Turned back so far; null while it goes with the talk. */
  held: number | null
  back: string | null
  looks: boolean
  up: string | null
  /** That one goes onto the one that is open: the two are being made one. */
  lands: string | null
  talks: boolean
  muted: boolean
  /** She hears nothing just now: the microphone is gone, or it waits while something is put right; null while she does. */
  deaf: 'gone' | 'waits' | null
  /** How many times she was tried to be reached again; and how many things went well that she had a hand in. */
  tried: number
  glad: number
  did: readonly Done[]
  /** Something of one that is open has changed: its versions, or how it is seen. */
  turn: number
}

const NEW: Self = {
  whose: null,
  her: null,
  works: [],
  hand: null,
  choices: [],
  live: [],
  fixing: null,
  word: null,
  things: [],
  taste: null,
  picks: [],
  heirs: {},
  open: null,
  also: null,
  fresh: [],
  leads: null,
  part: null,
  reads: false,
  spreads: false,
  held: null,
  back: null,
  looks: false,
  up: null,
  lands: null,
  talks: false,
  muted: false,
  deaf: null,
  tried: 0,
  glad: 0,
  did: [],
  turn: 0,
}
/** How much runs, for her light: a thought is less than work. */
/** What she is at with the last of it that isn’t over, by its colour. */
export function runsOf({ works }: Pick<Self, 'works'>): Runs {
  const last = works.findLast(({ isThought, isOver }) => !isThought && !isOver)
  if (last) return last.looks ? 'looksUp' : 'makes'
  return works.some(({ isOver }) => !isOver) ? 'thinks' : null
}
export const workOf = ({ works }: Pick<Self, 'works'>): number =>
  works.length === 0 ? 0 : works.every(({ isThought }) => isThought) ? 0.6 : 1
let self: Self = NEW
const told = new Set<() => void>()

export const now = (): Self => self
export function set(next: Partial<Self>): void {
  self = { ...self, ...next }
  for (const tell of told) tell()
}
/** Nothing of it is left: the space was emptied, or it is another person's. */
export const empty = (): void => set(NEW)

function listen(tell: () => void) {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
export const useSelf = (): Self => useSyncExternalStore(listen, now, now)
/** Told at once of whatever is another, before it is seen; it may be asked no more of. */
export const follows = listen

let keys = 0
export const newKey = (): string => {
  keys += 1
  return `self-${String(keys)}`
}

// What was said and made one to one is that person's alone.
goesWithAccount(() => {
  self = NEW
})
