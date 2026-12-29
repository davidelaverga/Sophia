// The research the map follows (docs/plans/project-map.md): the one that was pressed, or the first one under way when
// nothing is. Its steps are read as the research card reads them (the same key, one read for both). When its report is
// out, the pages it doesn't cite leave and the ones it does stay around it for as long as it is looked at.
import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import type { NativeTask, ReportSource, Snapshot } from '@sophia/contracts'
import { listReportSources } from '../../api/artifacts.ts'
import { getResearchSteps, type ResearchSteps } from '../../api/research-steps.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { LIVE_SOURCES } from '../../app/live-sources.ts'
import { reportRead } from '../artifacts/report-read.ts'
import {
  citedSources,
  joined,
  lightAt,
  openedPages,
  ownRead,
  workingWords,
  type LightAt,
  type Page,
  type Records,
} from './around.ts'
import { spotAt, type Chart, type Spot } from './map-layout.ts'
import type { MakingPiece, Piece, ReportPiece } from './map-model.ts'

const POLL = 2_000
const POLL_FAILED = 8_000
/** How long the pages that weren't cited take to go. */
const GATHERING = 2_200

type Phase = 'reading' | 'gathering' | 'over'

export interface Work {
  task: NativeTask | undefined
  /** What it is drawn around: the sheet in the making, or a finished report that is looked at. */
  sheet: Spot | null
  pages: readonly Page[]
  /** Whether each keeps the place it took as it came. */
  keeping: boolean
  /** The project's own records it reads or rests on, by their keys on the map. */
  own: ReadonlySet<string>
  light: LightAt | null
  phase: Phase
  /** What she is at now, in words; null once she isn't. */
  says: string | null
  sources: readonly ReportSource[] | undefined
  /** They couldn't be read: how to read them again. */
  readsAgain: (() => void) | null
}

const running = (t: NativeTask | undefined) => t?.state === 'running' || t?.state === 'pending'

/** The piece kept, or the report it has turned into. */
const isOf = (piece: Piece, kept: { id: string; key: string }) =>
  piece.key === kept.key || (piece.kind === 'report' && piece.taskId === kept.id)

/** The research followed: kept by its task from the moment it is seen until something else is pressed. */
function useFollowed(chosen: Piece | null, chart: Chart, follows: boolean) {
  const first = useMemo(
    () =>
      chart.lands.flatMap((l) =>
        l.spots.flatMap((s): MakingPiece[] => (s.piece.kind === 'making' ? [s.piece] : [])),
      )[0],
    [chart],
  )
  const making = chosen ? (chosen.kind === 'making' ? chosen : undefined) : follows ? first : undefined
  const [kept, setKept] = useState<{ id: string; key: string } | null>(null)
  if (making && kept?.id !== making.task.id) setKept({ id: making.task.id, key: making.key })
  else if (kept && chosen && !isOf(chosen, kept)) setKept(null)
  return kept
}

/** What a finished report cites: the viewer's own key and read, so the two share one answer. */
function useSources(report: ReportPiece | null, identity: Identity) {
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: ['report-sources', report?.artifactId, report?.versionId, identity.name],
    queryFn: reportRead(report?.artifactId ?? '', () =>
      listReportSources(identity.token, report?.artifactId ?? '', report?.versionId ?? ''),
    ),
    enabled: report !== null,
  })
  const readsAgain = useMemo(
    () => (isError && !data && !isFetching ? () => void refetch() : null),
    [isError, data, isFetching, refetch],
  )
  return { sources: data?.sources, readsAgain }
}

const useSteps = (task: NativeTask | undefined, projectId: string, identity: Identity) =>
  useQuery({
    queryKey: ['research-steps', projectId, task?.id, identity.name],
    queryFn: ({ signal }) => getResearchSteps(identity.token, projectId, task?.id ?? '', signal),
    enabled: LIVE_SOURCES && task !== undefined,
    refetchInterval: (q) => (running(task) ? (q.state.status === 'error' ? POLL_FAILED : POLL) : false),
    retry: false,
  })

/** Reading while she is at it; then, once what is cited is known, the moment in which the rest leave. */
function usePhase(id: string | undefined, atIt: boolean, citedKnown: boolean): Phase {
  const [seen, setSeen] = useState<{ id: string | undefined; phase: Phase }>({ id, phase: atIt ? 'reading' : 'over' })
  if (seen.id !== id) setSeen({ id, phase: atIt ? 'reading' : 'over' })
  else if (seen.phase === 'reading' && !atIt && citedKnown) setSeen({ id, phase: 'gathering' })
  const { phase } = seen
  useEffect(() => {
    if (phase !== 'gathering') return undefined
    const timer = setTimeout(() => setSeen({ id, phase: 'over' }), GATHERING)
    return () => clearTimeout(timer)
  }, [phase, id])
  return phase
}

const NOTHING = { sheet: null, pages: [], own: new Set<string>(), keeping: false }
const NO_STEPS: ResearchSteps = { steps: [], thinking: true }

interface Given {
  snapshot: Snapshot
  chart: Chart
  chosen: Piece | null
  records: Records
  projectId: string
  identity: Identity
  /** Whether she is followed as she works though nothing is open: on the map, and nowhere else. */
  follows: boolean
}

export function useWork({ snapshot, chart, chosen, records, projectId, identity, follows }: Given): Work {
  const kept = useFollowed(chosen, chart, follows)
  const task = kept ? snapshot.work.find((t) => t.id === kept.id) : undefined
  const sheet = useMemo(() => {
    const key = kept?.key ?? (chosen?.kind === 'report' ? chosen.key : null)
    return key === null ? null : spotAt(chart, key)
  }, [chart, kept?.key, chosen])
  const report = sheet?.piece.kind === 'report' ? sheet.piece : null
  const { sources, readsAgain } = useSources(report, identity)
  const { data = NO_STEPS, refetch } = useSteps(task, projectId, identity)
  const atIt = running(task)
  const phase = usePhase(task?.id, atIt, sources !== undefined)
  // The last pages may have come after the last read of them.
  useEffect(() => {
    if (phase === 'gathering') void refetch()
  }, [phase, refetch])
  const { pages, own } = useMemo(
    () => surroundings({ steps: data, sources, records, phase, followed: task !== undefined }),
    [data, sources, records, phase, task],
  )
  const now = atIt
    ? { light: lightAt(data.steps, records.key), says: workingWords(data.steps, data.thinking, LIVE_SOURCES) }
    : { light: null, says: null }
  // Over, and with nothing looked at, the map is left as it is.
  const drawn = phase !== 'over' || chosen !== null ? { sheet, pages, own, keeping: task !== undefined } : NOTHING
  return { task, phase, sources, readsAgain, ...now, ...drawn }
}

interface Read {
  steps: ResearchSteps
  sources: readonly ReportSource[] | undefined
  records: Records
  phase: Phase
  /** Whether its research was seen here: its pages then keep the places they took. */
  followed: boolean
}

/** What is drawn around the sheet, and the project's own records it has to do with, which are lit where they stand. */
function surroundings({ steps, sources, records, phase, followed }: Read) {
  const cites = citedSources(sources ?? [], records)
  const rests = new Set(cites.flatMap((p) => p.record ?? []))
  if (!followed) return { pages: cites, own: rests }
  const cited = sources ? new Set(sources.map((s) => s.sourceId)) : null
  const pages = openedPages(steps.steps, phase === 'reading' ? 'running' : 'ended', cited, records)
  if (phase !== 'over') return { pages, own: ownRead(steps.steps, records.key) }
  const seen = new Set(pages.map((p) => p.record))
  const more = cites.filter((p) => p.record && !seen.has(p.record))
  return {
    pages: joined(
      pages.filter((p) => p.cited),
      more,
    ),
    own: rests,
  }
}
