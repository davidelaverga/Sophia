// What stands around a report (docs/plans/project-map.md): the pages Sophia opens for it while she works, and what it cites
// once it is out, in columns beside the sheet. Each takes its own place as it comes and keeps it; at the end the cited ones
// go into the report and the rest drift off. A record of the project also lights up where it already stands, and is named
// beside the sheet like the rest, for that may be a goal away. Pure.
import type { ReportSource } from '@sophia/contracts'
import type { ResearchStep } from '../../api/research-steps.ts'
import { trailRows, type TrailMode } from '../artifacts/read-trail-view.ts'
import { safeHref } from '../artifacts/markdown.ts'
import { hostOf, sourceTitle } from '../artifacts/report-view.ts'
import type { Point } from './map-layout.ts'

/** A page or a record that a report has to do with, in the order it came. */
export interface Page {
  id: string
  state: 'under_way' | 'done' | 'failed'
  title: string
  note: string | null
  href: string | null
  cited: boolean | null
  /** The project's own record this is, by its place on the map: it is gone to there. */
  record: string | null
  /** Which place around the sheet is its own: the first there was when it came. */
  nth: number
}

/** Where a page stands, in the screen's pixels from the middle of its sheet to its own; its row there, and how wide it is. */
export interface Around extends Page, Point {
  w: number
  row: number
}

/** What of the stage is free for a sheet and what stands around it, in the screen's pixels. */
export interface Room {
  w: number
  h: number
  /** Half of a sheet that is open as its own page (page.ts). */
  half?: number
}

/** Half a sheet as near as it is looked at, the thread, and the label it goes to. */
const HALF = { desk: 76, phone: 56 }
const THREAD = { share: 0.2, least: 32, most: 54 }
const LABEL = { least: 118, most: 192 }
/** A label and the air under it; and the most of them there are on a side. */
const ROW = { desk: 74, phone: 60 }
const SIDE = 5
export const MOST = SIDE * 2

const within = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n))

/** A column at each side of the sheet where they fit; on a phone one, at its right. */
export const bothSides = ({ w, half = HALF.desk }: Room) => w >= 2 * (half + THREAD.least + LABEL.least)

/** How wide the threads and the labels are here, and how far a column's middle is from the sheet's. */
function columns(room: Room) {
  const both = bothSides(room)
  const half = room.half ?? (both ? HALF.desk : HALF.phone)
  const free = both ? room.w / 2 - half : room.w - 2 * half
  const thread = within(free * THREAD.share, THREAD.least, THREAD.most)
  const w = Math.round(within(free - thread, LABEL.least, LABEL.most))
  return { both, half, w, x: half + thread + w / 2, row: both ? ROW.desk : ROW.phone }
}

/** How far a sheet with what stands around it reaches to each side of its middle, in the screen's pixels. */
export function spanOf(room: Room): { left: number; right: number } {
  const { both, half, w, x } = columns(room)
  return { left: both ? x + w / 2 : half, right: x + w / 2 }
}

/** From the middle outwards, so one that comes moves none of those there are. */
const outward = (n: number) => (n % 2 === 1 ? (n + 1) / 2 : -n / 2)

/**
 * The pages at their places, in columns beside the sheet. While she opens them each takes the next place, a side and then
 * the other, and keeps it; what a finished report cites is read down one column and then the other, as its list is.
 */
export function arranged(pages: readonly Page[], room: Room, keeping: boolean): Around[] {
  const { both, w, x, row } = columns(room)
  const most = within(Math.floor(room.h / row), 2, SIDE) * (both ? 2 : 1)
  const shown = keeping ? pages.filter((p) => p.nth < most) : pages.slice(0, most)
  const left = both ? Math.floor(shown.length / 2) : 0
  return shown.map((page, i) => {
    const kept = both
      ? { right: page.nth % 2 === 0, row: outward(Math.floor(page.nth / 2)) }
      : { right: true, row: outward(page.nth) }
    const n = i < left ? left : shown.length - left
    const at = keeping ? kept : { right: i >= left, row: (i < left ? i : i - left) - (n - 1) / 2 }
    return { ...page, x: at.right ? x : -x, y: at.row * row, w, row: at.row }
  })
}

/** Where the project's own records are: each by its text's id, with its place on the map and the goal it is in. */
export interface Records {
  key: ReadonlyMap<string, string>
  goal: ReadonlyMap<string, string>
}

const recordOf = (id: string | null, { key, goal }: Records) => ({
  record: (id === null ? undefined : key.get(id)) ?? null,
  goal: (id === null ? undefined : goal.get(id)) ?? null,
})

/** What she has opened, a page or a record of the project, each with the place it took when it began. */
export function openedPages(
  steps: readonly ResearchStep[],
  mode: TrailMode,
  cited: ReadonlySet<string> | null,
  records: Records,
): Page[] {
  const pages = steps.filter((s) => s.kind === 'read')
  const rows = new Map(trailRows(pages, mode, cited).map((r) => [r.id, r]))
  return pages.slice(0, MOST).flatMap((s, nth) => {
    const row = rows.get(s.id)
    if (!row) return []
    const state = row.state === 'unfinished' ? 'failed' : row.state
    const { record, goal } = recordOf(s.sourceId, records)
    const { title, meta, href, cited: isCited } = row
    return [{ id: s.id, state, title, note: goal ?? meta, href: record ? null : href, cited: isCited, record, nth }]
  })
}

/** The sources a finished report cites: a page of the web by its address, a record of the project by the goal it is in. */
export const citedSources = (sources: readonly ReportSource[], records: Records): Page[] =>
  sources.slice(0, MOST).map((s, nth) => {
    const { record, goal } = recordOf(s.sourceId, records)
    const note = goal ?? (s.url ? hostOf(s.url) : 'From the project')
    return {
      id: s.sourceId,
      state: 'done',
      title: sourceTitle(s),
      note,
      href: s.url ? safeHref(s.url) : null,
      cited: true,
      record,
      nth,
    }
  })

/** The same pages with more after them, at the first places that are free. */
export function joined(pages: readonly Page[], more: readonly Page[]): Page[] {
  const taken = new Set(pages.map((p) => p.nth))
  const free = Array.from({ length: MOST }, (_, n) => n).filter((n) => !taken.has(n))
  return [...pages, ...more.flatMap((p, i) => (free[i] === undefined ? [] : [{ ...p, nth: free[i] }]))]
}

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

/** What she is at, in a few words, for the line under the sheet; where what she opens isn't told (`told`), only that she is at it. */
export function workingWords(steps: readonly ResearchStep[], thinking: boolean, told = true): string {
  if (!told) return 'Researching'
  const now = steps.findLast((s) => s.state === 'under_way')
  if (now?.kind === 'search') return now.query ? `Searching “${now.query}”` : 'Searching the web'
  if (now) return now.title ? `Reading ${now.title}` : `Reading ${now.url ? hostOf(now.url) : 'a page'}`
  return thinking && steps.some((s) => s.kind === 'read')
    ? 'Working through what she read'
    : 'Thinking about the question'
}
