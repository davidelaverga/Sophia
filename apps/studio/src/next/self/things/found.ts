// What was found on the web to choose from (live/options.mjs), as a record has it (record.ts): each of the rows is a question, what wasn't found stays seen as that, and each
// says the page it is from. Pure, and with nothing of the browser in it: a service may use it as it is.
import type { OptionsIs } from './record.ts'

export interface FoundOne {
  id: string
  name: string
  town: string
  /** Where something takes place; empty for whatever is a place itself. */
  venue: string
  what: string
  /** What each of the rows says of it; empty where nothing was found. */
  facts: readonly string[]
  best: string
  but: string
  source: string
  picture: string
}
export interface Found {
  title: string
  rows: readonly string[]
  options: readonly FoundOne[]
  /** One that was looked up because they asked of it, and not found to choose from. */
  isAnswer?: boolean
}
export const plain = (name: string): string =>
  name
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
/** Where it is, as a map finds it. */
export const whereOf = ({ venue, town }: Pick<FoundOne, 'venue' | 'town'>): string =>
  [venue, town].filter(Boolean).join(', ')
const orNull = (is: string): string | null => (is === '' ? null : is)
/** What is said of it by its name: an answer is that, and of some to choose from what sets it apart; and where it takes place. */
const saidOf = (o: FoundOne, isAnswer: boolean): string | null =>
  orNull(
    [(isAnswer ? '' : o.best) || o.what, o.venue === '' ? '' : `At ${whereOf(o)}.`]
      .filter(Boolean)
      .map((one, i, all) => (i < all.length - 1 ? `${one.replace(/\.$/u, '')}.` : one))
      .join(' '),
  )
/** As the sheet has it, and as a service keeps it. */
export const foundAs = ({ title, rows, options, isAnswer = false }: Found): OptionsIs => ({
  title,
  asks: rows,
  options: options.map((o) => ({
    id: o.id,
    // An answer has its name over it already.
    name: isAnswer && plain(o.name) === plain(title) ? '' : o.name,
    says: rows.map((_, i) => orNull(o.facts[i] ?? '')),
    best: saidOf(o, isAnswer),
    but: orNull(o.but),
    picture: orNull(o.picture),
    source: o.source === '' ? null : { id: null, name: o.name, url: o.source, at: null },
  })),
  from: null,
  taken: null,
})
