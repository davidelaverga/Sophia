// Whose words are whose, in something Sophia wrote for a person. The model says which of the person's lines a part comes from; here that is
// checked against what they really said, so that nothing is marked as theirs which is not, and nothing made up passes for something told. Pure.

/** Said to someone or of someone, it is the same: "her" of a talk is "you" in the letter. */
const SAME = new Map(
  Object.entries({
    i: ['me', 'my', 'mine', 'myself', 'we', 'us', 'our', 'ours'],
    you: [
      'your',
      'yours',
      'yourself',
      'she',
      'her',
      'hers',
      'herself',
      'he',
      'him',
      'his',
      'himself',
      'they',
      'them',
      'their',
      'theirs',
    ],
    be: ['is', 'are', 'am', 'was', 'were', 'been', 'being'],
    have: ['has', 'had', 'having'],
    do: ['does', 'did', 'doing', 'done'],
  }).flatMap(([is, all]) => all.map((one) => [one, is])),
)
const LIGHT = new Set([
  'i',
  'you',
  'be',
  'have',
  'do',
  'a',
  'an',
  'the',
  'and',
  'or',
  'but',
  'to',
  'of',
  'in',
  'on',
  'at',
  'it',
  'that',
  'this',
  'so',
  'for',
  'with',
  'not',
  'really',
  'just',
  'as',
  'if',
  'then',
])
/** "laughs", "laughed" and "laughing" are one word. */
const root = (word) => (word.length > 4 ? word.replace(/(?:ing|ed|es|s|e)$/u, '') : word)
export const wordsOf = (text) =>
  text
    .toLowerCase()
    .replaceAll(/[’']/gu, "'")
    .replaceAll(/n't\b/gu, ' not')
    .replaceAll(/'(?:s|m|re|ve|ll|d)\b/gu, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => root(SAME.get(word) ?? word))
const heavy = (text) => wordsOf(text).filter((word) => !LIGHT.has(word))

const ENOUGH = 0.7
/** Most of what counts in it was said in that line. */
export function isSaid(text, line) {
  const own = heavy(text)
  if (own.length < 2) return false
  const said = new Set(wordsOf(line))
  return own.filter((word) => said.has(word)).length / own.length >= ENOUGH
}

const MONTHS =
  /^(?:january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/iu
const NUMBERS = new Set(
  'two three four five six seven eight nine ten eleven twelve twenty thirty forty fifty hundred thousand'.split(' '),
)
/** Names, days and numbers in it that nobody said: what only they could know. */
export function unsaid(text, lines) {
  const said = new Set(lines.flatMap(wordsOf))
  const found = []
  for (const sentence of text.split(/(?<=[.!?:])\s+/u))
    for (const [at, word] of sentence.split(/\s+/u).entries()) {
      const bare = word.replaceAll(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').replace(/[’'].*$/u, '')
      const name = at > 0 && /^\p{Lu}\p{Ll}/u.test(bare)
      if (!bare || !(name || MONTHS.test(bare) || /\d/u.test(bare) || NUMBERS.has(bare.toLowerCase()))) continue
      if (!wordsOf(bare).every((one) => said.has(one))) found.push(bare)
    }
  return found
}

/** One paragraph as the page may show it. `turns` are the person's own lines, `{ id, text }`. */
export function settled({ id, parts, idea }, turns, facts = '') {
  const own = new Map(turns.map((turn) => [turn.id, turn.text]))
  const lines = [...own.values(), facts]
  const whole = parts.flatMap(({ t, from }) => {
    const text = t.replaceAll(/\s+/gu, ' ').trim()
    if (!text) return []
    // The line it names, or another where it is said after all.
    const is =
      own.has(from) && isSaid(text, own.get(from)) ? from : turns.findLast((turn) => isSaid(text, turn.text))?.id
    return [is ? { t: text, from: is } : { t: text }]
  })
  const said = whole.some((part) => part.from)
  const made = whole.filter((part) => !part.from).flatMap((part) => unsaid(part.t, lines))
  return { id, parts: whole, idea: made.length > 0 || (idea && !(said && whole.every((part) => part.from))) }
}
