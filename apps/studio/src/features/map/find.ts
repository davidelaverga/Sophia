// The map's field (docs/plans/project-map.md): the words typed find what is on the map, by the same rule the project's
// search has (each word begins a word of it), leaving out the little words a question is made of. And whether the words
// are a question, which decides what Enter does first; the person sees which, and can take the other. Pure.
import { hasAll } from '../search/word-match.ts'
import { piecesOf, type Island, type Piece } from './map-model.ts'

/** The most the field's list shows, so that it never covers the map it is about. */
export const MOST_FOUND = 5

export interface Found {
  key: string
  island: Island
  /** The piece found; null when it is the goal itself. */
  piece: Piece | null
  title: string
  /** Where it is: its goal, or what the goal holds. */
  where: string
}

const LITTLE = new Set(
  'a an and are at be by can did do does for from had has have how i in into is it its me my of on or our should so than that the their them there these they this to was we were what when where which who why will with would you your about'.split(
    ' ',
  ),
)

/** The words that say what is looked for. */
export const telling = (query: string): string[] =>
  query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1 && !LITTLE.has(w))

const share = (text: string, words: readonly string[]) =>
  words.length === 0 ? 0 : words.filter((w) => hasAll(text, [w])).length / words.length

/** What the words find, the closest first, in the map's order among equals. At least half of the telling words. */
export function find(query: string, islands: readonly Island[]): Found[] {
  const words = telling(query)
  const all = islands.flatMap((island): (Found & { near: number })[] => [
    {
      key: island.id,
      island,
      piece: null,
      title: island.title,
      where: 'Goal',
      near: island.goal ? share(island.title, words) : 0,
    },
    ...piecesOf(island).map((piece) => ({
      key: piece.key,
      island,
      piece,
      title: piece.title,
      where: island.title,
      near: share(`${piece.title} ${piece.kind === 'task' ? (piece.doer ?? '') : ''}`, words),
    })),
  ])
  return all.filter((f) => f.near >= 0.5).toSorted((a, b) => b.near - a.near)
}

const ASKS =
  /^(how|what|why|when|who|which|where|should|can|could|is|are|does|do|did|will|find out|research|compare|look into)\b/iu

/** Words that ask something, by how they begin or end, once there are a few of them. */
export function asks(query: string): boolean {
  const words = query.trim().split(/\s+/u).filter(Boolean)
  return words.length >= 3 && (query.trim().endsWith('?') || ASKS.test(query.trim()))
}
