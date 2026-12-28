// What is said names what there is: one of the ways that are asked, which is an answer as its button is; and something that is put away, which
// comes up from behind the field as it is spoken of. By their own words, and here: nothing of it is sent anywhere.
import type { Act } from './store.ts'

const wordsIn = (text: string): readonly string[] =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? []

/** Words that name nothing by themselves. */
const LEAST = 4
const COMMON = new Set([
  'your',
  'with',
  'what',
  'from',
  'that',
  'this',
  'have',
  'things',
  'about',
  'some',
  'list',
  'fine',
])
const names = (text: string) => wordsIn(text).filter((word) => word.length >= LEAST && !COMMON.has(word))

const PLACES: readonly (readonly string[])[] = [
  ['first', 'one', '1'],
  ['second', 'two', '2'],
  ['third', 'three', '3'],
]
/** Longer than that, it is something else that is said, though it has a word of it. */
const SHORT = 6
/** The one of them that is meant, where only one can be. */
export function meant(text: string, choices: readonly Act[]): Act | null {
  const said = wordsIn(text)
  if (said.length === 0 || said.length > SHORT) return null
  const same = choices.find(({ label }) => wordsIn(label).join(' ') === said.join(' '))
  if (same) return same
  const named = choices.filter(({ label }) => names(label).some((word) => said.includes(word)))
  if (named.length === 1) return named[0] ?? null
  if (named.length > 1 || !choices.every(({ equal }) => equal)) return null
  // «One» is said of any of them: it counts them only by itself.
  const at = PLACES.findIndex((ways) => ways.some((way) => said.includes(way) && (way !== 'one' || said.length === 1)))
  return choices[at] ?? null
}

/** How many there are of something is said of anything: «three turns» isn’t about «Three ways». */
const COUNTS = new Set(['three', 'four', 'five', 'seven', 'eight', 'nine', 'eleven', 'twelve'])
/** Those that are spoken of, by a word of their name that is said whole. */
export function called(text: string, things: readonly { id: string; name: string }[]): readonly string[] {
  const said = new Set(wordsIn(text))
  return things
    .filter(({ name }) => names(name).some((word) => said.has(word) && !COUNTS.has(word)))
    .map(({ id }) => id)
}
