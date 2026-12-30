// What was said in the person's own space, in the order it was: what is served, and what was said aloud or answered by a press; and which
// of it is now. Pure.
import type { Row } from '../../features/personal/conversation-view.ts'
import { nowOf } from '../../features/personal/face/now.ts'
import type { Live } from './store.ts'
import type { Who } from './types.ts'

export interface Entry {
  key: string
  kind: 'said' | 'day' | 'more'
  who: Who | null
  /** When it was said; what goes with something has its time. */
  at: number
  row: Row | null
  live: Live | null
  text: string
  now: boolean
}

const saidOf = (row: Row): { who: Who; text: string } | null => {
  if (row.kind === 'intro') return { who: 'sophia', text: row.text }
  return row.kind === 'turn' ? { who: row.author === 'person' ? 'you' : 'sophia', text: row.text } : null
}
const timeOf = (row: Row): number | null =>
  row.kind === 'turn' && row.turn ? Date.parse(row.turn.createdAt) : row.kind === 'turn' ? Date.now() : null

/** She writes no row of her own while she is at it: that is said by her name. */
const isSeen = (row: Row) => row.kind !== 'typing'

function served(rows: readonly Row[]): Entry[] {
  let at = 0
  return rows.filter(isSeen).map((row) => {
    at = timeOf(row) ?? at
    const said = saidOf(row)
    const kind = said ? 'said' : row.kind === 'day' ? 'day' : 'more'
    return { key: row.key, kind, who: said?.who ?? null, at, row, live: null, text: said?.text ?? '', now: false }
  })
}
const spoken = (live: Live): Entry => ({
  key: live.key,
  kind: 'said',
  who: live.who,
  at: live.at.getTime(),
  row: null,
  live,
  text: live.words.join(' '),
  now: false,
})

/** The last that was said, what it answers where she said it, and what goes with that. */
function marked(all: readonly Entry[], rows: readonly Row[]): readonly Entry[] {
  const last = all.findLastIndex((one) => one.kind === 'said')
  const is = all[last]
  if (!is) return all.map((one) => ({ ...one, now: one.kind !== 'day' }))
  // What is served has its own rule: a reply that failed belongs to what it was asked by.
  if (is.row) {
    const now = new Set(nowOf(rows).map((row) => row.key))
    const before = all[last - 1]
    return all.map((one) => ({
      ...one,
      now: now.has(one.key) || (one === before && one.live?.who === 'you' && is.who === 'sophia'),
    }))
  }
  const from = is.who === 'sophia' && all[last - 1]?.who === 'you' ? last - 1 : last
  return all.map((one, i) => ({ ...one, now: i >= from && one.kind !== 'day' }))
}

/** Something is opened to be looked at; and what had been said last by then. */
export interface Looked {
  open: string
  last: string | null
}
export const lastSaid = (entries: readonly Entry[]): Entry | undefined =>
  entries.findLast(({ kind }) => kind === 'said')
/**
 * What was said before that was opened isn't of it, unless it was said with it: it makes way until something else is said. Not while `goesOn`: a
 * talk, something asked, or an answer that is waited for.
 */
export function makesWay(entries: readonly Entry[], looked: Looked | null, goesOn: boolean): boolean {
  const last = lastSaid(entries)
  if (!looked || goesOn || (last?.key ?? null) !== looked.last) return false
  const live = last?.live
  return !live || (live.with !== looked.open && live.shown >= live.words.length)
}

/** What was heard here is served too, once it is written down: it is seen once, as it was heard. */
export const heardHere = (live: readonly Live[]): ReadonlySet<string> => new Set(live.flatMap(({ turn }) => turn ?? []))

export function entriesOf(rows: readonly Row[], live: readonly Live[]): readonly Entry[] {
  const heard = heardHere(live)
  const others = rows.filter((row) => row.kind !== 'turn' || !row.turn || !heard.has(row.turn.id))
  // In order as they are, and of one time what is served first.
  const all = [...served(others), ...live.map(spoken)].toSorted((a, b) => a.at - b.at)
  return marked(all, others)
}
