// When Home is the pilot's (PilotHome.tsx), while Home is the only part of it there is (docs/plans/pilot-into-main.md). Pure.
import { lockedBy, type Lock } from '../features/personal/lock.ts'
import type { Place } from './route.ts'

export interface Now {
  place: Place
  /** A call goes on in some project: the way back to it is on today's Home. */
  inCall: boolean
  /** Personal is shut, or hidden while a screen is shared: it is opened again from today's Home. */
  lock: Lock
  /** One of today's sheets is, or was, over Home since one came to it. */
  sheet: boolean
}

export const isPilots = ({ place, inCall, lock, sheet }: Now): boolean =>
  place === 'home' && !inCall && !sheet && lockedBy(lock) === null
