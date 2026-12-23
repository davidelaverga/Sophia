// A person's day, as their study's wall has it (Day.tsx, docs/plans/studio-room.md): when they meet, who is in a room right
// now, and what they have under way. Only what the records say: a project's next session, its room as the list has it, and
// the tasks whose own hand is this person's. Pure.
import type { ProjectSummary } from '@sophia/contracts'
import { clock, dayLabel } from '../../app/time-words.ts'
import { shortName } from '../voice/room-view.ts'
import type { Island } from './map-model.ts'

export interface Meets {
  id: string
  projectId: string
  /** Its time today, or the day it is on. */
  at: string
  title: string
  project: string
  /** It is going on by the clock. */
  on: boolean
}
export interface Within {
  projectId: string
  project: string
  /** Who is there, by their first names. */
  people: readonly string[]
}
export interface Mine {
  key: string
  title: string
  moving: boolean
}
export interface Day {
  /** Today's; or with none left today, the next one there is. */
  meets: readonly Meets[]
  today: boolean
  within: readonly Within[]
  mine: readonly Mine[]
}

export function greeting(now: Date, name: string): string {
  const hour = now.getHours()
  const part = hour < 5 || hour >= 18 ? 'evening' : hour < 12 ? 'morning' : 'afternoon'
  return `Good ${part}, ${shortName(name)}`
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

function meetsOf(projects: readonly ProjectSummary[], now: Date): Pick<Day, 'meets' | 'today'> {
  const all = projects
    .flatMap((p) => (p.nextSession ? [{ p, s: p.nextSession, from: new Date(p.nextSession.startsAt) }] : []))
    .filter(({ s }) => new Date(s.endsAt) > now)
    .toSorted((a, b) => a.from.getTime() - b.from.getTime())
  const todays = all.filter(({ from }) => from < now || sameDay(from, now))
  const shown = todays.length > 0 ? todays : all.slice(0, 1)
  return {
    today: todays.length > 0,
    meets: shown.map(({ p, s, from }) => ({
      id: s.id,
      projectId: p.projectId,
      at: sameDay(from, now) ? clock(from) : dayLabel(from, now.getTime()),
      title: s.title,
      project: p.title,
      on: from <= now,
    })),
  }
}

export function dayOf(
  projects: readonly ProjectSummary[],
  islands: readonly Island[],
  me: string | null,
  now: Date,
): Day {
  const tasks = islands.flatMap((i) => i.tasks)
  const mine = tasks.filter((t) => me !== null && t.by?.kind === 'person' && t.by.id === me)
  return {
    ...meetsOf(projects, now),
    within: projects.flatMap((p) =>
      p.room && p.room.people.length > 0
        ? [{ projectId: p.projectId, project: p.title, people: p.room.people.map(shortName) }]
        : [],
    ),
    mine: [...mine.filter((t) => t.standing === 'moving'), ...mine.filter((t) => t.standing === 'planned')].map(
      ({ key, title, standing }) => ({ key, title, moving: standing === 'moving' }),
    ),
  }
}

/** «Inés», «Inés and Marco», «Inés, Marco and 2 more». */
export function peopleWords(people: readonly string[]): string {
  const [a = '', b = ''] = people
  if (people.length < 2) return a
  return people.length === 2 ? `${a} and ${b}` : `${a}, ${b} and ${String(people.length - 2)} more`
}
