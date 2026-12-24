// The Build of one approval as it stands (VP-09): the record, read again whenever the run's events say something
// happened, and the events themselves, taken in order. After a gap the whole run is asked for before anything more is
// taken; until it answers the report stays where it was.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { follow, QUIET, type Run } from './follow.ts'
import { NO_STREAM, reportOf, settled } from './report-view.ts'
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

/**
 * The run's events from the handoff on, and a fresh read of the record at each one. It rests once all is settled and
 * starts again if the record stops being so (a new return). What it holds belongs to one approval: another approval
 * starts from nothing, never from the run before it.
 */
export function useRun(at: BuildAt | null, watching: boolean, settledNow: boolean): Run {
  const client = useQueryClient()
  const [held, setHeld] = useState<{ id: string; run: Run }>({ id: '', run: QUIET })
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
      read: (after, whole, signal) => readRun(where, after, whole, signal),
      signal: stop.signal,
      paceMs: RUN_PACE_MS,
      onRun: (run) => setHeld({ id: approvalId, run }),
      onNews: () => void client.invalidateQueries({ queryKey: recordKey(where), exact: true }),
      rest: () => rest.current,
    })
    return () => stop.abort()
    // `settledNow` is here so a reader that rested starts again when the record is no longer settled.
  }, [client, watching, settledNow, projectId, sessionId, approvalId, token])
  return held.id === approvalId ? held.run : QUIET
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
