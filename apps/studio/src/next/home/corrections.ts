// The person's corrections to Home's order (GUARANTEES.md 11): pin, "not this" and a move. Each takes effect at once,
// wins over any decision and is kept for the account in the browser, as ids only (a kind and a record id, never a word of
// a card). Pure reducers, and a small store over anything shaped like localStorage.
import { NO_CORRECTIONS } from '../decide/guarantees.ts'
import type { Corrections } from '../decide/guarantees.ts'

export type { Corrections } from '../decide/guarantees.ts'

/** The most of each kind kept: the oldest go first. */
export const KEPT = 60
const MAX_ID = 200

export const correctionsKey = (account: string): string => `sophia.next.home.corrections:${account}`
export const visitKey = (account: string): string => `sophia.next.home.visit:${account}`

const without = (ids: readonly string[], id: string): string[] => ids.filter((other) => other !== id)
const latest = <T>(list: readonly T[]): T[] => list.slice(-KEPT)

export const pin = (c: Corrections, id: string): Corrections => ({
  ...c,
  pinned: latest([...without(c.pinned, id), id]),
  aside: without(c.aside, id),
})
export const unpin = (c: Corrections, id: string): Corrections => ({ ...c, pinned: without(c.pinned, id) })
/** "Not this": out of the front, into "Everything waiting". A pin on it goes with it. */
export const setAside = (c: Corrections, id: string): Corrections => ({
  ...c,
  aside: latest([...without(c.aside, id), id]),
  pinned: without(c.pinned, id),
})
export const bringBack = (c: Corrections, id: string): Corrections => ({ ...c, aside: without(c.aside, id) })

/** `id` now stands just before `other`. The opposite word, said earlier, is withdrawn. */
export function moveBefore(c: Corrections, id: string, other: string): Corrections {
  if (id === other) return c
  const kept = c.before.filter(([a, b]) => !(a === other && b === id) && !(a === id && b === other))
  return { ...c, before: latest([...kept, [id, other] as const]) }
}

const swapped = (ids: readonly string[], a: string, b: string): string[] =>
  ids.map((id) => (id === a ? b : id === b ? a : id))

/**
 * `id` takes `target`'s place among the cards a person can move (`movable`, in the order shown): one word for a move
 * earlier, one for each card passed on a move later. Two pinned cards trade places among the pins; a pinned card and one
 * that is not do not cross.
 */
export function moveTo(c: Corrections, movable: readonly string[], id: string, target: string): Corrections {
  const from = movable.indexOf(id)
  const to = movable.indexOf(target)
  if (from === -1 || to === -1 || from === to) return c
  const pins = [id, target].filter((one) => c.pinned.includes(one)).length
  if (pins === 1) return c
  if (pins === 2) {
    const passed = to < from ? movable.slice(to, from).toReversed() : movable.slice(from + 1, to + 1)
    return { ...c, pinned: passed.reduce((ids, other) => swapped(ids, id, other), [...c.pinned]) }
  }
  if (to < from) return moveBefore(c, id, target)
  return movable.slice(from + 1, to + 1).reduce((acc, other) => moveBefore(acc, other, id), c)
}

/** One place earlier (-1) or later (+1) among the cards a person can move. At either end nothing changes. */
export function step(c: Corrections, movable: readonly string[], id: string, by: -1 | 1): Corrections {
  const other = movable[movable.indexOf(id) + by]
  return movable.includes(id) && other !== undefined ? moveTo(c, movable, id, other) : c
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_ID
const idsOf = (v: unknown): string[] => (Array.isArray(v) ? latest([...new Set(v.filter(isId))]) : [])

/** What was kept, read back strictly: anything that is not a list of ids is nothing. */
export function parseCorrections(raw: string | null): Corrections {
  try {
    const value: unknown = raw === null ? null : JSON.parse(raw)
    if (!isRecord(value)) return NO_CORRECTIONS
    const { pinned, aside, before } = value
    const pairs = Array.isArray(before)
      ? before.flatMap((p: unknown) => (Array.isArray(p) && isId(p[0]) && isId(p[1]) ? [[p[0], p[1]] as const] : []))
      : []
    return { pinned: idsOf(pinned), aside: idsOf(aside), before: latest(pairs) }
  } catch {
    return NO_CORRECTIONS
  }
}

export const parseVisit = (raw: string | null): string[] | null => {
  try {
    const value: unknown = raw === null ? null : JSON.parse(raw)
    return Array.isArray(value) ? value.filter(isId).slice(0, KEPT) : null
  } catch {
    return null
  }
}

/** Strings in, strings out: a browser's localStorage, or a test's map. A store that refuses keeps nothing. */
export interface Kept {
  read: (key: string) => string | null
  write: (key: string, value: string) => void
}

export const keptIn = (storage: Pick<Storage, 'getItem' | 'setItem'>): Kept => ({
  read: (key) => {
    try {
      return storage.getItem(key)
    } catch {
      return null
    }
  },
  write: (key, value) => {
    try {
      storage.setItem(key, value)
    } catch {
      // A browser that will not keep it: the correction holds for this page only.
    }
  },
})
