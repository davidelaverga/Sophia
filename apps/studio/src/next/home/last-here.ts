// When the person was last on their Home, on this device, and what came since (docs/plans/one-moment.md). Said only after hours
// away: whoever comes back in a while is told how much is new, and where to begin. New words, to be approved.
import { clock, dayInSentence, sameDay } from '../../app/time-words.ts'

const KEY = 'sophia.home.last.v1.'
/** Away for less than this is being here. */
export const AWAY = 4 * 3_600_000

type Store = Pick<Storage, 'getItem' | 'setItem'>
const store = (): Store | null => {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null
  } catch {
    return null
  }
}

/** When this page's visit began, each account's: what is written from then on is of this visit. */
const before = new Map<string, number | null>()

export function lastHere(account: string, now: number, on = store()): number | null {
  const had = before.get(account)
  if (had !== undefined) return had
  let at = Number.NaN
  try {
    at = Date.parse(on?.getItem(KEY + account) ?? '')
  } catch {
    // Nothing is known of a visit before.
  }
  const last = now - at >= AWAY ? at : null
  before.set(account, last)
  return last
}

/** This device has never had them on their Home. */
export function neverHere(account: string, on = store()): boolean {
  try {
    return (on?.getItem(KEY + account) ?? null) === null
  } catch {
    return false
  }
}

export function hereNow(account: string, now: number, on = store()): void {
  try {
    on?.setItem(KEY + account, new Date(now).toISOString())
  } catch {
    // The next visit won't know of this one.
  }
}

/** «3 new things wait on you since yesterday. Start with this one.» `came`: when each of what waits came. */
export function sinceWords(came: readonly string[], last: number | null, now: number): string | null {
  if (last === null) return null
  const fresh = came.filter((at) => Date.parse(at) > last).length
  if (fresh === 0) return null
  const from = new Date(last)
  const since = sameDay(from, new Date(now)) ? clock(from) : dayInSentence(from, now, { past: true })
  return `${String(fresh)} new ${fresh === 1 ? 'thing waits' : 'things wait'} on you since ${since}. Start with this one.`
}
