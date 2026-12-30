// What the page has to hear of a talk by voice, and what it says back (docs/plans/talking-alone.md). It names no provider and no way for the sound to
// travel: whoever joins a service to the page writes one function, `Opens`, and nothing else of the page knows of it.
import type { Who } from '../types.ts'

/**
 * Why there is no talk: the browser doesn't allow the microphone, or there is none that can be used; she is with them in another window already; their
 * time is used up; or nobody answers.
 */
export type Cannot = 'blocked' | 'noMic' | 'elsewhere' | 'limit' | 'unavailable'
export class NoTalk extends Error {
  readonly is: Cannot
  constructor(is: Cannot, why = '') {
    super(why)
    this.is = is
  }
}
/** Why a talk is over, where the person didn't end it. */
export type Over = 'limit' | 'silence' | 'lost' | 'erased' | 'unavailable'

/**
 * That turn is written down by the service: whose it was, and from when to when it was said, by the talk's own clock (ms). `said` is null where it was written
 * (`wrote`): it is the first of those that isn't kept yet.
 */
export interface Kept {
  id: string
  who: Who
  said: { from: number; to: number } | null
}
export interface Hears {
  /** She can be talked with. */
  joined: () => void
  /** Some words of either, as they came, and when they were said. After `cuts` none comes of what she was saying. */
  words: (who: Who, delta: string, from: number, to: number) => void
  kept: (turn: Kept) => void
  /** The person asked for something to be done: it is answered by `did`, under that id. */
  asked: (id: string) => void
  /** Her voice begins, or is over. */
  sounds: (on: boolean) => void
  /** The connection is weak, or good again. */
  weak: (on: boolean) => void
  /** The microphone is gone. */
  unplugged: () => void
  /** So many minutes are left of theirs. */
  left: (minutes: number) => void
  over: (why: Over) => void
}
/** A talk that is on. */
export interface Line {
  mutes: (on: boolean) => void
  /** The person goes in on her: she is silent at once. Until when she was heard, by the talk's own clock; null where she wasn't yet. */
  cuts: (at: number | null) => void
  /** What the page did of what was asked, in a sentence she can say; null where it did nothing, and it is hers to answer. */
  did: (id: string, what: string | null) => void
  /** Heard wrong and put right by hand: when it was said, and what it is. Of the last thing said, she answers that now. */
  puts: (right: { from: number | null; text: string; isLast: boolean }) => void
  /** Said to her in writing; and what the page did of it, if it did. */
  wrote: (text: string, did: string | null) => void
  /** The microphone is there again, or another one. Fails with NoTalk. */
  micAgain: () => Promise<void>
  /** How loud whoever speaks is now, 0…1. */
  loud: () => number
  /** Hung up: nothing more is heard of it. */
  ends: () => void
}
/** Begins a talk. It may be hung up before it is there: then the line is ended as soon as it comes. Fails with NoTalk. */
export type Opens = (hears: Hears) => Promise<Line>
