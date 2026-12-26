// What there is now in the person's own space, besides the talk that is served: what she is doing, what she asks, what was said aloud, what
// she made, and what of it is open. One for the page, for what she made stays as one goes Home and back. Outside React.
import { useSyncExternalStore } from 'react'
import type { Thing, Where, Who } from './types.ts'

export type Mode = 'rest' | 'listen' | 'think' | 'speak' | 'write' | 'check' | 'wait' | 'stuck' | 'offline' | 'stopped'
export interface Act {
  label: string
  run: () => void
  /** Not what is asked for first. */
  quiet?: boolean
}
export interface HerIs {
  is: Mode
  /** Hers, but where something the person asked for can't be: then it says that. */
  name: string
  says: string
  /** Why, where it isn't as it was asked. */
  why: string
  acts: readonly Act[]
  /** Since when, by the page's clock, for what takes a while. */
  since: number | null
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
  choices: readonly Act[]
  live: readonly Live[]
  /** One of them was heard wrong, and is being put right where it is. */
  fixing: string | null
  things: readonly Thing[]
  open: string | null
  /** The part of it that is looked at. */
  part: string | null
  /** Everything that was said is seen, and not only now. */
  reads: boolean
  /** Turned back so far; null while it goes with the talk. */
  held: number | null
  back: string | null
  looks: boolean
  up: string | null
  /** That one goes onto the one that is open: the two are being made one. */
  lands: string | null
  talks: boolean
  muted: boolean
  /** She hears nothing just now, and why in two words, for the bar; null while she does. */
  deaf: 'Not hearing you' | 'Paused' | null
  did: readonly Done[]
  /** Something of one that is open has changed: its versions, or how it is seen. */
  turn: number
}

const NEW: Self = {
  whose: null,
  her: null,
  choices: [],
  live: [],
  fixing: null,
  things: [],
  open: null,
  part: null,
  reads: false,
  held: null,
  back: null,
  looks: false,
  up: null,
  lands: null,
  talks: false,
  muted: false,
  deaf: null,
  did: [],
  turn: 0,
}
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

let keys = 0
export const newKey = (): string => {
  keys += 1
  return `self-${String(keys)}`
}
