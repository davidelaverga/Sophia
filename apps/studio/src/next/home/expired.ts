// The person decided today: an item past its deadline leaves the main focus (never the lead, never beside it), stays in
// "Everything waiting" for a few days unless the person lets it go, then is not shown. Pure; "let it go" is a quiet
// per-browser choice kept through a small store a test can replace.
import type { Candidate } from './candidates.ts'

/** How long an expired item stays in "Everything waiting": 3 days after its deadline. */
export const EXPIRED_KEEP_MS = 3 * 24 * 3_600_000
export const LET_GO_KEY = 'sophia.next.home.letgo'
/** The key of one account's choices: another account on this browser never reads them. */
export const letGoKey = (account: string): string => `${LET_GO_KEY}.${account}`
const LET_GO_MAX = 200

export type Phase = 'active' | 'expired' | 'gone'

/** The deadline in ms; null for none, an unreadable one, or an `other` (unknown-kind) candidate: those never expire. */
function deadline(c: Candidate): number | null {
  if (c.kind === 'other' || c.signals.expiresAt === null) return null
  const at = Date.parse(c.signals.expiresAt)
  return Number.isNaN(at) ? null : at
}

export function phaseOf(c: Candidate, now: number, letGo: ReadonlySet<string>): Phase {
  const at = deadline(c)
  if (at === null || now <= at) return 'active'
  if (letGo.has(c.id) || now - at > EXPIRED_KEEP_MS) return 'gone'
  return 'expired'
}

export interface Phased {
  active: Candidate[]
  /** Expired, kept: most recently expired first. */
  expired: Candidate[]
  gone: Candidate[]
}

export function phase(candidates: readonly Candidate[], now: number, letGo: ReadonlySet<string>): Phased {
  const out: Phased = { active: [], expired: [], gone: [] }
  for (const c of candidates) out[phaseOf(c, now, letGo)].push(c)
  const at = (c: Candidate) => deadline(c) ?? 0
  out.expired.sort((a, b) => at(b) - at(a))
  return out
}

/** The store `letGo` is kept in: strings in, strings out. */
export interface LetGoStore {
  read: () => string | null
  write: (value: string) => void
}

/** The ids let go; a missing or unreadable value is none. */
export function readLetGo(store: LetGoStore): Set<string> {
  try {
    const raw = store.read()
    const value: unknown = raw === null ? [] : JSON.parse(raw)
    return new Set(Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [])
  } catch {
    return new Set()
  }
}

/** Lets one go: kept, newest last, no more than LET_GO_MAX. Returns the set now kept. */
export function keepLetGo(store: LetGoStore, id: string): Set<string> {
  const others = [...readLetGo(store)].filter((other) => other !== id)
  const kept = [...others, id].slice(-LET_GO_MAX)
  try {
    store.write(JSON.stringify(kept))
  } catch {
    // A browser that will not keep it: the choice holds for this page only (the caller keeps the returned set).
  }
  return new Set(kept)
}

/** The store over a browser's localStorage (or anything shaped like it). */
export const storeIn = (storage: Pick<Storage, 'getItem' | 'setItem'>, key = LET_GO_KEY): LetGoStore => ({
  read: () => storage.getItem(key),
  write: (value) => storage.setItem(key, value),
})
