// Each room as one has it from one's seat, as a picture (docs/plans/home-board.md): on Home a room is seen by it, and going in
// is that picture growing until it is the room. Taken from the app itself, with nobody in it.
import { officeOf } from './kept-office.ts'

const SEEN = import.meta.glob<string>('./solid/seat/*.webp', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
})

export const seatOf = (projectId: string): string => SEEN[`./solid/seat/${officeOf(projectId).building}.webp`] ?? ''
