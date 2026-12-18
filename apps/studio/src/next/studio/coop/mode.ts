// The two ways of being in a live session (VP-08 candidate; SIMULATED): by voice, where her light is the stage's focus
// and her words come in under it as she says them, and by text, where a box takes that place and her light waits small
// beside it. Which one is on is how the page is drawn and nothing more: the session, its clock, the talk, the pins and
// her work are the same in both, so changing it starts, pauses and ends nothing. Pure.

export type Mode = 'voice' | 'text'
/** A session starts by voice. */
export const FIRST: Mode = 'voice'

/** The quiet before her first word, while what was there before fades, and the time one word takes. */
export const LEAD_MS = 250
export const WORD_MS = 120

/** What is said, word by word. */
export const wordsOf = (words: string): string[] => words.split(/\s+/u).filter((w) => w !== '')

/** How many of a line's words have been said `sinceMs` into it: none before it began, never more than it has. */
export function shown(count: number, sinceMs: number): number {
  if (!(sinceMs >= LEAD_MS)) return 0
  return Math.min(count, 1 + Math.floor((sinceMs - LEAD_MS) / WORD_MS))
}

/** How long a line takes to be said, from its beginning to its last word. */
export const saidIn = (words: string): number => LEAD_MS + Math.max(0, wordsOf(words).length - 1) * WORD_MS

/** The most one typed message holds: what the Home composer holds. */
export const TYPED_MOST = 4000

/** What is sent of what was typed: its words without the space around them, or nothing where there are none or too many. */
export function typedWords(raw: string): string | null {
  const words = raw.trim()
  return words === '' || words.length > TYPED_MOST ? null : words
}

/** How long after a typed message the recording answers. */
export const REPLY_MS = 900

/**
 * What the recording answers to the typed message number `sent` (from 0): its recorded answers in order, each once,
 * then the one line that says there are no more. It never reads what was typed.
 */
export const replyTo = (replies: readonly string[], sent: number, otherwise: string): string =>
  replies[sent] ?? otherwise
