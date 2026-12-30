// "Why this" (GUARANTEES.md 12): one line saying why a card stands where it does, built from the same signals a decision
// sees and from the person's own corrections. Never from a title, a name or a message. Pure.
import { isHard } from '../decide/rules.ts'
import type { Candidate, CandidateKind } from './candidates.ts'

export interface Marks {
  pinned: boolean
  /** The person's own reordering placed it. */
  moved: boolean
  /** It arrived since the last read. */
  fresh: boolean
  /** A decision put it somewhere the default would not have. */
  suggested: boolean
}

const MINUTE = 60_000

/** "12 min", "3 h", "2 d": a span in the largest whole unit, at least a minute. */
export function span(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / MINUTE))
  if (minutes < 60) return `${String(minutes)} min`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${String(hours)} h` : `${String(Math.round(hours / 24))} d`
}

const time = (iso: string | null): number | null => {
  const at = iso === null ? Number.NaN : Date.parse(iso)
  return Number.isNaN(at) ? null : at
}

const KIND_WORDS: Readonly<Record<CandidateKind, string>> = {
  guest: 'Someone is waiting to be let in',
  permission: 'A permission is waiting on you',
  decision: 'A decision is waiting on you',
  'version-ready': 'A new version is ready to look at',
  'approval-wanted': 'Your approval is wanted',
  mention: 'You were mentioned',
  reply: 'A reply came in for you',
  'build-stage': 'A Build moved on',
  'room-live': 'People are in this room now',
  other: 'Something is waiting on you',
}

/** What the kind and its waiting time say on their own. */
export function plainWhy(c: Candidate, now: number): string {
  const since = time(c.signals.waitingSince)
  const waited = since !== null && now > since ? `, for ${span(now - since)}` : ''
  return `${KIND_WORDS[c.kind]}${waited}.`
}

/** Why it is kept in front by a hard rule, or null when no hard rule holds it. */
export function hardWhy(c: Candidate, now: number): string | null {
  if (!isHard(c, now)) return null
  const at = time(c.signals.expiresAt)
  if (at !== null && at - now <= 60 * MINUTE)
    return at > now ? `Expires in ${span(at - now)}: kept in front.` : 'Its deadline is passing: kept in front.'
  return 'Other people are waiting on this: kept in front.'
}

export const PINNED_WHY = 'You pinned this.'
export const MOVED_WHY = 'You arranged this here.'
export const FRESH_WHY = 'New since you last looked.'
export const SUGGESTED_WHY = 'Suggested for now.'

/** The one line: the person's own word first, then a hard rule, then what is new, then the kind. */
export function whyThis(c: Candidate, now: number, marks: Marks): string {
  if (marks.pinned) return PINNED_WHY
  const hard = hardWhy(c, now)
  if (hard !== null) return hard
  if (marks.moved) return MOVED_WHY
  if (marks.fresh) return `${FRESH_WHY} ${plainWhy(c, now)}`
  return marks.suggested ? `${SUGGESTED_WHY} ${plainWhy(c, now)}` : plainWhy(c, now)
}
