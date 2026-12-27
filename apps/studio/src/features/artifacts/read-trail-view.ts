// What the research card's trail says (ReadTrail.tsx, docs/plans/research-live-sources.md): each search and each page in
// words, and the one line it folds into. Every word is from a record: a page that didn't open says so, a step left open
// when the research ended is «Not finished», and nothing is called cited until the report's own sources are read. Pure.
import type { ResearchStep } from '../../api/research-steps.ts'
import { safeHref } from './markdown.ts'
import { hostOf, sourceWords, type ResearchState } from './report-view.ts'

/** Whether she is at it, held with her work kept, or done one way or another. */
export type TrailMode = 'running' | 'paused' | 'ended'

export const trailMode = (state: ResearchState): TrailMode =>
  state === 'researching' ? 'running' : state === 'held' ? 'paused' : 'ended'

export interface TrailRow {
  id: string
  state: 'under_way' | 'done' | 'failed' | 'unfinished'
  title: string
  /** The page itself, once it is no longer being opened and its address is a web one. */
  href: string | null
  meta: string | null
  /** Whether the report cites it; null for a search, and while that isn't known. */
  cited: boolean | null
}

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`

/** A step still open once the research isn't running any more never finished: it is not «under way». */
const stateOf = (step: ResearchStep, mode: TrailMode): TrailRow['state'] =>
  step.state === 'under_way' && mode !== 'running' ? 'unfinished' : step.state

function searchMeta(step: ResearchStep, state: TrailRow['state']): string | null {
  if (state === 'under_way') return null
  if (state === 'unfinished') return 'Not finished'
  if (state === 'failed') return 'No answer'
  return step.results === null ? null : step.results === 0 ? 'Nothing found' : count(step.results, 'result', 'results')
}

function searchRow(step: ResearchStep, state: TrailRow['state']): TrailRow {
  const asked = step.query ? `“${step.query}”` : 'the web'
  const verb = state === 'under_way' ? 'Searching' : 'Searched'
  return {
    id: step.id,
    state,
    title: `${verb} ${asked}`,
    href: null,
    meta: searchMeta(step, state),
    cited: null,
  }
}

/** Why a page brought nothing: what the site answered when it refused, else only that it didn't open. */
const failedWords = (status: number | null) =>
  status !== null && status >= 400 ? `The site refused it (${String(status)})` : 'It didn’t open'

/** A page read whole says only where it is; read in part, or not at all, it says that too. */
function readMeta(step: ResearchStep, state: TrailRow['state'], host: string | null): string | null {
  if (state === 'under_way') return null
  if (state === 'unfinished') return 'Not finished'
  if (state === 'failed') return failedWords(step.originHttpStatus)
  const how = step.coverage === 'complete' ? null : sourceWords({ ...step, kind: 'web_read' }).coverage
  return [host, how].filter(Boolean).join(' · ') || null
}

/**
 * Its site while it is being opened; then its own title, or its site when it has none. One of the project's own records
 * has no site: its title says what is being read from the start.
 */
const readTitle = (step: ResearchStep, state: TrailRow['state'], host: string | null) => {
  const title = step.title?.trim() || null
  return state === 'under_way' ? `Reading ${host ?? title ?? 'a page'}` : (title ?? host ?? 'A page')
}

const isCited = (step: ResearchStep, cited: ReadonlySet<string> | null) =>
  cited && step.state === 'done' && step.sourceId !== null ? cited.has(step.sourceId) : null

function readRow(step: ResearchStep, state: TrailRow['state'], cited: ReadonlySet<string> | null): TrailRow {
  const host = step.url ? hostOf(step.url) : null
  const title = readTitle(step, state, host)
  return {
    id: step.id,
    state,
    title,
    href: step.url && state !== 'under_way' ? safeHref(step.url) : null,
    meta: readMeta(step, state, host === title ? null : host),
    cited: isCited(step, cited),
  }
}

/** The steps as rows, in the order they began: a row never moves, it only fills in. */
export const trailRows = (
  steps: readonly ResearchStep[],
  mode: TrailMode,
  cited: ReadonlySet<string> | null,
): TrailRow[] =>
  steps
    .toSorted((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((s) => (s.kind === 'search' ? searchRow(s, stateOf(s, mode)) : readRow(s, stateOf(s, mode), cited)))

/** The row under the last one while no search or page is open and she is at work on what she has; else none. */
export function thinkingWords(steps: readonly ResearchStep[], thinking: boolean, mode: TrailMode): string | null {
  if (mode !== 'running' || !thinking || steps.some((s) => s.state === 'under_way')) return null
  return steps.some(isRead) ? 'Working through what she read' : 'Thinking about the question'
}

/** A page whose text she has, in full or in part. */
const isRead = (s: ResearchStep) => s.kind === 'read' && s.state === 'done' && s.coverage !== 'unsupported'

/** The one line the trail folds into: «4 sources read · 3 cited · 1 didn’t open». */
export function trailSummary(steps: readonly ResearchStep[], cited: ReadonlySet<string> | null): string {
  const read = steps.filter(isRead)
  const used = cited ? read.filter((s) => s.sourceId !== null && cited.has(s.sourceId)).length : null
  const shut = steps.filter((s) => s.kind === 'read' && s.state === 'failed').length
  return [
    read.length === 0 ? 'No source read' : `${count(read.length, 'source', 'sources')} read`,
    used === null ? null : `${String(used)} cited`,
    shut === 0 ? null : `${String(shut)} didn’t open`,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** The last page she finished, for a screen reader: the rows are not a live region, or each one would be read twice. */
export function lastReadWords(rows: readonly TrailRow[], steps: readonly ResearchStep[]): string {
  const done = new Set(steps.filter(isRead).map((s) => s.id))
  const last = rows.findLast((r) => done.has(r.id))
  return last ? `Read: ${last.title}` : ''
}
