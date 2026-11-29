// What needs you on Home (docs/plans/home-needs-you.md): one list over the places a person would otherwise visit to
// learn nothing is waiting. No API serves it yet: the Studio shows it behind the vision flag, on fixture data.
import { about, lasted } from '../../app/time-words.ts'

export type NeedKind = 'decision' | 'permission' | 'review' | 'guest' | 'reply' | 'mention'

export interface Need {
  id: string
  kind: NeedKind
  /** What it is about: the decision's question, what the agent asks to do, the report, the guest, Sophia's words. */
  title: string
  /** The project it is in; null for Sophia's own reply. */
  project: string | null
  /** When it stops waiting (a decision, a permission), or null. */
  expiresAt: string | null
  /** A word on it when nothing expires: who asks, how long a guest has waited. */
  detail: string | null
  /** A guest's knock (the need's `at`): Home says the wait from it on its own clock, as it says expiries (guestWaited). */
  since?: string | null
}

/** The row's one action, for screen readers and touch. */
export const NEED_WORDS: Readonly<Record<NeedKind, string>> = {
  decision: 'Decide',
  permission: 'Allow or refuse',
  review: 'Review',
  guest: 'Let in',
  reply: 'Read',
  mention: 'Read',
}

const HOUR = 3_600_000
const expiry = (need: Need) => (need.expiresAt ? new Date(need.expiresAt).getTime() : null)

/** The needs in the order of their urgency: the expiring ones first, soonest first; then the rest as given. */
export function needsOrder(needs: readonly Need[]): Need[] {
  const timed = needs.filter((n) => expiry(n) !== null).toSorted((a, b) => (expiry(a) ?? 0) - (expiry(b) ?? 0))
  return [...timed, ...needs.filter((n) => expiry(n) === null)]
}

/**
 * "in 20 min", "in 2 h", "in 3 days": how long until a moment, from now, as the Studio says every span (time-words);
 * under a minute "in a moment", as `inTime` says it, never a clamped "1 min" (Codex on #237).
 */
export const untilWords = (at: number, now: number): string =>
  at - now < 60_000 ? 'in a moment' : `in ${about(at - now)}`

/**
 * How long a guest has waited, as the room's door says it (LobbyPanel's waitedFor; guest-wait-one-word.md): «Just now»
 * under a minute, then «Waiting 2 min». The service clamps its own words to «Waiting 1 min» from the first second, so
 * Home and the door told one guest's wait two ways. Read on Home's clock (the service's, through its skew), as Home
 * reads an expiry. A time that isn't one says nothing (the service's words stand).
 */
export function guestWaited(since: string, now: number): string | null {
  const waited = now - Date.parse(since)
  if (Number.isNaN(waited)) return null
  return waited < 60_000 ? 'Just now' : `Waiting ${lasted(waited)}`
}

export type NeedTone = 'soon' | 'late' | 'quiet'

const toneOf = (left: number | null): NeedTone => {
  if (left === null) return 'quiet'
  if (left <= 0) return 'late'
  return left <= HOUR ? 'soon' : 'quiet'
}

/** A need's note under its title: where it is, and when it stops waiting (or its detail); its tone says how urgent. */
export function needNote(need: Need, now: Date): { text: string; tone: NeedTone } {
  const at = expiry(need)
  const left = at === null ? null : at - now.getTime()
  const waited = need.kind === 'guest' && need.since ? guestWaited(need.since, now.getTime()) : null
  const when =
    at === null || left === null
      ? (waited ?? need.detail)
      : left <= 0
        ? 'expired'
        : `expires ${untilWords(at, now.getTime())}`
  return { text: [need.project, when].filter((p) => p !== null && p !== '').join(' · '), tone: toneOf(left) }
}

/** "3 things need you"; "Nothing needs you right now" when none. */
/** In Needs you's place while the personal padlock is shut: nothing is read then (lock-says-why.md). */
export const NEEDS_LOCKED = 'Locked with your personal space.'

export const needsLabel = (count: number) => {
  if (count === 0) return 'Nothing needs you right now'
  return count === 1 ? '1 thing needs you' : `${String(count)} things need you`
}
