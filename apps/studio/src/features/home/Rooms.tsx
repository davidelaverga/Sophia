// Where people are, as Home has it: who is in a room right now, or when one meets next, and every project with how far it is.
// No room is seen here: it comes as one goes in, out of what was pressed (moves.ts).
import type { ProjectSummary } from '@sophia/contracts'
import { peopleWords, soonWords } from '../map/day.ts'
import type { Shelved } from '../map/shelf.ts'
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
        Join<span> the meeting</span>
      </span>
    </button>
  )
}

const saysOf = ({ room, nextSession, members }: ProjectSummary, now: Date): string =>
  room && room.people.length > 0
    ? `${String(room.people.length)} in the room`
    : nextSession
      ? soonWords(nextSession.startsAt, now)
      : `${String(members)} ${members === 1 ? 'member' : 'members'}`

/** A count stays with what it counts, where the line is broken. */
const whole = (words: string) => (/^\d/u.test(words) ? words.replace(/(?<!,) /gu, '\u00a0') : words)

interface ProjectsProps {
  projects: readonly ProjectSummary[]
  /** Their goals, once they are read. */
  shelved: readonly Shelved[]
  now: Date
  /** Whoever is beginning is told what each one is. */
  begun: boolean
  /** What changed in each since they last had it open, by its place in the list; null where nothing did. */
  changed: readonly (string | null)[]
  onEnter: Enter
}

function farOf({ islands }: Pick<Shelved, 'islands'>): number {
  const [done, total] = islands.reduce(([a, b], i) => [a + i.done, b + i.total], [0, 0])
  return total > 0 ? done / total : 0
}

export function Projects({ projects, shelved, now, begun, changed, onEnter }: ProjectsProps) {
  if (projects.length === 0) return null
  return (
    <section className="hb-piece hb-projects" data-moves="projects" aria-label="Your projects">
      <ul>
        {projects.map((project, i) => (
          <li key={project.projectId}>
            <button
              type="button"
              data-about={project.projectId}
              onClick={(e) => onEnter(project.projectId, e.currentTarget)}
              data-live={(project.room?.people.length ?? 0) > 0 || undefined}
            >
              <Far is={farOf(shelved[i] ?? { islands: [] })} />
              <strong>{project.title}</strong>
              <span>{saysOf(project, now)}</span>
              {changed[i] && <em>{whole(changed[i])}</em>}
            </button>
          </li>
        ))}
      </ul>
      {begun && <p className="hb-for">Open a project to enter its room</p>}
    </section>
  )
}
