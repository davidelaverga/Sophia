// The person's day (../map/day.ts): what is next and in how long, what else there is today, and what they have under way. A
// meeting is pressed to see to its room, and a task to open it where it is.
import { useState } from 'react'
import { inWords, type Day, type Meets, type Mine } from '../map/day.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { useFinished, withFinished, type Shown } from './finished.ts'
import { TaskMark, Ticks } from './Marks.tsx'
import { useFinish, type Finishes } from './use-finish.ts'

const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long' })
const MOST = { meets: 3, mine: 4 }

interface Props {
  identity: Identity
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

interface RowProps extends Shown {
  at: number
  finishes: Finishes
  onTask: (task: Mine) => void
}

/** One that people gave each other is finished by its ring, and taken back by it for as long as nobody was told. */
function Tick({ task, done, at, finishes: { finish, undo } }: Omit<RowProps, 'onTask'>) {
  const told = done !== null && !done.undoes
  return (
    <button
      type="button"
      className="hb-tick"
      aria-label={`Mark “${task.title}” as done`}
      aria-pressed={done !== null}
      aria-disabled={told || undefined}
      onClick={() => {
        if (done === null) finish(task, at)
        else if (!told) undo(task.id)
      }}
    >
      <Ticks done={done !== null} />
    </button>
  )
}

/** Under it once it is finished: that it is, and the way back while there is one. */
const Finished = ({ undoes, onUndo }: { undoes: boolean; onUndo: () => void }) => (
  <p className="hb-undo" role="status">
    {undoes ? 'Done' : 'Done. Everyone in the project sees it.'}
    {undoes && (
      <button type="button" onClick={onUndo}>
        Undo
      </button>
    )}
  </p>
)

/** Under it until then: who gave it, or that it couldn't be finished. */
function underOf({ id, given }: Mine, failed: string | null): string | null {
  if (failed === id) return 'It wasn’t saved. Mark it again.'
  return given?.by ? `Added by ${given.by}` : null
}

function Row({ onTask, ...is }: RowProps) {
  const { task, done, finishes } = is
  const under = done ? null : underOf(task, finishes.failed)
  return (
    <li data-done={done !== null || undefined}>
      {task.given && <Tick {...is} />}
      <button type="button" className="hb-task" data-about={task.of} onClick={() => onTask(task)}>
        {!task.given && <TaskMark moving={task.moving} />}
        <span>
          {task.title}
          {under && <em>{under}</em>}
        </span>
      </button>
      {done && <Finished undoes={done.undoes} onUndo={() => finishes.undo(task.id)} />}
    </li>
  )
}

/** Theirs, whoever gave them; as many as there is room for, and the rest where they are asked for. */
function Tasks({ mine, identity, onTask }: { mine: readonly Mine[] } & Pick<Props, 'onTask' | 'identity'>) {
  const [all, setAll] = useState(false)
  const finishes = useFinish(identity)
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

export function Today({ day: { meets, today, mine }, identity, known, begun, now, onEnter, onTask }: Props) {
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
      {known && <Tasks {...{ mine, identity, onTask }} />}
    </section>
  )
}
