// What a service of results gives the page, and what the page tells it (docs/plans/results-from-a-service.md). It names no provider and no way for it to travel: whoever has
// a service writes one of these. What a record is, and what is told of it, is things/record.ts's.
import type { GoalEvent, GoalSeen } from '../goals.ts'
import type { Mends } from '../things/check.ts'
import type { Touched } from '../things/record.ts'

/** It can't be kept, now or later: `message` says why, in words that may be shown. */
export class Refused extends Error {}

/** A record, and the number of the change it was last another by: the service counts its changes, and a later one has a higher number. */
export interface Kept {
  record: unknown
  sequence: number
}
export interface Hears {
  /** Every record there is, as one joins and each time one joins again. */
  all: (records: readonly Kept[]) => void
  /** That one is new, or another than it was. */
  record: (is: Kept) => void
  gone: (id: string) => void
  /** How far each thing that was asked is. */
  goals: (goals: readonly GoalSeen[], events: readonly GoalEvent[]) => void
}
export interface Results {
  /** Until the service ends it, or it breaks off; it is begun again by whoever follows. */
  follows: (hears: Hears, signal: AbortSignal) => Promise<void>
  /**
   * Resolved once it is kept, with the number its record has now: what was said of that thing before is older than what one did. The same key is kept once, however often
   * it comes; `Refused` where it can't be.
   */
  tells: (is: Touched, key: string) => Promise<number>
  /** Left out where nobody checks or repairs anything. */
  mends?: (thing: string, version: number, what: Mends) => Promise<void>
}
