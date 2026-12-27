// Where people are, as Home has it: who is in a room right now, or when one meets next, and every project with how far it is.
// No room is seen here: it comes as one goes in, out of what was pressed (moves.ts).
import type { ProjectSummary } from '@sophia/contracts'
import { peopleWords, soonWords } from '../map/day.ts'
import { doneOf } from '../map/map-model.ts'
import { SINCE } from './changed.ts'
import type { Shelved } from '../map/shelf.ts'
import { farOf } from './far.ts'
import type { Given } from './tasks-of.ts'
import { shortName } from '../voice/room-view.ts'
import { Faces, Far } from './Marks.tsx'

type Enter = (projectId: string, from: HTMLElement) => void

/** People are in it now: they are who one sees. */
export function Live({ project, onEnter }: { project: ProjectSummary; onEnter: Enter }) {
  const { projectId, title, room } = project
  const people = (room?.people ?? []).map(shortName)
  return (
    <button
      type="button"
      className="hb-piece hb-live"
      data-moves="live"
      data-about={projectId}
      onClick={(e) => onEnter(projectId, e.currentTarget)}
    >
      <Faces of={people} />
      <strong>{`${peopleWords(people)} ${people.length > 1 ? 'are' : 'is'} meeting`}</strong>
      <span>{title}</span>
      <span className="hb-go">
        Join<span> the call</span>
      </span>
    </button>
  )
}

/** Who is in it, unless that is said beside this; when one meets; else how far it is, which is what its ring is. */
function saysOf({ room, nextSession }: ProjectSummary, far: { done: number; total: number }, now: Date, live: boolean) {
  const people = room?.people.length ?? 0
  if (people > 0 && !live) return `${String(people)} in the room`
  if (nextSession && !live) return soonWords(nextSession.startsAt, now)
  return far.total > 0 ? doneOf(far) : ''
}

/** A count stays with what it counts, where the line is broken. */
const whole = (words: string) =>
  words.startsWith(SINCE) ? SINCE + words.slice(SINCE.length).replace(/(?<!,) /gu, '\u00a0') : words

interface ProjectsProps {
  projects: readonly ProjectSummary[]
  /** Their goals, once they are read. */
  shelved: readonly Shelved[]
  /** What people gave each other in each, by its place in the list. */
  tasks: readonly Given[]
  now: Date
  /** Whoever is beginning is told what each one is. */
  begun: boolean
  /** What changed in each since they last had it open, by its place in the list; null where nothing did. */
  changed: readonly (string | null)[]
  /** The one whose meeting has a piece of its own beside this. */
  live: string | null
  onEnter: Enter
}

export function Projects({ projects, shelved, tasks, now, begun, changed, live, onEnter }: ProjectsProps) {
  if (projects.length === 0) return null
  return (
    <section className="hb-piece hb-projects" data-moves="projects" aria-label="Your projects">
      <ul>
        {projects.map((project, i) => {
          const far = farOf(shelved[i]?.islands ?? [], tasks[i])
          return (
            <li key={project.projectId}>
              <button
                type="button"
                data-about={project.projectId}
                data-item={`project:${String(i)}`}
                onClick={(e) => onEnter(project.projectId, e.currentTarget)}
                data-live={(project.room?.people.length ?? 0) > 0 || undefined}
              >
                <Far is={far.total > 0 ? far.done / far.total : 0} />
                <strong>{project.title}</strong>
                <span>{saysOf(project, far, now, project.projectId === live)}</span>
                {changed[i] && <em>{whole(changed[i])}</em>}
              </button>
            </li>
          )
        })}
      </ul>
      {begun && <p className="hb-for">Press a project to open it</p>}
    </section>
  )
}
