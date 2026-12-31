// What is seen of a talk with Sophia on Home: the last thing the person said in it, and what she answered. Pure.
import type { SpaceRead } from '../../../api/personal.ts'
import type { Since } from '../../self/elsewhere.ts'
import { heardHere } from '../../self/said.ts'
import type { Live } from '../../self/store.ts'
import type { Who } from '../../self/types.ts'

export interface Line {
  key: string
  who: Who
  text: string
  at: number
  /** Said aloud: seen word by word. */
  live: Live | null
}
type Turns = Pick<SpaceRead, 'turns'>['turns']
export const lastTurn = (turns: Turns): number => turns.at(-1)?.seq ?? 0

/** `going`: what is on its way to her, and isn't served yet. */
export function linesOf(turns: Turns, live: readonly Live[], since: Since, going: string | null) {
  const heard = heardHere(live)
  const all: Line[] = [
    ...turns
      .filter(({ id, seq }) => seq > since.turn && !heard.has(id))
      .map(({ id, author, text, createdAt }) => ({
        key: id,
        who: author === 'person' ? ('you' as const) : ('sophia' as const),
        text,
        at: Date.parse(createdAt),
        live: null,
      })),
    ...live
      .slice(since.lines)
      .map((one) => ({ key: one.key, who: one.who, text: one.words.join(' '), at: one.at.getTime(), live: one })),
  ].toSorted((a, b) => a.at - b.at)
  if (going !== null)
    return { yours: { key: 'going', who: 'you' as const, text: going, at: 0, live: null }, hers: null }
  const nth = all.findLastIndex(({ who }) => who === 'you')
  return { yours: all[nth] ?? null, hers: all.slice(nth + 1).findLast(({ who }) => who === 'sophia') ?? null }
}

/** More than this isn't read at a glance. */
const LONG = 120
export const isLong = (text: string): boolean => text.length > LONG
const ends = (word: string | undefined) => /[.?!:]$/u.test(word ?? '')
/** What is said aloud and is long is seen a sentence at a time, as it is said; once said, all of it, or `only` the last. Which sentence is by its first word. */
export function sentenceOf(live: Live, only = false): Live & { from: number } {
  const { words, shown } = live
  if ((shown >= words.length && !only) || !isLong(words.join(' '))) return { ...live, from: 0 }
  const at = Math.max(0, shown - 1)
  const from = words.findLastIndex((word, i) => i < at && ends(word)) + 1
  const to = words.findIndex((word, i) => i >= at && ends(word)) + 1
  return { ...live, words: words.slice(from, to || undefined), shown: shown - from, doubt: null, put: null, from }
}
