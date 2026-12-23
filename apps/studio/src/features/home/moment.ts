// What leads on Home, and where each piece stands (docs/plans/home-board.md): worked out from the clock and the records, and
// from nothing a person can't see there. A meeting that is about to begin comes before what waits, unless that is over first;
// what is written to Sophia brings what it is about to the front. Pure.
import { aboutIt } from '../../app/about.ts'
import { inWords, type Meets } from '../map/day.ts'
import type { Waits } from './given.ts'

/** This many minutes before it begins a meeting is what one gets ready for. */
export const SOON = 10
const MINUTE = 60_000

/** A meeting as something that waits, once it is about to begin and until it is over; null for any other. */
export function meetsAs(meets: Meets | undefined, now: Date): Waits | null {
  if (!meets) return null
  const { id, at, title, project, projectId, on } = meets
  if (!on && new Date(at.from).getTime() - now.getTime() > SOON * MINUTE) return null
  return {
    id: `meets:${id}`,
    hers: false,
    words: title,
    where: project,
    about: projectId,
    state: { tone: 'wait', words: on ? 'Now' : inWords(at, now) },
    until: at.from,
    isNew: false,
    meets: true,
  }
}

/** The order they are answered in: the meeting first, but after whatever is over before it begins. */
export function ranked(waits: readonly Waits[], meeting: Waits | null): readonly Waits[] {
  if (!meeting?.until) return waits
  const begins = meeting.until
  const before = waits.filter(({ until }) => until !== null && until < begins)
  return [...before, meeting, ...waits.filter((w) => !before.includes(w))]
}

/** The one that has most of what was written; none where nothing has any of it. */
export function broughtBy(topics: readonly string[], waits: readonly Waits[]): Waits | undefined {
  const scored = waits.map((w) => ({ w, of: aboutIt(topics, `${w.words} ${w.where}`) }))
  return scored.filter(({ of }) => of > 0).toSorted((a, b) => b.of - a.of)[0]?.w
}

export type Piece = 'you' | 'space' | 'waits' | 'today' | 'notes' | 'live' | 'projects'
export type Shape = 'wide' | 'half' | 'narrow'

type Columns = readonly (readonly Piece[])[]
/** The columns, and what is in each. With one column it is the order of what a person can do something about. */
const COLUMNS: Readonly<Record<Shape, Columns>> = {
  wide: [['you', 'space'], ['waits'], ['today', 'notes'], ['live', 'projects']],
  half: [
    ['waits', 'projects', 'space', 'notes'],
    ['you', 'live', 'today'],
  ],
  narrow: [['you', 'live', 'waits', 'today', 'projects', 'space', 'notes']],
}
/** With nothing waiting, what is in the middle is what one was talking about with Sophia. */
const CALM: Readonly<Record<Shape, Columns>> = {
  wide: [['you'], ['waits', 'space', 'notes'], ['today'], ['live', 'projects']],
  half: [
    ['waits', 'space', 'projects', 'notes'],
    ['you', 'live', 'today'],
  ],
  narrow: [['you', 'live', 'waits', 'space', 'today', 'projects', 'notes']],
}
export const columnsOf = (shape: Shape, calm: boolean): Columns => (calm ? CALM : COLUMNS)[shape]
