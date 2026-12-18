// How a read of what needs the person ends, as Home's states (pure). A closed door (401, 403) is its own state: it is
// never shown as an empty Home. The door is told apart by `closedDoor`, the same test the project's own door uses.
import { clockSkew } from '../../api/needs.ts'
import { ApiError } from '../../api/client.ts'
import { closedDoor } from '../../features/studio/project-door.ts'
import type { NeedFacts } from './to-candidates.ts'

/** What a read gives: the needs (kinds left open) and the service's clock. */
export interface NeedsRead {
  needs: readonly NeedFacts[]
  readAt: string
}

export type ReadState =
  | { kind: 'loading' }
  /** The read has gone on past six seconds (`useSlow` says so; a story can give it directly). */
  | { kind: 'slow' }
  | { kind: 'refused'; status: 401 | 403 }
  | { kind: 'failed' }
  /** The person stopped waiting; nothing was changed. */
  | { kind: 'stopped' }
  | { kind: 'ready'; needs: readonly NeedFacts[]; now: number }

/** The state a finished read leaves: the needs on the service's clock, or why there are none. */
export function readyOf(list: NeedsRead, receivedAt: number): ReadState {
  return { kind: 'ready', needs: list.needs, now: receivedAt + clockSkew(list.readAt, receivedAt) }
}

/** The state a failed read leaves. */
export function failedOf(error: unknown): ReadState {
  if (error instanceof ApiError && closedDoor(error) && (error.status === 401 || error.status === 403))
    return { kind: 'refused', status: error.status }
  return { kind: 'failed' }
}

/** How the projects read stands: not answered yet, failed with nothing read before, or answered (a list, possibly empty). */
export type ProjectsRead = 'pending' | 'failed' | 'answered'

/**
 * What Home shows from both reads. Home is not `ready` until the needs AND the projects have answered: a need's project
 * is found in the projects list, so a need read first must wait, not be dropped as "who can see it is not known". A
 * projects read that failed is a failed read with Try again, never a dropped note. Any other state of the needs read
 * (loading, slow, stopped, refused, failed) is what it was: the person is told that one first.
 */
export function combineReads(needs: ReadState, projects: ProjectsRead): ReadState {
  if (needs.kind !== 'ready' || projects === 'answered') return needs
  return projects === 'failed' ? { kind: 'failed' } : { kind: 'loading' }
}
