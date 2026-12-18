// The Build of one approval as it stands (VP-09): the record, read again whenever the run's events say something
// happened, and the events themselves, taken in order. After a gap the whole run is asked for before anything more is
// taken; until it answers the report stays where it was.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { lastSeq, NO_STREAM, rebased, reportOf, settled, taken, type RunSource, type Stream } from './report-view.ts'
import { readRecord, readRun, recordKey, type BuildAt } from './source.ts'

/** How often the run is asked for what is new, and the record read again where no events are served. */
export const RUN_PACE_MS = 1_500
const RECORD_PACE_MS = 20_000

export function useRecord(at: BuildAt | null) {
  return useQuery({
    queryKey: recordKey(at ?? { projectId: '', sessionId: '', approvalId: '' }),
    queryFn: ({ signal }) => (at ? readRecord(at, signal) : null),
    enabled: at !== null,
    retry: false,
    refetchInterval: (query) => (query.state.data?.export ? RECORD_PACE_MS : false),
  })
}

interface Run {
  stream: Stream
  /** Where the events came from: `live` where none are served and the record stands alone; null until that is known. */
  source: RunSource | null
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = window.setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      window.clearTimeout(timer)
      resolve()
    })
  })

interface Watch {
  at: BuildAt
  signal: AbortSignal
  onRun: (run: Run) => void
  onNews: () => void
  /** Nothing more can change: the reader stops after the look that found it so. */
  rest: () => boolean
}

/** One reader of the run: it takes what is next in line, asks for the whole run after a gap, and stops when unserved. */
async function follow({ at, signal, onRun, onNews, rest }: Watch): Promise<void> {
  let stream = NO_STREAM
  let known = false
  while (!signal.aborted) {
    try {
      const read = await readRun(at, lastSeq(stream), stream.gap, signal)
      // No events are served: the record stands alone, and it is the project's own.
      if (read === null) return onRun({ stream, source: 'live' })
      const next = stream.gap ? rebased(read.events) : taken(stream, read.events)
      if (next.events.length !== stream.events.length) onNews()
      stream = next
      known = true
      onRun({ stream, source: read.source })
    } catch {
      // Unread this time: what is shown stays, and the next look asks again. Unread from the first, the record alone.
      if (!known) onRun({ stream, source: 'live' })
    }
    if (rest()) return
    await pause(RUN_PACE_MS, signal)
  }
}

const QUIET: Run = { stream: NO_STREAM, source: null }

/** The run's events from the handoff on, and a fresh read of the record at each one; it rests once all is settled. */
export function useRun(at: BuildAt | null, watching: boolean, settledNow: boolean): Run {
  const client = useQueryClient()
  const [run, setRun] = useState<Run>(QUIET)
  const rest = useRef(settledNow)
  useEffect(() => {
    rest.current = settledNow
  })
  const { projectId, sessionId, approvalId, token } = at ?? { projectId: '', sessionId: '', approvalId: '', token: '' }
  useEffect(() => {
    if (!watching || approvalId === '') return undefined
    const stop = new AbortController()
    const where = { projectId, sessionId, approvalId, token }
    void follow({
      at: where,
      signal: stop.signal,
      onRun: setRun,
      onNews: () => void client.invalidateQueries({ queryKey: recordKey(where), exact: true }),
      rest: () => rest.current,
    })
    return () => stop.abort()
  }, [client, watching, projectId, sessionId, approvalId, token])
  return run
}

/**
 * The report of one approval's Build, or null while there is nothing to make it from: no record yet, or a handoff
 * whose run has not said where it comes from (so a simulated run is never, even for a moment, read as the project's).
 */
export function useReport(at: BuildAt | null, label: string) {
  const record = useRecord(at)
  const data = record.data ?? null
  const handed = Boolean(data?.export)
  const quiet = data ? reportOf(data, NO_STREAM, label, 'simulated') : null
  const run = useRun(at, handed, quiet !== null && settled(quiet))
  const source = handed ? run.source : 'live'
  const report = data && source ? reportOf(data, run.stream, label, source) : null
  return { record, report, source }
}
