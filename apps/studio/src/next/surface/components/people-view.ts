// The People row's words: a person's initials for their chip, and the row said aloud. Pure.
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
const first = (word: string): string => graphemes.segment(word)[Symbol.iterator]().next().value?.segment ?? ''

/** One or two initials of a name, upper case: "Marco Pereira" is "MP", "ana" is "A"; a name with no letter is "·". */
export function initials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => w !== '')
  const picked = words.length > 1 ? [words[0] ?? '', words.at(-1) ?? ''] : words
  const out = picked.map(first).join('').toLocaleUpperCase()
  return out === '' ? '·' : out
}

/** "In the room: Ana, Marco and 2 more." */
export function peopleLabel(names: readonly string[], more: number): string {
  const tail = more > 0 ? ` and ${more} more` : ''
  return `In the room: ${names.join(', ')}${tail}`
}

/** "+2" for the people not shown by name; null when everyone is. */
export const moreWords = (more: number): string | null => (more > 0 ? `+${more}` : null)
