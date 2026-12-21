// The read of what needs the person, as a hook: reads through the injected function (the real one is `listNeeds` with the
// person's token), then again every POLL_MS while the page is visible, as today's Home does. The state machine is
// needs-machine.ts; this only starts reads, aborts them, and tells the machine what happened.
import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import type { Dispatch } from 'react'
import { MINUTE, useNow } from '../../app/use-now.ts'
import { INITIAL, mayReread, restartable, step } from './needs-machine.ts'
import type { Action, Machine } from './needs-machine.ts'
import type { NeedsRead, ReadState } from './needs-read.ts'

/** The pace of today's Home (features/personal/useNeeds.ts). */
export const POLL_MS = 20_000
/** A first read that has waited this long says so. */
const SLOW_MS = 6000

export interface NeedsReading {
  state: ReadState
  /** The last re-read failed: the cards are those read before it. */
  refreshFailed: boolean
  /** A re-read is out now, behind the cards. */
  rereading: boolean
  /** Reads again behind the cards, now, where a re-read may start; the cards stay. */
  reread: () => void
  retry: () => void
  stop: () => void
}

type Read = (signal: AbortSignal) => Promise<NeedsRead>
type Kind = 'first' | 'again'

/** Starts reads one at a time (a new one aborts the one out) and tells the machine how each ended. */
function useRunner(read: Read, dispatch: Dispatch<Action>) {
  const out = useRef<AbortController | null>(null)
  const ids = useRef(0)
  const latest = useRef(read)
  useEffect(() => {
    latest.current = read
  }, [read])
  const run = useCallback(
    (kind: Kind) => {
      out.current?.abort()
      const control = new AbortController()
      out.current = control
      ids.current += 1
      const id = ids.current
      dispatch({ type: kind, id })
      latest.current(control.signal).then(
        (list) => dispatch({ type: 'answered', id, list, receivedAt: Date.now() }),
        (error: unknown) => {
          if (!control.signal.aborted) dispatch({ type: 'failed', id, error })
        },
      )
    },
    [dispatch],
  )
  const abort = useCallback(() => out.current?.abort(), [])
  return { run, abort }
}

/** The pace: the next re-read POLL_MS after the last one ended, only while the page is visible; shown again, it reads on. */
function usePace(idle: boolean, run: (kind: Kind) => void) {
  useEffect(() => {
    if (!idle) return undefined
    let timer: ReturnType<typeof setTimeout> | null = null
    const arm = () => {
      if (document.visibilityState === 'visible') timer = setTimeout(() => run('again'), POLL_MS)
    }
    const onVisible = () => {
      if (timer) clearTimeout(timer)
      timer = null
      arm()
    }
    arm()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      if (timer) clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [idle, run])
}

/** The first read on mount; a renewed token (a new `read`) restarts the read that is out, never the person's Stop. */
function useStart(machine: Machine, run: (kind: Kind) => void, read: Read, enabled: boolean) {
  const current = useRef(machine)
  const started = useRef(false)
  useEffect(() => {
    current.current = machine
  })
  useEffect(() => {
    if (!enabled) return
    if (!started.current) run('first')
    else if (restartable(current.current)) run('again')
    started.current = true
  }, [read, run, enabled])
}

/**
 * `enabled` false is a Home where needs are not served (today's gate, NEEDS_SHOWN): no request is made, and Home is the
 * quiet empty one.
 */
export function useNeedsRead(read: Read, enabled = true): NeedsReading {
  const [machine, dispatch] = useReducer(step, INITIAL)
  const { run, abort } = useRunner(read, dispatch)
  useStart(machine, run, read, enabled)
  useEffect(
    () => () => {
      abort()
      dispatch({ type: 'unmount' })
    },
    [abort],
  )
  const loading = enabled && machine.state.kind === 'loading'
  useEffect(() => {
    if (!loading) return undefined
    const timer = setTimeout(() => dispatch({ type: 'slow' }), SLOW_MS)
    return () => clearTimeout(timer)
  }, [loading])
  usePace(enabled && mayReread(machine), run)
  // The clock: deadline words and the expired split move once a minute.
  const clock = useNow(MINUTE)
  useEffect(() => {
    dispatch({ type: 'tick', at: clock })
  }, [clock])
  const quiet = useMemo<ReadState>(() => ({ kind: 'ready', needs: [], now: clock }), [clock])
  const retry = useCallback(() => run('first'), [run])
  const may = enabled && mayReread(machine)
  const reread = useCallback(() => {
    if (may) run('again')
  }, [may, run])
  const stop = useCallback(() => {
    abort()
    dispatch({ type: 'stop' })
  }, [abort])
  return {
    state: enabled ? machine.state : quiet,
    refreshFailed: enabled && machine.refreshFailed,
    rereading: enabled && machine.background,
    reread,
    retry,
    stop,
  }
}
