// Who points at something of what is on the board (map/make/), as their own page says: their figure does it once, as they begin.
// Outside React; whoever has the board tells, and the stage has it done (Gathered.tsx).
import { useSyncExternalStore } from 'react'

export interface Pointing {
  since: number
  at: string
}
let now: ReadonlyMap<string, Pointing> = new Map()
const told = new Set<() => void>()

/** `hands`: whom, and at which part of it. */
export function pointing(hands: readonly { actor: string; place: string }[]): void {
  const same = hands.length === now.size && hands.every((h) => now.get(h.actor)?.at === h.place)
  if (same) return
  now = new Map(
    hands.map(({ actor, place }) => {
      const was = now.get(actor)
      return [actor, was?.at === place ? was : { since: performance.now(), at: place }]
    }),
  )
  for (const tell of told) tell()
}
const listen = (tell: () => void) => {
  told.add(tell)
  return () => {
    told.delete(tell)
  }
}
export const usePointing = (): ReadonlyMap<string, Pointing> =>
  useSyncExternalStore(
    listen,
    () => now,
    () => now,
  )
