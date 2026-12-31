// One reader of a Build's run (VP-09). It takes what is next in line, asks for the whole run after a gap, and says
// where the events come from only once an answer has said so: a look that failed, or one given up as the page moved
// on, says nothing, so a simulated run is never taken for the project's own. No React, no network of its own.
import { lastSeq, NO_STREAM, rebased, taken, type RunEvent, type RunSource, type Stream } from './report-view.ts'

export interface RunRead {
  events: RunEvent[]
  source: Exclude<RunSource, 'live'>
}

export interface Run {
  stream: Stream
  /** Where the events came from: `live` where none are served and the record stands alone; null until that is known. */
  source: RunSource | null
}

export const QUIET: Run = { stream: NO_STREAM, source: null }

export interface Watch {
  /** The events after one already taken, or the whole run; null where no events are served. */
  read: (after: number, whole: boolean, signal: AbortSignal) => Promise<RunRead | null>
  signal: AbortSignal
  paceMs: number
  onRun: (run: Run) => void
  /** Something arrived, or something is missing: the record is to be read again. */
  onNews: () => void
  /** Nothing more can change: the reader stops after a look that found it so, once the source is known. */
  rest: () => boolean
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener('abort', () => {
      clearTimeout(timer)
      resolve()
    })
  })

/** A look that got no answer. */
const FAILED = { unread: true } as const

/** The run after an answer: what is next in line taken, or the whole run where one was asked for. */
const after = (run: Run, got: RunRead): Run => ({
  stream: run.stream.gap ? rebased(got.events) : taken(run.stream, got.events),
  source: got.source,
})
const news = (was: Stream, now: Stream): boolean => now.events.length !== was.events.length || (now.gap && !was.gap)

export async function follow({ read, signal, paceMs, onRun, onNews, rest }: Watch): Promise<void> {
  const gone = () => signal.aborted
  let run = QUIET
  while (!gone()) {
    // Unread this time: what is shown stays as it was, the source stays unknown if it was, and the next look asks.
    const got = await read(lastSeq(run.stream), run.stream.gap, signal).catch(() => FAILED)
    if (gone()) return
    // No events are served. From the first look, the record stands alone and is the project's own; after an answer
    // that named a source, that source stays.
    if (got === null && run.source === null) return onRun({ stream: run.stream, source: 'live' })
    if (got !== null && !('unread' in got)) {
      const next = after(run, got)
      if (news(run.stream, next.stream)) onNews()
      run = next
      onRun(run)
    }
    if (run.source !== null && rest()) return
    await pause(paceMs, signal)
  }
}
