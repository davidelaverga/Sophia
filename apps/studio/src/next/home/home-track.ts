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
  /** How the order Home opened on came about: kept for the visit, since later reads only place arrivals. */
  source: HomeView['source']
  suggested: readonly string[]
  basis: HomeView['basis']
  /** Set aside then: one brought back is not an arrival. */
  aside: readonly string[]
}

const sameList = <T>(a: readonly T[], b: readonly T[]): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i])

/** What is carried from the last read: the arrivals still marked, and how the opening order came about. */
function carried(track: Track | null, sameRead: boolean, view: HomeView) {
  const still = (ids: readonly string[]) => ids.filter((id) => view.order.includes(id))
  if (track === null) return { fresh: [], source: view.source, suggested: view.suggested, basis: view.basis }
  const fresh = sameRead ? still(track.fresh) : view.fresh.filter((id) => !track.aside.includes(id))
  return { fresh, source: track.source, suggested: still(track.suggested), basis: track.basis }
}

/** The view for these inputs, and the memory to carry on: the same object when nothing in it changed. */
export function advance(
  track: Track | null,
  data: readonly unknown[],
  input: Omit<HomeInput, 'previousOrder'>,
): { track: Track; view: HomeView } {
  const view = homeView({ ...input, previousOrder: track?.order })
  const sameRead = track !== null && sameList(track.data, data)
  const how = carried(track, sameRead, view)
  const keep =
    track !== null &&
    sameRead &&
    sameList(track.order, view.order) &&
    sameList(track.fresh, how.fresh) &&
    sameList(track.suggested, how.suggested) &&
    sameList(track.aside, view.aside)
  return {
    track: keep ? track : { data, order: view.order, aside: view.aside, ...how },
    view: { ...view, ...how },
  }
}
