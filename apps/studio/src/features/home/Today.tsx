// The person's day (../map/day.ts): what is next and in how long, what else there is today, and what they have under way. A
// meeting is pressed to see to its room, and a task to open it where it is.
import { inWords, type Day, type Meets } from '../map/day.ts'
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
  onTask: (projectId: string, taskId: string) => void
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
      {known && mine.length > 0 && (
        <>
          <h2>Your tasks</h2>
          <ul>
            {mine.slice(0, MOST.mine).map(({ id, of, title, moving }) => (
              <li key={id}>
                <button type="button" data-about={of} onClick={() => onTask(of, id)}>
                  <TaskMark moving={moving} />
                  <span>{title}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
