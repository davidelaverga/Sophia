// The state machine of Home's read of what needs the person, pure (the hook, use-needs-read.ts, only starts reads and
// dispatches what happens). One read at a time answers: each read has an id, and an answer for any other id is ignored,
// so a late answer never overwrites a newer state. The first read (and a retry) shows loading, then slow; a re-read in
// the background keeps what is on screen, with no loading and no slow note; a failed re-read keeps the cards and says
// the refresh failed, unless the service closed the door (401, 403): then nothing read before is the person's to see.
// "Stop waiting" is the person's choice and nothing that follows overwrites it but their own Try again.
import { clockSkew } from '../../api/needs.ts'
import { failedOf, readyOf } from './needs-read.ts'
import type { NeedsRead, ReadState } from './needs-read.ts'

export interface Machine {
  state: ReadState
  /** The id of the one read whose answer counts; null when none does (stopped, or unmounted). */
  latest: number | null
  /** A re-read is out and the cards stay (state is ready or failed); false for the first read and while none is out. */
  background: boolean
  /** The service's clock minus the browser's, at the last answer: the clock tick moves `now` on by it. */
  skew: number
  /** The last re-read failed: the cards are those read before it. */
  refreshFailed: boolean
}

export type Action =
  | { type: 'first'; id: number }
  | { type: 'again'; id: number }
  | { type: 'slow' }
  | { type: 'stop' }
  | { type: 'answered'; id: number; list: NeedsRead; receivedAt: number }
  | { type: 'failed'; id: number; error: unknown }
  | { type: 'tick'; at: number }
  | { type: 'unmount' }

export const INITIAL: Machine = {
  state: { kind: 'loading' },
  latest: null,
  background: false,
  skew: 0,
  refreshFailed: false,
}

/** Whether a read in the background may start from this state: not while the first read waits, not after Stop waiting. */
export const mayReread = (m: Machine): boolean =>
  m.latest !== null && !m.background && (m.state.kind === 'ready' || m.state.kind === 'failed')

/** Whether a read that is out may be restarted (a renewed token): not after Stop waiting, nor behind a closed door. */
export const restartable = (m: Machine): boolean => m.state.kind !== 'stopped' && m.state.kind !== 'refused'

const waiting = (m: Machine): boolean => m.state.kind === 'loading' || m.state.kind === 'slow'

function answered(m: Machine, list: NeedsRead, receivedAt: number): Machine {
  return {
    state: readyOf(list, receivedAt),
    latest: m.latest,
    background: false,
    skew: clockSkew(list.readAt, receivedAt),
    refreshFailed: false,
  }
}

function failed(m: Machine, error: unknown): Machine {
  const next = failedOf(error)
  // A transient failure of a re-read keeps what was read before; a closed door, or a failure with nothing read, does not.
  if (m.state.kind === 'ready' && next.kind === 'failed') return { ...m, background: false, refreshFailed: true }
  return { ...m, state: next, background: false, refreshFailed: false }
}

/** The two starts of a read: the first (or Try again), and a re-read (or the same read restarted under a renewed token). */
function started(m: Machine, action: Extract<Action, { type: 'first' | 'again' }>): Machine {
  if (action.type === 'first') {
    return { ...m, state: { kind: 'loading' }, latest: action.id, background: false, refreshFailed: false }
  }
  // The wait (or the stop, or the closed door) it finds stays as it is.
  if (m.state.kind === 'stopped' || m.state.kind === 'refused') return m
  return { ...m, latest: action.id, background: !waiting(m) }
}

/** The clock: deadline words and the expired split follow it, never backwards. */
const clocked = (m: Machine, at: number): Machine =>
  m.state.kind === 'ready' ? { ...m, state: { ...m.state, now: Math.max(m.state.now, at + m.skew) } } : m

/** Slow (the first read has waited) and Stop waiting (the person's choice): only a wait can be either. */
function interrupted(m: Machine, action: Extract<Action, { type: 'slow' | 'stop' }>): Machine {
  if (action.type === 'slow') return m.state.kind === 'loading' ? { ...m, state: { kind: 'slow' } } : m
  return waiting(m) ? { ...m, state: { kind: 'stopped' }, latest: null, background: false } : m
}

/** A read ended: only the latest read's end counts. */
function ended(m: Machine, action: Extract<Action, { type: 'answered' | 'failed' }>): Machine {
  if (action.id !== m.latest) return m
  return action.type === 'answered' ? answered(m, action.list, action.receivedAt) : failed(m, action.error)
}

export function step(m: Machine, action: Action): Machine {
  switch (action.type) {
    case 'first':
    case 'again':
      return started(m, action)
    case 'slow':
    case 'stop':
      return interrupted(m, action)
    case 'answered':
    case 'failed':
      return ended(m, action)
    case 'tick':
      return clocked(m, action.at)
    case 'unmount':
    default:
      // Unmounted: nothing answers any more.
      return { ...m, latest: null, background: false }
  }
}
