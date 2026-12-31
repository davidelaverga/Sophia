// What Home remembers between reads, pure (04 section 4, rule 5): the order shown before and the arrivals since the last
// read. A new read places what was there where it was and puts the arrivals at the end of the visible set, marked new, until
// the next read; a clock tick or a press that changes what shows re-orders nothing and keeps the marks.
import { homeView } from './home-view.ts'
import type { HomeInput, HomeView } from './home-view.ts'

export interface Track {
  /** What the last read was made of (the needs and the projects, by identity): a new one means a new read. */
  data: readonly unknown[]
  order: readonly string[]
  fresh: readonly string[]
}

const sameList = <T>(a: readonly T[], b: readonly T[]): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i])

/** The view for these inputs, and the memory to carry on: the same object when nothing in it changed. */
export function advance(
  track: Track | null,
  data: readonly unknown[],
  input: Omit<HomeInput, 'previousOrder'>,
): { track: Track; view: HomeView } {
  const view = homeView({ ...input, previousOrder: track?.order })
  const sameRead = track !== null && sameList(track.data, data)
  const fresh = track === null ? [] : sameRead ? track.fresh.filter((id) => view.order.includes(id)) : view.fresh
  const keep = track !== null && sameRead && sameList(track.order, view.order) && sameList(track.fresh, fresh)
  return { track: keep ? track : { data, order: view.order, fresh }, view: { ...view, fresh } }
}
