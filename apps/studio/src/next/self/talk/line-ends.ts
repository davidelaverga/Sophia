// Where one line of what she says aloud ends and the next begins (lines.ts): always while it is still read at a glance, so that no line has to be
// made smaller in the middle of being said. Pure.

/** So long, it ends with its sentence; longer, with a part of it; and by a word before it is longer than what is said large (170, Said.tsx). */
const SENTENCE = 80
const PART = 110
const WORD = 155
/** What has a full stop and doesn't end there. */
const SHORT = /(?:^|\s)(?:[ap]\.m|\p{Lu}|st|dr|mr|mrs|ms|no|vs|etc|e\.g|i\.e)\.\s*$/iu

const isFull = (text: string): boolean =>
  (text.length > SENTENCE && /[.?!…][”"’)]?\s*$/u.test(text) && !SHORT.test(text)) ||
  (text.length > PART && /[;:,—–]\s*$/u.test(text)) ||
  text.length > WORD

/** Whether what comes next is the first of another line. A word may come in pieces, and a price too: it is never cut there. */
export const endsBefore = (text: string, next: string): boolean =>
  (/\s$/u.test(text) || /^(?:\s|\p{Lu})/u.test(next)) && isFull(text)

/**
 * What was said last asks for something, whatever was said before it: all of it, and then without its first sentence, and so on. Never half of a sentence:
 * «Don’t» may be in the other.
 */
export function endsOf(text: string): readonly string[] {
  const all = text.match(/[^.?!…]+[.?!…]*\s*/gu) ?? []
  return all.map((_, i) => all.slice(i).join('').trim())
}

/** Several words come at once, and one of them may end a line. */
export const inWords = (delta: string): readonly string[] => delta.match(/\s*\S+(?:\s+$)?|^\s+$/gu) ?? []
