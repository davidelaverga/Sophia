// A person's day, as Home has it (features/home, docs/plans/home-board.md): when they meet, who is in a room right
// now, and what they have under way. Only what the records say: a project's sessions, its room as the list has it, and
// the tasks whose own hand is this person's. Pure.
import type { ProjectSummary, RoomSession } from '@sophia/contracts'
import { clock, dayLabel } from '../../app/time-words.ts'
import { shortName } from '../voice/room-view.ts'
import type { ProjectTask } from '../../api/vision.ts'
import type { Island } from './map-model.ts'

export interface Meets {
  id: string
  projectId: string
  /** When: its time, the day it is on, and as the record has it. */
  at: { clock: string; day: string; from: string }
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
  /** Its record on its project's board, and that project. */
  id: string
  of: string
  title: string
  moving: boolean
  /** One that people gave each other (A39): who made it where that is someone else, and as which revision it was read. */
  given?: { by: string | null; revision: number }
}
export interface Day {
  /** Today's; or with none left today, the next one there is. */
  meets: readonly Meets[]
  today: boolean
  within: readonly Within[]
  mine: readonly Mine[]
}

export function greeting(now: Date): string {
  const hour = now.getHours()
  const part = hour < 5 || hour >= 18 ? 'evening' : hour < 12 ? 'morning' : 'afternoon'
  return `Good ${part}`
}

/** A piece is named by what it is and its record: «task:…». */
const idOf = (key: string) => key.slice(key.indexOf(':') + 1)

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString()

/** Each project's meetings from now on, by its place in the list; none for one that isn't read yet. */
type Sessions = readonly (readonly RoomSession[] | undefined)[]

/** The next one is the list's, which is the last word of it; those after it are the project's own. */
const aheadOf = ({ nextSession: next }: ProjectSummary, sessions: Sessions[number]): readonly RoomSession[] =>
  next ? [next, ...(sessions ?? []).filter((s) => s.id !== next.id && s.startsAt >= next.startsAt)] : []

function meetsOf(projects: readonly ProjectSummary[], sessions: Sessions, now: Date): Pick<Day, 'meets' | 'today'> {
  const all = projects
    .flatMap((p, i) => aheadOf(p, sessions[i]).map((s) => ({ p, s, from: new Date(s.startsAt) })))
    .filter(({ s }) => new Date(s.endsAt) > now)
    .toSorted((a, b) => a.from.getTime() - b.from.getTime())
  const todays = all.filter(({ from }) => from < now || sameDay(from, now))
  const shown = todays.length > 0 ? todays : all.slice(0, 1)
  return {
    today: todays.length > 0,
    meets: shown.map(({ p, s, from }) => ({
      id: s.id,
      projectId: p.projectId,
      at: { clock: clock(from), day: dayLabel(from, now.getTime()), from: s.startsAt },
      title: s.title,
      project: p.title,
      on: from <= now,
    })),
  }
}

/** What people gave this person to do and isn't done, the last first. */
function givenTo(me: string | null, projects: readonly ProjectSummary[], tasks: Tasks): Mine[] {
  const own = projects.flatMap(({ projectId }, i) =>
    (tasks[i] ?? []).flatMap((t) => (me !== null && t.owner === me && t.doneAt === null ? [{ of: projectId, t }] : [])),
  )
  return own
    .toSorted((a, b) => b.t.at.localeCompare(a.t.at))
    .map(({ of, t }) => ({
      id: t.taskId,
      of,
      title: t.text,
      moving: false,
      given: { by: t.by !== me && t.byName ? shortName(t.byName) : null, revision: t.revision ?? 0 },
    }))
}
/** Each project's own, by its place in the list. */
type Tasks = readonly (readonly ProjectTask[])[]

interface Records {
  projects: readonly ProjectSummary[]
  islands: readonly Island[]
  tasks?: Tasks
  sessions?: Sessions
}

export function dayOf({ projects, islands, tasks = [], sessions = [] }: Records, me: string | null, now: Date): Day {
  // Work of no goal has no project it is opened in.
  const planned = islands.flatMap((i) => (i.goal ? i.tasks.map((t) => ({ ...t, of: i.goal?.projectId ?? '' })) : []))
  const own = planned.filter((t) => me !== null && t.by?.kind === 'person' && t.by.id === me)
  const mineIn = (is: 'moving' | 'planned') =>
    own
      .filter((t) => t.standing === is)
      .map(({ key, of, title }): Mine => ({ id: idOf(key), of, title, moving: is === 'moving' }))
  return {
    ...meetsOf(projects, sessions, now),
    within: projects.flatMap((p) =>
      p.room && p.room.people.length > 0
        ? [{ projectId: p.projectId, project: p.title, people: p.room.people.map(shortName) }]
        : [],
    ),
    mine: [...mineIn('moving'), ...givenTo(me, projects, tasks), ...mineIn('planned')],
  }
}

/** «Inés», «Inés and Marco», «Inés, Marco and 2 more». */
export function peopleWords(people: readonly string[]): string {
  const [a = '', b = ''] = people
  if (people.length < 2) return a
  return people.length === 2 ? `${a} and ${b}` : `${a}, ${b} and ${String(people.length - 2)} more`
}

const MINUTE = 60_000
/** «In 25 min», «In 3 h»: how long until then. */
export function inWords({ from }: Pick<Meets['at'], 'from'>, now: Date): string {
  const minutes = Math.max(1, Math.round((new Date(from).getTime() - now.getTime()) / MINUTE))
  return minutes < 60 ? `In ${String(minutes)} min` : `In ${String(Math.round(minutes / 60))} h`
}

/** When a project next meets, short: the time where that is today, and otherwise the day. */
export function soonWords(startsAt: string, now: Date): string {
  const from = new Date(startsAt)
  if (from <= now) return 'Meeting now'
  return sameDay(from, now) ? `Today, ${clock(from)}` : dayLabel(from, now.getTime())
}
