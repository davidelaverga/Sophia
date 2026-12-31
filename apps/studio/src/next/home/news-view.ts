// What Home says about itself as it changes, under her light: nothing that moves on Home moves without a word. Pure.
// A re-read that failed (with the way to read again), what arrived since the last read, and what stepped back from the
// front to "Everything waiting" (a deadline passed, or an arrival took its place). Most of the time there is nothing to
// say, and then nothing is shown.
import { LOADING, newWords, REFRESH_FAILED, TRY_AGAIN, WAITING_LABEL } from './home-view.ts'

/** "1 thing moved to Everything waiting." Proposed copy, to be approved. */
export const movedWords = (count: number): string =>
  count === 1 ? `1 thing moved to ${WAITING_LABEL}.` : `${count} things moved to ${WAITING_LABEL}.`

/**
 * The cards that stepped back: they stood in front (`before`) and now wait. One that left Home altogether (marked seen,
 * let go, answered elsewhere) did not step back, and is not counted.
 */
export const steppedBack = (before: readonly string[], waiting: readonly string[]): string[] =>
  before.filter((id) => waiting.includes(id))

export interface NewsItem {
  kind: 'stale' | 'reading' | 'arrived' | 'moved'
  words: string
  /** The press beside the words, when there is one. */
  press: string | null
}

export interface NewsInput {
  /** The last re-read failed: the cards are those read before it. */
  refreshFailed: boolean
  /** A re-read is out now. */
  rereading: boolean
  arrived: number
  moved: number
}

/**
 * What to say, most pressing first. A failed re-read is said until one succeeds, with Try again; while that read is out
 * the line says so in its place, so the press is answered at once. Arrivals and moves are said while they hold.
 */
export function newsOf({ refreshFailed, rereading, arrived, moved }: NewsInput): NewsItem[] {
  const items: NewsItem[] = []
  if (refreshFailed) {
    items.push(
      rereading
        ? { kind: 'reading', words: LOADING, press: null }
        : { kind: 'stale', words: REFRESH_FAILED, press: TRY_AGAIN },
    )
  }
  if (arrived > 0) items.push({ kind: 'arrived', words: newWords(arrived), press: null })
  if (moved > 0) items.push({ kind: 'moved', words: movedWords(moved), press: null })
  return items
}
