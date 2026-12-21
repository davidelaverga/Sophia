// The person's corrections to Home's order (GUARANTEES.md 11): pin, "not this" and a move. Each takes effect at once,
// wins over any decision and is kept for the account in the browser, as ids only (a kind and a record id, never a word of
// a card). Pure reducers, and a small store over anything shaped like localStorage.
import { NO_CORRECTIONS, consistent } from '../decide/guarantees.ts'
import type { Before, Corrections } from '../decide/guarantees.ts'

export type { Corrections } from '../decide/guarantees.ts'

/** The most pins and cards set aside kept, and the most words of a move (one move may take several). */
export const KEPT = 60
export const KEPT_WORDS = 240
const MAX_ID = 200

export const correctionsKey = (account: string): string => `sophia.next.home.corrections:${account}`
export const visitKey = (account: string): string => `sophia.next.home.visit:${account}`

const without = (ids: readonly string[], id: string): string[] => ids.filter((other) => other !== id)

export const pin = (c: Corrections, id: string): Corrections => ({
  ...c,
  pinned: [...without(c.pinned, id), id],
  aside: without(c.aside, id),
})
export const unpin = (c: Corrections, id: string): Corrections => ({ ...c, pinned: without(c.pinned, id) })
/** "Not this": out of the front, into "Everything waiting". A pin on it goes with it. */
export const setAside = (c: Corrections, id: string): Corrections => ({
  ...c,
  aside: [...without(c.aside, id), id],
  pinned: without(c.pinned, id),
})
export const bringBack = (c: Corrections, id: string): Corrections => ({ ...c, aside: without(c.aside, id) })
/** "Not this" undone: the card is back, and so is its pin if it had one, in its place among the pins (`pinned` then). */
export const undoAside = (c: Corrections, id: string, pinned: readonly string[]): Corrections => ({
  ...bringBack(c, id),
  pinned: [...pinned.filter((p) => p === id || c.pinned.includes(p)), ...c.pinned.filter((p) => !pinned.includes(p))],
})

/** The words of one move by `id`, the newest: earlier ones they contradict are withdrawn. */
const say = (c: Corrections, id: string, words: readonly Before[]): Corrections => {
  const older = c.before.filter(([a, b]) => !words.some((w) => w[0] === a && w[1] === b))
  return { ...c, before: consistent([...older, ...words]), moved: [...without(c.moved, id), id] }
}

/** `id` now stands before `other`. */
export const moveBefore = (c: Corrections, id: string, other: string): Corrections =>
  id === other ? c : say(c, id, [[id, other]])

const cut = <T>(list: readonly T[], most: number, here: (one: T) => boolean): readonly T[] =>
  list.length <= most ? list : [...list.filter((x) => !here(x)), ...list.filter(here)].slice(-most)

/** Keeps the newest of each, those still on Home first: what is gone is forgotten before anything a person can see. */
export function trimmed(c: Corrections, live: ReadonlySet<string>): Corrections {
  const before = cut(c.before, KEPT_WORDS, ([a, b]) => live.has(a) && live.has(b))
  const named = new Set(before.flat())
  return {
    pinned: cut(c.pinned, KEPT, (id) => live.has(id)),
    aside: cut(c.aside, KEPT, (id) => live.has(id)),
    before,
    moved: c.moved.filter((id) => named.has(id)),
  }
}

const swapped = (ids: readonly string[], a: string, b: string): string[] =>
  ids.map((id) => (id === a ? b : id === b ? a : id))

/**
 * `id` takes `target`'s place among the cards a person can move (`movable`, in the order shown), with one word for
 * each card it passes, so the same order comes out again on the next visit. Two pinned cards trade places among the pins; a pinned card and one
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
  const words =
    to < from
      ? movable.slice(to, from).map((other): Before => [id, other])
      : movable.slice(from + 1, to + 1).map((other): Before => [other, id])
  return say(c, id, words)
}

/** One place earlier (-1) or later (+1) among the cards a person can move. At either end nothing changes. */
export function step(c: Corrections, movable: readonly string[], id: string, by: -1 | 1): Corrections {
  const other = movable[movable.indexOf(id) + by]
  return movable.includes(id) && other !== undefined ? moveTo(c, movable, id, other) : c
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_ID
const idsOf = (v: unknown, most = KEPT): string[] => (Array.isArray(v) ? [...new Set(v.filter(isId))].slice(-most) : [])

/** What was kept, read back strictly: anything that is not a list of ids is nothing. */
export function parseCorrections(raw: string | null): Corrections {
  try {
    const value: unknown = raw === null ? null : JSON.parse(raw)
    if (!isRecord(value)) return NO_CORRECTIONS
    const { pinned, aside, before, moved } = value
    const pairs = Array.isArray(before)
      ? before.flatMap((p: unknown) => (Array.isArray(p) && isId(p[0]) && isId(p[1]) ? [[p[0], p[1]] as const] : []))
      : []
    const words = consistent(pairs.slice(-KEPT_WORDS))
    return { pinned: idsOf(pinned), aside: idsOf(aside), before: words, moved: idsOf(moved, KEPT_WORDS) }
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
  /** Whether the store took it. */
  write: (key: string, value: string) => boolean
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
      return true
    } catch {
      return false
    }
  },
})

/**
 * One account's corrections over a store. Each change starts from what the store holds now, since another tab may have
 * corrected something; but once the store refuses one, this page goes on from its own, which holds for this page only.
 */
export function correctionsIn(kept: Kept, key: string) {
  let current = parseCorrections(kept.read(key))
  let refused = false
  return {
    now: (): Corrections => current,
    change: (next: (was: Corrections) => Corrections): Corrections => {
      const raw = refused ? null : kept.read(key)
      current = next(raw === null ? current : parseCorrections(raw))
      refused = !kept.write(key, JSON.stringify(current))
      return current
    },
  }
}
