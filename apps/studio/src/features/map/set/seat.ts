// Each room as one has it from one's seat, as a picture (docs/plans/home-board.md): on Home a room is seen by it, and going in
// is that picture growing until it is the room. Taken from the app itself, with nobody in it.
import { nightNow } from '../../../app/night.ts'
import { isClear } from '../room-view.ts'
import { officeOf } from './kept-office.ts'

const SEEN = import.meta.glob<string>('./solid/seat/*.webp', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
})

/** Asked for before one goes into any of them: it is there as it begins to grow. */
const ASKED = new Map<string, HTMLImageElement>()
export function seatsAhead(projectIds: readonly string[]): void {
  for (const src of projectIds.map(seatOf)) {
    if (src === '' || ASKED.has(src)) continue
    const one = new Image()
    one.src = src
    ASKED.set(src, one)
  }
}

/** Of the office, or of the same room without its decor, by day or by night, whichever one comes into. */
export const seatOf = (projectId: string): string =>
  SEEN[`./solid/seat/${officeOf(projectId).building}${isClear() ? '-plain' : ''}${nightNow() ? '-night' : ''}.webp`] ??
  ''
