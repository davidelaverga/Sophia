// The map as it is drawn now: the project's records laid out, and where on it the address points. Read again only when the
// project or its board moves.
import type { Order } from '../../app/map.ts'
import { useMemo, useState } from 'react'
import type { Snapshot } from '@sophia/contracts'
import type { ReadBoard } from '../work/planning/ServedWork.tsx'
import type { Records } from './around.ts'
import { arranged } from './arrange.ts'
import type { Asked } from './order.ts'
import type { Pages } from './use-page.ts'
import { chartOf, spotAt, type Chart, type Land, type Setting, type Spot } from './map-layout.ts'
import { islandsOf, type Island } from './map-model.ts'
import { isPaged } from './page.ts'
import type { Where } from './use-where.ts'

/** The project's own records by their text's id: where each is on the map, and in which goal. */
function recordsOf(islands: readonly Island[]): Records {
  const all = islands.flatMap(({ title, results }) =>
    results.flatMap((r) => (r.kind === 'report' ? [{ id: r.sourceId, key: r.key, goal: title }] : [])),
  )
  return { key: new Map(all.map((r) => [r.id, r.key])), goal: new Map(all.map((r) => [r.id, r.goal])) }
}

/** The project's islands, each piece's place by its key, and the project's own records; set out as `setting` says. */
export function useChart(
  snapshot: Snapshot,
  board: Pick<ReadBoard, 'goals' | 'viewerId' | 'now'> | undefined,
  setting?: Setting,
) {
  const [opened] = useState(() => Date.now())
  const now = board?.now.getTime() ?? opened
  const goals = board?.goals
  const viewer = board?.viewerId ?? null
  return useMemo(() => {
    const islands = islandsOf(snapshot, goals ?? [], viewer, now)
    const chart = chartOf(islands, setting)
    return { islands, chart, spots: spotsOf(chart), records: recordsOf(islands) }
  }, [snapshot, goals, viewer, now, setting])
}

const spotsOf = (chart: Chart) => new Map(chart.lands.flatMap((l) => l.spots.map((s) => [s.piece.key, s])))

/** The same pieces as this section sets them out. What is open is looked for in the last chart: groups are its own. */
export function useOrder(
  order: Order,
  islands: readonly Island[],
  where: Where,
  asked: Omit<Asked, 'open' | 'page' | 'keeps'> & { pages?: Pages; full?: Chart | undefined },
  /** What the words leave of a list. */
  keeps: ReadonlySet<string> | null = null,
) {
  const { narrow, changed, lines, year, pages, rows, room = false, clear = false, seats, above, full } = asked
  const chart = useMemo(() => {
    const as = { narrow, changed, lines, year, rows, room, clear, keeps, above, ...(seats && { seats }) }
    const all = arranged(order, islands, { open: null, ...as })
    // What isn't on the table from over it is in its goal: that is looked for in all there is.
    const closed = full ?? all
    const { land, spot } = atOf(where, closed)
    const page = pages && spot && isPaged(spot.piece) ? pages.of(spot.piece) : undefined
    return land?.enters || page
      ? arranged(order, islands, {
          open: land?.enters ? land.island.id : null,
          page,
          chosen: spot?.piece.kind,
          ...as,
        })
      : all
  }, [order, islands, where, narrow, changed, lines, year, pages, rows, room, clear, seats, keeps, above, full])
  const spots = useMemo(() => spotsOf(chart), [chart])
  return { chart, spots }
}

export interface At {
  land: Land | null
  spot: Spot | null
}

/** What the address names, where the map has it; a piece that found no place is in the list, and has no spot. */
export function atOf(where: Where, chart: Chart): At {
  if (where.at === 'all') return { land: null, spot: null }
  if (where.at === 'island') return { land: chart.lands.find((l) => l.island.id === where.id) ?? null, spot: null }
  const spot = spotAt(chart, where.key)
  return { land: (spot && chart.lands.find((l) => l.spots.includes(spot))) ?? null, spot }
}
