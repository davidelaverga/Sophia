// What joins a goal to what of it is in someone's hands (order-round.ts), and what is lit while one of them is pointed at: a
// goal, a card, or a person. At rest nothing is joined: whose each is shows by where it lies. Pure.
import { useMemo } from 'react'
import type { Chart, Land, Spot } from './map-layout.ts'
import { piecesOf } from './map-model.ts'
import { hasThreads } from './order-round.ts'
import type { Arc } from './scene/scene.ts'
import { topOf, type Now } from './scene/solids.ts'

/** What is pointed at. */
export interface Aimed {
  land: string | null
  pointed: string | null
  who: string | null
}

/** How far in from its edge a thread meets a card. */
const IN = 2

function threadOf(land: Land, spot: Spot, now: Now, drawn: boolean): Arc {
  const root = land.spots.find((s) => !s.away) ?? null
  const near = spot.y > land.y ? -1 : 1
  return {
    id: `out:${spot.piece.key}`,
    from: {
      x: root?.x ?? land.x,
      y: (root?.y ?? land.y) - near * ((root?.h ?? 0) / 2 - IN),
      z: root ? topOf(root, now) : 0,
    },
    to: { x: spot.x, y: spot.y + near * (spot.h / 2 - IN), z: topOf(spot, now) },
    drawn,
    low: true,
  }
}

/** Every thread there can be; only what is pointed at has its own drawn. */
export function threadsOf(chart: Chart, { land, pointed, who }: Aimed, now: Now): Arc[] {
  const keys = chart.holds?.find((h) => h.id === who)?.keys
  return chart.lands.filter(hasThreads).flatMap((l) =>
    l.spots
      .filter((s) => s.away)
      .map((s) => {
        const { key } = s.piece
        return threadOf(l, s, now, keys ? keys.has(key) : pointed ? pointed === key : land === l.island.id)
      }),
  )
}

/** What stays lit: of a goal, all of it; of a card, its goal; of a person, what they have and the goals it is for. */
export function litBy({ lands, holds }: Chart, { land, pointed, who }: Aimed): ReadonlySet<string> | undefined {
  if (!holds) return undefined
  const over = lands.find((l) => l.island.id === land)
  if (over && !pointed && !who) return new Set(piecesOf(over.island).map((p) => p.key))
  const keys = holds.find((h) => h.id === who)?.keys ?? (pointed ? new Set([pointed]) : null)
  if (!keys) return undefined
  const of = lands.filter((l) => l.spots.some((s) => keys.has(s.piece.key)))
  const own =
    pointed && !who
      ? of.flatMap((l) => piecesOf(l.island))
      : of.flatMap((l) => l.spots.flatMap((s) => (s.away ? [] : [s.piece])))
  return new Set([...keys, ...own.map((p) => p.key)])
}

export const useLit = (chart: Chart, { land, pointed, who }: Aimed) =>
  useMemo(() => litBy(chart, { land, pointed, who }), [chart, land, pointed, who])
