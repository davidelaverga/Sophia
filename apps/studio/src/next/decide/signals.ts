// What a decision may see (GUARANTEES.md 14 and 15): structured values only, about the visit and about each candidate.
// Kinds, minutes, counts and flags; never a title, a name or a word anyone wrote. Pure.
import type { Candidate } from '../home/candidates.ts'
import type { DecideInput } from './port.ts'

export type Device = 'phone' | 'desk'
export type PartOfDay = 'morning' | 'afternoon' | 'evening' | 'night'
export type QuotaLevel = 'plenty' | 'low' | 'out' | 'unknown'

/** The visit: where the person is and what is going on around the decision. */
export interface Visit {
  device: Device
  place: 'home' | 'room' | 'studio'
  /** The hour of the person's own day, 0 to 23. */
  hour: number
  inCall: boolean
  quota: QuotaLevel
}

/** The most candidates a decision is told about: twelve, seven signals each, beside the visit's five (port.ts). */
export const MAX_SIGNALLED = 12

export const partOfDay = (hour: number): PartOfDay =>
  hour >= 5 && hour < 12
    ? 'morning'
    : hour < 18 && hour >= 12
      ? 'afternoon'
      : hour >= 18 && hour < 23
        ? 'evening'
        : 'night'

/** Whole minutes from `now` to an ISO time (negative when past); null when there is none or it is not a time. */
function minutes(iso: string | null, now: number): number | null {
  if (iso === null) return null
  const at = Date.parse(iso)
  return Number.isNaN(at) ? null : Math.round((at - now) / 60_000)
}

const waited = (c: Candidate, now: number): number | null => {
  const m = minutes(c.signals.waitingSince, now)
  return m === null ? null : Math.max(0, -m)
}

/** The context for one question about these candidates, in the order they are offered: `c0` is the first choice. */
export function contextFor(visit: Visit, candidates: readonly Candidate[], now: number): DecideInput['context'] {
  const context: Record<string, string | number | boolean | null> = {
    'visit.device': visit.device,
    'visit.place': visit.place,
    'visit.part': partOfDay(visit.hour),
    'visit.inCall': visit.inCall,
    'visit.quota': visit.quota,
  }
  candidates.slice(0, MAX_SIGNALLED).forEach((c, i) => {
    const key = `c${String(i)}`
    context[`${key}.kind`] = c.kind
    context[`${key}.waitMin`] = waited(c, now)
    context[`${key}.expiresMin`] = minutes(c.signals.expiresAt, now)
    context[`${key}.blocks`] = c.signals.blocksOthers
    context[`${key}.mine`] = c.signals.mine
    context[`${key}.role`] = c.signals.role ?? null
    context[`${key}.live`] = c.signals.live ?? false
  })
  return context
}
