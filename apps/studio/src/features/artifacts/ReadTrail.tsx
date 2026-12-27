// The research card's trail (docs/plans/research-live-sources.md): each search and each page she opens, one row each as
// it happens. A row says it is under way, then fills in where it stands with what it brought, or why it brought nothing;
// it never moves. When the research ends, the rows say which ones the report cites, then fold into one line that opens
// them again. Where the card never saw the research run, the same line reads them only once it is pressed. Under the
// live sources flag only (app/live-sources.ts): without it the card shows its progress as before.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import type { NativeTask } from '@sophia/contracts'
import { Icon, ReadNote } from '@sophia/ui'
import { listReportSources } from '../../api/artifacts.ts'
import { getResearchSteps, type ResearchSteps } from '../../api/research-steps.ts'
import type { Identity } from '../../app/dev-identity.ts'
import {
  lastReadWords,
  thinkingWords,
  trailRows,
  trailSummary,
  type TrailMode,
  type TrailRow,
} from './read-trail-view.ts'
import { reportRead } from './report-read.ts'
import './read-trail.css'

/** How often the steps are read while she is at it: a page takes a few seconds to read. */
const STEPS_POLL = 2_000
/** After a read of them that failed: often enough to come back by itself, not a request every two seconds. */
const STEPS_POLL_FAILED = 8_000
/** How long the rows stand once the research ends, saying which are cited, before they fold. */
const SETTLE_MS = 2_600

interface Props {
  task: NativeTask
  projectId: string
  identity: Identity
  mode: TrailMode
  /** The report's version, once there is one: what it cites. */
  versionId: string | undefined
  /** The research's progress, shown over the rows while it runs. */
  children: ReactNode
}

/** Whether someone is on the rows: the pointer over them, or the focus in them. Then they don't fold away. */
const attended = (rows: HTMLElement | null) => rows?.matches(':hover, :focus-within') ?? false

/**
 * Open while the research runs; once it ends, the rows stand for a moment and fold, unless someone is on them. The
 * moment starts again when what the report cites is known, so that is seen before they fold. A press decides from then on.
 */
function useFold(mode: TrailMode, citedKnown: boolean, rows: RefObject<HTMLElement | null>) {
  const [open, setOpen] = useState(mode !== 'ended')
  const [settling, setSettling] = useState(false)
  const [before, setBefore] = useState(mode)
  if (before !== mode) {
    setBefore(mode)
    if (mode === 'ended') setSettling(true)
    else setOpen(true)
  }
  useEffect(() => {
    if (!settling) return undefined
    const timer = setTimeout(() => {
      setSettling(false)
      if (!attended(rows.current)) setOpen(false)
    }, SETTLE_MS)
    return () => clearTimeout(timer)
  }, [settling, citedKnown, rows])
  const toggle = () => {
    setSettling(false)
    setOpen(!open)
  }
  return { open, settling, toggle }
}

/** The ids of the sources the report cites; null while there is no report or its sources aren't read. */
function useCited(props: Pick<Props, 'task' | 'identity' | 'versionId'> & { wanted: boolean }) {
  const { task, identity, versionId, wanted } = props
  const artifactId = task.artifactId ?? ''
  // The viewer's own key and read, so the two share one answer.
  const { data } = useQuery({
    queryKey: ['report-sources', artifactId, versionId, identity.name],
    queryFn: reportRead(artifactId, () => listReportSources(identity.token, artifactId, versionId ?? '')),
    enabled: wanted && artifactId !== '' && versionId !== undefined,
  })
  return useMemo(() => (data ? new Set(data.sources.map((s) => s.sourceId)) : null), [data])
}

export function ReadTrail(props: Props) {
  const { task, projectId, identity, mode, versionId, children } = props
  const rowsId = useId()
  const rows = useRef<HTMLDivElement>(null)
  // Rows that began before the card was opened are there already; only a later one arrives.
  const [openedAt] = useState(() => Date.now())
  const cited = useCited({ task, identity, versionId, wanted: mode === 'ended' })
  const { open, settling, toggle } = useFold(mode, cited !== null, rows)
  const read = useQuery({
    queryKey: ['research-steps', projectId, task.id, identity.name],
    queryFn: ({ signal }) => getResearchSteps(identity.token, projectId, task.id, signal),
    enabled: open || settling,
    refetchInterval: (q) =>
      mode === 'running' ? (q.state.status === 'error' ? STEPS_POLL_FAILED : STEPS_POLL) : false,
    // While she is at it the next read is seconds away: a failed one is said at once, not after three more tries.
    retry: mode === 'running' ? false : 1,
  })
  // The last steps may have come after the last read: once it ends, they are read once more.
  const { refetch } = read
  useEffect(() => {
    if (settling) void refetch()
  }, [settling, refetch])
  // The card's own count of reads and searches is on the task's record, read far less often: a step that begins has it
  // read again, so the count and the rows never disagree for long.
  const client = useQueryClient()
  const begun = read.data?.steps.length ?? 0
  useEffect(() => {
    if (begun > 0) void client.invalidateQueries({ queryKey: ['native-task', projectId, task.id] })
  }, [client, begun, projectId, task.id])
  const label = read.data ? trailSummary(read.data.steps, cited) : 'What she read'
  return (
    <div className="trail" data-mode={mode} data-settling={settling || undefined}>
      {mode === 'running' ? (
        children
      ) : (
        <button type="button" className="trail-fold" aria-expanded={open} aria-controls={rowsId} onClick={toggle}>
          <span>{label}</span>
          <Icon name="chevron" />
        </button>
      )}
      <div className="trail-body" id={rowsId} data-open={open} inert={!open} ref={rows}>
        <div>
          <TrailRead
            data={read.data}
            // Said until a read brings them: asking again is no answer yet, so the words don't come and go with it.
            failed={read.isError || (!read.data && read.errorUpdateCount > 0)}
            asking={read.isFetching}
            again={() => void refetch()}
            {...{ mode, cited, openedAt }}
          />
        </div>
      </div>
    </div>
  )
}

interface ReadProps {
  data: ResearchSteps | undefined
  failed: boolean
  /** A read of them is under way. */
  asking: boolean
  again: () => void
  mode: TrailMode
  cited: ReadonlySet<string> | null
  openedAt: number
}

/** The rows; before the first read, that they are being read, or that they couldn't be, with a way to ask again. */
function TrailRead({ data, failed, asking, again, mode, cited, openedAt }: ReadProps) {
  if (!data && failed)
    return (
      <p className="trail-note" role="status">
        {mode === 'running' ? 'She’s at work, but what she is reading' : 'What she read'} couldn’t be loaded.{' '}
        <button type="button" className="text-button" aria-disabled={asking} onClick={asking ? undefined : again}>
          {asking ? 'Trying again…' : 'Try again'}
        </button>
      </p>
    )
  if (!data) return <ReadNote>Loading what she read…</ReadNote>
  const rows = trailRows(data.steps, mode, cited)
  const thinking = thinkingWords(data.steps, data.thinking, mode)
  const began = new Map(data.steps.map((s) => [s.id, Date.parse(s.startedAt)]))
  return (
    <>
      <ol className="trail-rows">
        {rows.map((row) => (
          <Row key={row.id} row={row} fresh={(began.get(row.id) ?? 0) >= openedAt} />
        ))}
        {thinking && <Row key="thinking" row={thinkingRow(thinking)} fresh />}
      </ol>
      {failed && mode === 'running' && (
        <p className="trail-note">These may be behind: the last read of them failed. Trying again.</p>
      )}
      {/* There before it speaks: a live region added with its words is often not read. */}
      <p className="sr-only" role="status">
        {lastReadWords(rows, data.steps)}
      </p>
    </>
  )
}

const thinkingRow = (title: string): TrailRow => ({
  id: 'thinking',
  state: 'under_way',
  title,
  href: null,
  meta: null,
  cited: null,
})

const citedWords = (cited: boolean | null) => (cited === null ? null : cited ? 'Cited' : 'Not cited')

function Row({ row, fresh }: { row: TrailRow; fresh: boolean }) {
  const meta = [row.meta, citedWords(row.cited)].filter(Boolean).join(' · ')
  return (
    <li
      className="trail-row"
      data-state={row.state}
      data-cited={row.cited ?? undefined}
      data-fresh={fresh || undefined}
    >
      <span className="trail-mark" aria-hidden />
      {/* Keyed by its state: the words that replace «Reading …» come in as new ones. */}
      <span className="trail-title" key={row.state}>
        {row.href ? (
          <a href={row.href} target="_blank" rel="noopener noreferrer">
            {row.title}
          </a>
        ) : (
          row.title
        )}
      </span>
      <span className="trail-meta">{meta}</span>
    </li>
  )
}
