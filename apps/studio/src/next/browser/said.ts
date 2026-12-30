// What is said aloud, or written to Sophia, about the pages themselves: to go back to one, to have them side by side, to close or put to sleep some of them. It is understood here,
// by the names they have, and done at once; what isn't about them is hers to answer. A voice that calls tools would call these. Pure.
import type { Stayed } from './rest.ts'

type Does =
  | 'goes'
  | 'side'
  | 'shuts'
  | 'sleeps'
  | 'finds'
  | 'zooms'
  | 'steps'
  | 'all'
  | 'says'
  | 'back'
  | 'keeps'
  | 'saves'
  | 'again'
  | 'begins'
export interface Said {
  does: Does
  /** Those that are meant. */
  ids: readonly string[]
  text: string
  by: number
}
const said = (does: Does, some: Partial<Said> = {}): Said => ({ ids: [], text: '', by: 0, ...some, does })
interface At {
  all: readonly Stayed[]
  here: string | null
}

const plain = (text: string): string =>
  text.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase().replaceAll('’', "'")
const IDLE = new Set(
  'the a an page pages tab tabs one ones my of for to in on and with that this about from please it'.split(' '),
)
const wordsOf = (text: string): readonly string[] =>
  plain(text)
    .split(/[^a-z0-9]+/u)
    .filter((word) => word.length > 1 && !IDLE.has(word))
    // One of them, or some.
    .map((word) => (word.length > 3 ? word.replace(/s$/u, '') : word))

/** Those that are named, by what they are called, where they are, or what they are for. */
export function named(text: string, all: readonly Stayed[]): readonly string[] {
  const words = wordsOf(text)
  const scored = all.map(({ id, title, is }) => {
    const [name, about] = [wordsOf(`${title} ${id}`), wordsOf(is.about)]
    return {
      id,
      hits:
        words.filter((word) => name.includes(word)).length * 2 + words.filter((word) => about.includes(word)).length,
    }
  })
  const most = Math.max(0, ...scored.map(({ hits }) => hits))
  return most === 0 ? [] : scored.filter(({ hits }) => hits === most).map(({ id }) => id)
}
const REST = /\b(?:others?|rest|everything else|all but|except|don'?t need|not using|aren'?t using)\b/u
/** Those that are meant to be closed, or put to sleep: some by their names, or all but the one that is seen and those that are named to stay. */
function meant(text: string, { all, here }: At): readonly string[] {
  if (!REST.test(text)) {
    if (/\b(?:all|everything)\b/u.test(text)) return all.map(({ id }) => id)
    const ids = named(text, all)
    return ids.length > 0 || !here ? ids : /\b(?:this|it)\b/u.test(text) ? [here] : []
  }
  const but = /\b(?:but|except)\b(.*)$/u.exec(text)?.[1] ?? ''
  const stay = new Set([here, ...(but === '' ? [] : named(but, all))])
  return all.filter(({ id }) => !stay.has(id)).map(({ id }) => id)
}
/** Two or more, each by its own name. */
function several(text: string, all: readonly Stayed[]): readonly string[] {
  const parts = text.split(/\band\b|,|\bwith\b|\bnext to\b|\bbeside\b/u)
  return [...new Set(parts.flatMap((part) => named(part, all).slice(0, 1)))]
}

type Rule = readonly [RegExp, (text: string, at: At, found: RegExpExecArray) => Said | null]
const some = (does: 'side' | 'shuts' | 'sleeps', ids: readonly string[]): Said | null =>
  ids.length === 0 ? null : said(does, { ids })
const RULES: readonly Rule[] = [
  [/\b(?:bring|open) (?:them|it|those|that) (?:back|again)\b|\breopen\b/u, () => said('back')],
  [/\b(?:what|which|how many)\b.*\b(?:open|using|asleep|memory)\b/u, () => said('says')],
  [/\b(?:show|see)\b.*\b(?:all|every)\b.*\b(?:pages?|tabs?|them)\b/u, () => said('all')],
  [
    /\bside by side\b|\bnext to each other\b/u,
    (text, { all }) => some('side', several(text.replace(/side by side/u, ''), all)),
  ],
  [/\b(?:sleep|rest them|pause)\b/u, (text, at) => some('sleeps', meant(text.replace(/\bto sleep\b/u, ''), at))],
  [/\b(?:close|shut)\b/u, (text, at) => some('shuts', meant(text, at))],
  [/\bfind (.+) (?:on|in) (?:this|the|it)\b/u, (_text, _at, found) => said('finds', { text: found[1] ?? '' })],
  [/\b(?:larger|bigger|zoom in)\b/u, () => said('zooms', { by: 1 })],
  [/\b(?:smaller|zoom out)\b/u, () => said('zooms', { by: -1 })],
  [/\bkeep this page\b/u, () => said('keeps')],
  [/\b(?:save|download)\b.*\b(?:page|pdf)\b/u, () => said('saves')],
  [/\b(?:reload|load it again|refresh)\b/u, () => said('again')],
  [/\bnew (?:page|tab)\b/u, () => said('begins')],
  [
    /\b(?:go|take me|bring me|switch|get) (?:back )?to\b|\bback to\b|\bshow me\b|\bopen\b/u,
    (text, { all }) => {
      const ids = named(text, all)
      return ids.length === 1 ? said('goes', { ids }) : null
    },
  ],
  [/^(?:please )?(?:go )?back$/u, () => said('steps', { by: -1 })],
]
/** What was meant; null where it isn't about the pages. */
export function saidOf(text: string, at: At): Said | null {
  const says = plain(text).replaceAll(/[.!?]+$/gu, '')
  for (const [is, means] of RULES) {
    const found = is.exec(says)
    const understood = found && means(says, at, found)
    if (understood) return understood
  }
  return null
}
