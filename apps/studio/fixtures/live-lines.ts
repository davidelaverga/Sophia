// What is said in a real talk, as lines of the person's own space (next/self/talk/lines.ts); and what a letter is written from, which is the person's.
import { says } from '../src/next/self/acts.ts'
import { now, set } from '../src/next/self/store.ts'
import { Lines, type Said } from '../src/next/self/talk/lines.ts'
import type { Who } from '../src/next/self/types.ts'
import type { Line, Turn } from './live-ask.ts'

const talk = new Lines()
const textOf = (one: Said): string => talk.textOf(one)

/** All that was said, by either and in whatever way, in its order. */
export const lines = (): readonly Line[] => talk.said.map((one) => ({ who: one.who, text: textOf(one) }))
/** The person's own lines, each to be told by its id. */
export const turns = (): readonly Turn[] =>
  talk.said.filter(({ who }) => who === 'you').map((one) => ({ id: one.id, text: textOf(one) }))
export const lineOf = (id: string | null): string | null => turns().find((one) => one.id === id)?.text ?? null
export const lastOf = (who: Who): string => talk.lastOf(who)
export const lastHeard = (): string | null => talk.lastHeard()
/** What was said before the page was left stands there again, with its hour (live-kept.ts). */
export interface Before {
  who: Who
  text: string
  at: Date
}
export const linesKept = (): readonly Before[] =>
  talk.said.flatMap((one) => (textOf(one) === '' ? [] : [{ who: one.who, text: textOf(one), at: one.at }]))
export function saidAgain(all: readonly Before[]): void {
  for (const { who, text, at } of all) {
    const key = says(who, text, null, true)
    set({ live: now().live.map((one) => (one.key === key ? { ...one, at } : one)) })
    talk.adds(who, key, text, { at })
  }
}
/** Said at once and whole: by a press, or in writing. */
export const wasSaid = (who: Who, text: string, key: string | null = null): void => void talk.adds(who, key, text)
export const hears = (who: Who, delta: string, from: number, to: number): void => talk.hears(who, delta, from, to)
export const sounds = (): void => talk.sounds()
/** Gives the last words that were heard of her. */
export const cutsOff = (): string => talk.cutsOff().last
export const closes = (key: string): void => talk.closes(key)
export const ended = (): void => talk.ended()
