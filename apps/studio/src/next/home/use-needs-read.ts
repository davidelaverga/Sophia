// The read of what needs the person, as a hook: one read through the injected function (the real one is `listNeeds`
// with the person's token), its ending as a ReadState, and the way out of a wait (stop, or try again).
import { useCallback, useEffect, useRef, useState } from 'react'
import { failedOf, readyOf } from './needs-read.ts'
import type { NeedsRead, ReadState } from './needs-read.ts'

export interface NeedsReading {
  state: ReadState
  retry: () => void
  stop: () => void
}

export function useNeedsRead(read: (signal: AbortSignal) => Promise<NeedsRead>): NeedsReading {
  const [state, setState] = useState<ReadState>({ kind: 'loading' })
  const [round, setRound] = useState(0)
  const stopped = useRef<AbortController | null>(null)
  useEffect(() => {
    const control = new AbortController()
    stopped.current = control
    void read(control.signal).then(
      (list) => {
        if (!control.signal.aborted) setState(readyOf(list, Date.now()))
      },
      (error: unknown) => {
        if (!control.signal.aborted) setState(failedOf(error))
      },
    )
    return () => control.abort()
  }, [read, round])
  const retry = useCallback(() => {
    setState({ kind: 'loading' })
    setRound((n) => n + 1)
  }, [])
  const stop = useCallback(() => {
    stopped.current?.abort()
    setState({ kind: 'stopped' })
  }, [])
  return { state, retry, stop }
}
