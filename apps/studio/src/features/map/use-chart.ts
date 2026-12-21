// The map as it is drawn now: the project's records laid out, and where on it the address points. Read again only when the
// project or its board moves.
import { useMemo, useState } from 'react'
import type { Snapshot } from '@sophia/contracts'
import type { ReadBoard } from '../work/planning/ServedWork.tsx'
import { chartOf, spotAt, type Chart, type Land, type Spot } from './map-layout.ts'
import { islandsOf } from './map-model.ts'
import type { Where } from './use-where.ts'

/** The project's islands, each piece's place by its key, and the project's own records by their text's id. */
export function useChart(snapshot: Snapshot, board: ReadBoard | undefined) {
  const [opened] = useState(() => Date.now())
  const now = board?.now.getTime() ?? opened
  const goals = board?.goals
  const viewer = board?.viewerId ?? null
  return useMemo(() => {
    const islands = islandsOf(snapshot, goals ?? [], viewer, now)
    const chart = chartOf(islands)
    const spots = new Map(chart.lands.flatMap((l) => l.spots.map((s) => [s.piece.key, s])))
    const records = new Map(
      [...spots.values()].flatMap(({ piece }) => (piece.kind === 'report' ? [[piece.sourceId, piece.key]] : [])),
    )
    return { islands, chart, spots, records }
  }, [snapshot, goals, viewer, now])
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
