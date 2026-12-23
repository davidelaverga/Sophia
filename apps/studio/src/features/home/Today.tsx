// The person's day (../map/day.ts): what is next and in how long, what else there is today, and what they have under way.
import { inWords, type Day, type Meets } from '../map/day.ts'
import { TaskMark } from './Marks.tsx'

const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long' })
const MOST = { meets: 3, mine: 4 }

const Next = ({ meets: { title, project, at, on }, now, today }: { meets: Meets; now: Date; today: boolean }) => (
  <p className="hb-next">
    <strong>{title}</strong>
    <span>{on ? 'Now' : today ? inWords(at, now) : at.day}</span>
    <em>{project}</em>
  </p>
)

export function Today({ day: { meets, today, mine }, now }: { day: Day; now: Date }) {
  const [next, ...later] = meets
  return (
    <section className="hb-piece hb-today" aria-label="Today">
      <p className="hb-date">
        <b>{now.getDate()}</b>
        <span>
          {DAY.format(now)}
          <br />
          {MONTH.format(now)}
        </span>
      </p>
      {next ? <Next meets={next} {...{ now, today }} /> : <p className="hb-next">Nothing planned</p>}
      {later.length > 0 && (
        <ul>
          {later.slice(0, MOST.meets).map(({ id, at, title }) => (
            <li key={id}>
              <time>{at.clock}</time>
              <span>{title}</span>
            </li>
          ))}
        </ul>
      )}
      {mine.length > 0 && (
        <>
          <h2>Your tasks</h2>
          <ul>
            {mine.slice(0, MOST.mine).map(({ key, title, moving }) => (
              <li key={key}>
                <TaskMark moving={moving} />
                <span>{title}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
