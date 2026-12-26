// What is now in the talk (docs/plans/personal-face-to-face.md): what was said last and what goes with it. Only what the rows say: nothing here is guessed. Pure.
import type { Row } from '../conversation-view.ts'

type Kind = Row['kind']
const HERS: ReadonlySet<Kind> = new Set<Kind>(['intro', 'typing'])
const isHers = (row: Row): boolean => HERS.has(row.kind) || (row.kind === 'turn' && row.author === 'sophia')
const isYours = (row: Row): boolean => row.kind === 'turn' && row.author === 'person'

/**
 * What was said last and, where she said it, what it answers; with all that goes with it: a reply that failed, a note she suggests, the
 * ways to begin. A day's name is of all that was said, and not of now.
 */
export function nowOf(rows: readonly Row[]): readonly Row[] {
  const last = rows.findLastIndex((row) => isHers(row) || isYours(row))
  const [is, before] = [rows[last], rows[last - 1]]
  if (!is) return rows
  const from = isHers(is) && before && isYours(before) ? last - 1 : last
  return rows.slice(from).filter((row) => row.kind !== 'day')
}

/** Whether there is more to the talk than that. */
export const hasMore = (rows: readonly Row[], now: readonly Row[]): boolean =>
  rows.filter((row) => row.kind !== 'day').length > now.length

/** «12 s»: from three on, for a moment isn't a wait; over an hour nothing true is known of it. */
export function waited(seconds: number): string {
  if (!(seconds >= 3 && seconds < 3600)) return ''
  return seconds < 60 ? `${String(Math.floor(seconds))} s` : `${String(Math.floor(seconds / 60))} min`
}
