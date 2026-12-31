// The person's day (../map/day.ts): what is next and in how long, what else there is today, and what they have under way. A
// meeting is pressed to see to its room, and a task to open it where it is.
import { useState } from 'react'
import { inWords, type Day, type Meets, type Mine } from '../map/day.ts'
import { isMarked, useFinished, withFinished, type Shown, type Stands } from './finished.ts'
import { TaskMark, Ticks } from './Marks.tsx'
import type { Finishes } from './use-finish.ts'

const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long' })
const MOST = { meets: 3, mine: 4 }

interface Props {
  day: Day
  /** What is on it is known. */
  known: boolean
  /** Whoever is beginning is told what it is for. */
  begun: boolean
  /** The meeting there is stands first, on a piece of its own; whether another comes after it nobody told us. */
  leads: boolean
  now: Date
  onEnter: (projectId: string, from: HTMLElement) => void
  onTask: (task: Mine) => void
  finishes: Finishes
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
    data-item="meets:0"
    data-about={projectId}
    onClick={(e) => onEnter(projectId, e.currentTarget)}
  >
    <strong>{title}</strong>
    <span>{on ? 'Now' : today ? inWords(at, now) : `${at.day}, ${at.clock}`}</span>
    <em>{project}</em>
  </button>
)

interface RowProps extends Shown {
  at: number
  finishes: Finishes
  onTask: (task: Mine) => void
}

/** One that people gave each other is finished by its ring, and taken back by it for as long as nobody was told. */
function Tick({ task, is, at, finishes: { finish, undo } }: Omit<RowProps, 'onTask'>) {
  const marked = is !== null && isMarked(is)
  const told = marked && is.stands !== 'undoes'
  return (
    <button
      type="button"
      className="hb-tick"
      aria-label={`Mark “${task.title}” as done`}
      aria-pressed={marked}
      aria-disabled={told || undefined}
      onClick={() => {
        if (!marked) finish(task, at)
        else if (!told) undo(task.id)
      }}
    >
      <Ticks done={marked} />
    </button>
  )
}

/** What became of it; that everyone sees it is said once the service has answered so. */
const SAYS: Readonly<Record<Stands, string>> = {
  undoes: 'Done',
  told: 'Done',
  done: 'Done. Everyone in the project sees it.',
  unsure: 'We couldn’t confirm it was saved.',
  refused: 'It wasn’t saved.',
}

/** The one thing there is to press for it, if any. It goes as it is pressed, and what was pressed first is still there. */
function Act({ says, onAct }: { says: string; onAct: () => void }) {
  const press = (button: HTMLElement) => {
    button.closest('li')?.querySelector<HTMLElement>('.hb-tick')?.focus()
    onAct()
  }
  return (
    <button type="button" onClick={(e) => press(e.currentTarget)}>
      {says}
    </button>
  )
}

/** Under it once it was marked: what became of it, with the way back while there is one, or to send it again. */
const Said = ({ stands, onUndo, onAgain }: { stands: Stands; onUndo: () => void; onAgain: () => void }) => (
  <p className="hb-undo" role="status">
    {SAYS[stands]}
    {stands === 'undoes' && <Act says="Undo" onAct={onUndo} />}
    {(stands === 'unsure' || stands === 'refused') && <Act says="Try again" onAct={onAgain} />}
  </p>
)

function Row({ onTask, ...row }: RowProps) {
  const { task, is, at, finishes } = row
  const by = is ? null : task.given?.by
  return (
    <li data-done={(is && isMarked(is)) || undefined} data-item={`task:${String(at)}`}>
      {task.given && <Tick {...row} />}
      <button type="button" className="hb-task" data-about={task.of} onClick={() => onTask(task)}>
        {!task.given && <TaskMark moving={task.moving} />}
        <span>
          {task.title}
          {by && <em>{`Added by ${by}`}</em>}
        </span>
      </button>
      {is && (
        <Said stands={is.stands} onUndo={() => finishes.undo(task.id)} onAgain={() => finishes.finish(task, at)} />
      )}
    </li>
  )
}

/** Theirs, whoever gave them; as many as there is room for, and the rest where they are asked for. */
function Tasks({ mine, finishes, onTask }: { mine: readonly Mine[] } & Pick<Props, 'onTask' | 'finishes'>) {
  const [all, setAll] = useState(false)
  const tasks = withFinished(mine, useFinished())
  const shown = all ? tasks : tasks.slice(0, MOST.mine)
  const more = tasks.length - shown.length
  if (tasks.length === 0) return null
  return (
    <>
      <h2>Your tasks</h2>
      <ul>
        {shown.map((one, i) => (
          <Row key={one.task.id} {...one} at={i} {...{ finishes, onTask }} />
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

export function Today({ day: { meets, today, mine }, finishes, known, begun, leads, now, onEnter, onTask }: Props) {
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
      {known && !next && !leads && (
        <p className="hb-next">{begun ? 'Your meetings and tasks appear here' : 'No meetings planned'}</p>
      )}
      {later.length > 0 && (
        <ul className="hb-later">
          {later.slice(0, MOST.meets).map(({ id, at, title, projectId }, i) => (
            <li key={id} data-item={`meets:${String(i + 1)}`}>
              <button type="button" data-about={projectId} onClick={(e) => onEnter(projectId, e.currentTarget)}>
                <time>{at.clock}</time>
                <span>{title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {known && <Tasks {...{ mine, finishes, onTask }} />}
    </section>
  )
}
