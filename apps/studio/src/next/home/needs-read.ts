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
