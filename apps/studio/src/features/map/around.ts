// What stands around a report (docs/plans/project-map.md): the pages Sophia opens for it while she works, and the ones
// it cites once it is out. Each takes its own place around the sheet as it comes and keeps it; at the end the cited ones
// go into the report and the rest drift off. A record of the project she reads lights up where it already stands. Pure.
import type { ReportSource } from '@sophia/contracts'
import type { ResearchStep } from '../../api/research-steps.ts'
import { trailRows, type TrailMode } from '../artifacts/read-trail-view.ts'
import { hostOf, sourceTitle } from '../artifacts/report-view.ts'
import type { Point } from './map-layout.ts'

export interface Around extends Point {
  id: string
  state: 'under_way' | 'done' | 'failed'
  title: string
  note: string | null
  href: string | null
  cited: boolean | null
}

/** The places around a sheet, in screen pixels from its middle: a side, then the other, so few of them stand balanced. */
const PLACES: readonly Point[] = [
  { x: 190, y: -58 },
  { x: -192, y: -22 },
  { x: 202, y: 2 },
  { x: -186, y: 38 },
  { x: 184, y: 62 },
  { x: -164, y: -84 },
  { x: 62, y: 124 },
  { x: -126, y: 104 },
  { x: 64, y: -124 },
  { x: 170, y: 126 },
]
export const MOST = PLACES.length

const placed = (i: number): Point => PLACES[i] ?? { x: 0, y: 0 }

/** The pages she has opened, each at the place it took when it began. */
export function openedPages(
  steps: readonly ResearchStep[],
  mode: TrailMode,
  cited: ReadonlySet<string> | null,
  own: ReadonlyMap<string, string>,
): Around[] {
  const pages = steps.filter((s) => s.kind === 'read' && !(s.sourceId && own.has(s.sourceId)))
  const rows = new Map(trailRows(pages, mode, cited).map((r) => [r.id, r]))
  return pages.slice(0, MOST).flatMap((s, i) => {
    const row = rows.get(s.id)
    if (!row) return []
    const state = row.state === 'unfinished' ? 'failed' : row.state
    return [{ id: s.id, state, title: row.title, note: row.meta, href: row.href, cited: row.cited, ...placed(i) }]
  })
}

/** The sources a finished report cites. */
export const citedSources = (sources: readonly ReportSource[]): Around[] =>
  sources.slice(0, MOST).map((s, i) => ({
    id: s.sourceId,
    state: 'done',
    title: sourceTitle(s),
    note: s.url ? hostOf(s.url) : 'From the project',
    href: s.url,
    cited: true,
    ...placed(i),
  }))

/** Where Sophia's light is: over a page she is opening, over the project's own record she is reading, or on the sheet. */
export type LightAt = { on: 'page'; id: string } | { on: 'piece'; key: string } | { on: 'sheet' }

export function lightAt(steps: readonly ResearchStep[], own: ReadonlyMap<string, string>): LightAt {
  const at = steps.findLast((s) => s.kind === 'read' && s.state === 'under_way')
  if (!at) return { on: 'sheet' }
  const key = at.sourceId ? own.get(at.sourceId) : undefined
  return key ? { on: 'piece', key } : { on: 'page', id: at.id }
}

/** The project's own records she has opened so far, by their places on the map. */
export const ownRead = (steps: readonly ResearchStep[], own: ReadonlyMap<string, string>): ReadonlySet<string> =>
  new Set(steps.flatMap((s) => (s.sourceId && own.has(s.sourceId) ? [own.get(s.sourceId) ?? ''] : [])))

/** What she is at, in a few words, for the line under the sheet. */
export function workingWords(steps: readonly ResearchStep[], thinking: boolean): string {
  const now = steps.findLast((s) => s.state === 'under_way')
  if (now?.kind === 'search') return now.query ? `Searching “${now.query}”` : 'Searching the web'
  if (now) return now.title ? `Reading ${now.title}` : `Reading ${now.url ? hostOf(now.url) : 'a page'}`
  return thinking && steps.some((s) => s.kind === 'read')
    ? 'Working through what she read'
    : 'Thinking about the question'
}
