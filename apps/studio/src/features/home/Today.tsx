// The person's day (../map/day.ts): what is next and in how long, what else there is today, and what they have under way. A
// meeting is pressed to see to its room, and a task to open it where it is.
import { useState } from 'react'
import { inWords, type Day, type Meets, type Mine } from '../map/day.ts'
import { TaskMark } from './Marks.tsx'

const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long' })
const MOST = { meets: 3, mine: 4 }

interface Props {
  day: Day
  /** What is on it is known. */
  known: boolean
  /** Whoever is beginning is told what it is for. */
  begun: boolean
  now: Date
  onEnter: (projectId: string, from: HTMLElement) => void
  onTask: (task: Mine) => void
}

interface NextProps extends Pick<Props, 'onEnter' | 'now'> {
  meets: Meets
  today: boolean
}
const Next = ({ meets: { title, project, projectId, at, on }, now, today, onEnter }: NextProps) => (
  <button
    type="button"
    className="hb-next"
    data-far={!today || undefined}
    data-about={projectId}
    onClick={(e) => onEnter(projectId, e.currentTarget)}
  >
    <strong>{title}</strong>
    <span>{on ? 'Now' : today ? inWords(at, now) : `${at.day}, ${at.clock}`}</span>
    <em>{project}</em>
  </button>
)

/** Theirs, whoever gave them; as many as there is room for, and the rest where they are asked for. */
function Tasks({ mine, onTask }: { mine: readonly Mine[] } & Pick<Props, 'onTask'>) {
  const [all, setAll] = useState(false)
  const shown = all ? mine : mine.slice(0, MOST.mine)
  const more = mine.length - shown.length
  return (
    <>
      <h2>Your tasks</h2>
      <ul>
        {shown.map((task) => (
          <li key={task.id}>
            <button type="button" data-about={task.of} onClick={() => onTask(task)}>
              <TaskMark moving={task.moving} />
              <span>
                {task.title}
                {task.given?.by && <em>{`Added by ${task.given.by}`}</em>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {more > 0 && (
        <button type="button" className="hb-more" onClick={() => setAll(true)}>
          {`Show ${String(more)} more ${more === 1 ? 'task' : 'tasks'}`}
        </button>
      )}
    </>
  )
}

export function Today({ day: { meets, today, mine }, known, begun, now, onEnter, onTask }: Props) {
  const [next, ...later] = known ? meets : []
  return (
    <section className="hb-piece hb-today" data-moves="today" aria-label="Today">
      <p className="hb-date">
        <b>{now.getDate()}</b>
        <span>
          {DAY.format(now)}
          <br />
          {MONTH.format(now)}
        </span>
      </p>
      {next && <Next meets={next} {...{ now, today, onEnter }} />}
      {known && !next && (
        <p className="hb-next">{begun ? 'Your meetings and tasks appear here' : 'No meetings planned'}</p>
      )}
      {later.length > 0 && (
        <ul className="hb-later">
          {later.slice(0, MOST.meets).map(({ id, at, title, projectId }) => (
            <li key={id}>
              <button type="button" data-about={projectId} onClick={(e) => onEnter(projectId, e.currentTarget)}>
                <time>{at.clock}</time>
                <span>{title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {known && mine.length > 0 && <Tasks {...{ mine, onTask }} />}
    </section>
  )
}
