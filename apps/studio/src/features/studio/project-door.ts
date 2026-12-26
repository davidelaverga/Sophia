// Whether the project can be shown, from how its snapshot answers. Pure, so the rules are unit-tested; the shell
// only renders the result.
import { isOrder, MAP } from '../../app/map.ts'
import { ApiError } from '../../api/client.ts'
import type { View } from '../../app/route.ts'
import type { Connection } from './feed-loop.ts'

/** Why the project cannot be shown: session ended (401), not a member (403), or it never loaded. */
export type Blocked = 'expired' | 'denied' | 'unreachable'

/** The API's own refusal: the session ended (401) or this person is not a member (403). */
export const closedDoor = (error: unknown) =>
  error instanceof ApiError && (error.status === 401 || error.status === 403)

/**
 * A closed door (401, 403) blocks the project whatever was on screen. A refresh that fails any other way blocks
 * only a project that never loaded: once it has, the last view stays with the room and its controls. A person in
 * the call must never be left with an open microphone behind a notice that has no mute and no leave.
 */
export function blockedBy(error: Error | null, loaded: boolean): Blocked | null {
  if (!error) return null
  if (error instanceof ApiError && error.status === 401) return 'expired'
  if (error instanceof ApiError && error.status === 403) return 'denied'
  return loaded ? null : 'unreachable'
}

/** The view on screen could not be refreshed: it stays, and the bar says it is reconnecting. */
export function isStale(error: Error | null, loaded: boolean): boolean {
  return !!error && loaded && !closedDoor(error)
}

/** What the bar says about the feed: nothing while blocked (the notice says why), Reconnecting while stale. */
export function shownConnection(connection: Connection, blocked: Blocked | null, stale: boolean): Connection | null {
  if (blocked) return null
  return stale ? 'reconnecting' : connection
}

/** How often a stale view asks again, until the snapshot answers. A closed door is not asked again. */
export const STALE_RETRY_MS = 5000
export function staleRetry(error: Error | null, loaded: boolean): number | false {
  return isStale(error, loaded) ? STALE_RETRY_MS : false
}

/**
 * Whether the work board Sophia serves is read (WBC-02): while Tasks (its boards) or Goals (each plan's progress,
 * docs/plans/goals-progress.md) or the Map (its tasks) is in view and the project can be shown, and never where the page brings its own plans
 * (a fixture). No other view reads it.
 */
export function readsServedBoard(view: View, blocked: Blocked | null, ownPlans: boolean, searching = false): boolean {
  // The project's search reads it too, from any view: it finds tasks by their words (search-goals.md).
  // So does every section that is drawn on the project's canvas (app/map.ts): its pieces are the same in all of them.
  const reads = view === 'work' || view === 'goals' || view === 'map' || (MAP && isOrder(view))
  return (reads || searching) && !blocked && !ownPlans
}

/** What the No access notice adds when a call here ended with the removal (removed-and-stopped-said.md). */
export const REMOVED_MID_CALL = 'Your call here ended when you were removed from the project.'

/**
 * Whether a door closed as `denied` ended a call here, read as it closes, before the shell leaves the call: one on
 * (live, reconnecting or trying back in), or one the server had just taken this person out of (`takenOut`), as the
 * API's removal does when its LiveKit word comes before the snapshot's refusal. Any other door says nothing of a call,
 * nor one this person shut themselves with Leave project in another tab of this browser (`left`, call-tabs.ts).
 */
export const callEndedByRemoval = (
  blocked: Blocked | null,
  call: { on: boolean; takenOut: boolean; left: boolean },
): boolean => blocked === 'denied' && !call.left && (call.on || call.takenOut)
