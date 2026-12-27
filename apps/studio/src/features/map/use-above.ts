// What the room from over it is asked by (order-above.ts): how large the stage is, and in what order its goals were seen first
// while one is there. What waits for this person is in front, and stays there once it is answered: nothing moves from under a hand.
import { useMemo, useState } from 'react'
import { PARTS, partsOf } from './held-up.ts'
import type { Island } from './map-model.ts'
import type { AskedAbove } from './order-above.ts'

interface Seen {
  order: readonly string[]
  front: readonly string[]
}
const NOTHING: Seen = { order: [], front: [] }

const isYours = ({ tasks }: Island) => tasks.some((t) => t.standing === 'yours')

function seenNow(was: Seen, all: readonly Island[]): Seen {
  const parts = partsOf(all)
  const ids = PARTS.flatMap((p) => parts[p].map((g) => g.island))
  const [order, front] = [
    ids.filter(({ id }) => !was.order.includes(id)),
    ids.filter((i) => isYours(i) && !was.front.includes(i.id)),
  ].map((some) => some.map((i) => i.id))
  if (!order?.length && !front?.length) return was
  return { order: [...was.order, ...(order ?? [])], front: [...was.front, ...(front ?? [])] }
}

/** `here`: one is on the map, and its tasks are read; away from it, it is forgotten. */
export function useAbove(islands: readonly Island[], size: { w: number; h: number } | null, here: boolean): AskedAbove {
  const [seen, keep] = useState(NOTHING)
  const next = here ? seenNow(seen, islands) : NOTHING
  if (next !== seen) keep(next)
  // Until the stage has been measured it is as large as the window: without it there would be no room for a moment, and
  // whoever is on the way into it would have nowhere to come to.
  const [w, h] = [size?.w ?? window.innerWidth, size?.h ?? window.innerHeight]
  return useMemo(() => ({ size: { w, h }, order: next.order, front: new Set(next.front) }), [w, h, next])
}
