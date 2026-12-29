// What is said on the room as it is seen from over it (order-above.ts): the names of what is in front on its table, and of any
// other under the pointer; and, gone down to one pile, what is there now, how it is answered, and what waits for it. The
// room says the rest. An answer is given there by the Work view's own rules, and from it one goes on to the next.
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Icon } from '@sophia/ui'
import type { Order } from '../../app/map.ts'
import type { ReadBoard } from '../work/planning/ServedWork.tsx'
import { useProjectGo } from '../studio/project-go.tsx'
import { Choices, NOTHING_MORE, WhoHas, type Project } from './answering.tsx'
import { askOf, standsSaid, underNow, type GoalNow } from './held-up.ts'
import type { Land } from './map-layout.ts'
import type { Island, Piece, TaskPiece } from './map-model.ts'
import { InTasks } from './map-side.tsx'
import { linkTo } from './set/way-to.ts'
import type { Above, OnTable, Opened, Over } from './order-above.ts'
import { useDeciding } from './set/deciding.ts'
import { newReports } from './set/afar-news.ts'
import { useGrows } from './use-grows.ts'
import { placed } from './words.ts'
import { roomNow } from './world/world.ts'
import './above.css'

export interface AboveProps {
  above: Above
  lands: readonly Land[]
  project: Project
  board: ReadBoard | undefined
  /** The other goals that wait for this person, in the order they are gone through. */
  others: readonly GoalNow[]
  onEnter: (id: string) => void
  onOpen: (piece: Piece) => void
  onOver: (land: Land | null) => void
  /** Of what is new, what the shelves have: how many, and where they are. */
  shelf: { count: number; at: { x: number; y: number; z: number } } | null
  /** Up again, to all of it. */
  onOut: () => void
  /** A command is about to be gone to, where it is allowed. */
  onReview: () => void
}

const of = (name: string, n: number | string): CSSProperties => ({ ['--' + name]: n })

/** One pile, and before it the name of its goal: all of it is one press. */
function OnTheTable({
  on: { goal, x, y, size, room, tall, named, side },
  least,
  land,
  onEnter,
  onOver,
}: { on: OnTable; least: number; land: Land | undefined } & Pick<AboveProps, 'onEnter' | 'onOver'>) {
  const { island, pace } = goal
  const says = standsSaid(goal)
  const over = (is: boolean) => () => onOver(is && land ? land : null)
  return (
    <li>
      <button
        type="button"
        className="above-goal"
        data-island={island.id}
        data-pace={pace}
        data-named={named || undefined}
        {...placed({ x, y: y + 52 * size })}
        style={{
          ...of('size', size),
          ...of('room', room),
          ...of('tall', tall),
          ...of('side', side),
          ...of('least', least),
        }}
        aria-label={`${island.title}. ${says}`}
        onClick={() => onEnter(island.id)}
        onPointerEnter={over(true)}
        onPointerLeave={over(false)}
        onFocus={over(true)}
        onBlur={over(false)}
      >
        <span className="above-name">
          <b>{island.title}</b>
          <span className="above-says">{says}</span>
        </span>
      </button>
    </li>
  )
}

/** What a task that can't begin yet says beside its slab: that it comes after this one, or only that nobody began it. */
const Waits = ({ over: { piece, waits }, onOpen }: { over: Over } & Pick<AboveProps, 'onOpen'>) => (
  <button type="button" className="above-over" data-key={piece.key} onClick={() => onOpen(piece)}>
    <b>{piece.title}</b>
    <span>{waits ? 'Can begin after this' : 'Not started'}</span>
  </button>
)

/** On a phone, what waits for it is said with it. */
function WaitingFor({ over, more }: Opened) {
  const all = over.filter((o) => o.waits)
  const [first] = all
  if (!first) return null
  const others = all.length - 1 + (more?.count ?? 0)
  return (
    <p className="above-waiting">
      {`“${first.piece.title}”${others > 0 ? ` and ${String(others)} more` : ''} can begin after this`}
    </p>
  )
}

/** What is there now: what it asks and how that is answered, or who has it. */
function TaskNow({
  task,
  project,
  board,
  onReview,
}: { task: TaskPiece } & Pick<AboveProps, 'project' | 'board' | 'onReview'>) {
  const { asking, choose } = useDeciding(project, board, task.decisionId, NOTHING_MORE)
  const ask = askOf(task)
  if (!ask)
    return (
      <>
        <h3>{task.title}</h3>
        <p className="above-under">
          <WhoHas task={task} />
          {underNow(task)}
        </p>
      </>
    )
  return (
    <>
      <p className="above-for">{task.title}</p>
      <h3>{ask.call}</h3>
      {ask.code && <code>{ask.code}</code>}
      {ask.code && <InTasks id={task.id} request inTasks={false} onTask={onReview} />}
      {asking && <Choices {...{ asking, choose }} />}
      <span className="above-became" role="status">
        {asking?.says}
      </span>
    </>
  )
}

/** Where one goes from here: to the next that waits, first once this one is answered; or, with none left, up again. */
function GoesOn({
  goal,
  answered,
  others,
  onEnter,
  onOut,
}: { goal: GoalNow; answered: boolean } & Pick<AboveProps, 'others' | 'onEnter' | 'onOut'>) {
  const go = useProjectGo()
  const [next] = others
  const { id } = goal.island
  return (
    <div className="above-on">
      {next ? (
        <button
          type="button"
          className="above-next"
          data-first={answered || undefined}
          onClick={() => onEnter(next.island.id)}
        >
          <span>Next:</span>
          <b>{next.island.title}</b>
          <Icon name="chevron" size={14} />
        </button>
      ) : (
        answered && (
          <button type="button" className="above-next" data-first onClick={onOut}>
            <b>That was the last one</b>
            <Icon name="chevron" size={14} />
          </button>
        )
      )}
      {go && goal.island.goal && (
        <button type="button" className="above-whole" onClick={() => go({ view: 'goals', goalId: id })}>
          See in Goals
        </button>
      )}
    </div>
  )
}

/** One pile from near. */
function Near({ open, project, board, others, onOpen, onEnter, onOut, onReview }: AboveProps & { open: Opened }) {
  const { goal, x, y, z, over, more } = open
  const { tip, island, pace } = goal
  // It waited for this person as they came to it, and no longer does.
  const [waited, was] = useState<string | null>(null)
  const yours = pace === 'yours'
  if (yours && waited !== island.id) was(island.id)
  const answered = waited === island.id && !yours
  // She has it: her light goes out over the table once.
  useEffect(() => {
    if (answered) roomNow()?.scene.rings()
  }, [answered])
  const beside = (high: number) => placed({ x: x + 26, y }, high)
  const card = useRef<HTMLElement>(null)
  useGrows(card, island.id)
  return (
    <div className="above-near" key={island.id}>
      <ul aria-label="What comes after it">
        {over.map((one) => (
          <li key={one.piece.key} className="above-beside" data-over="" {...beside(one.z)}>
            <Waits over={one} onOpen={onOpen} />
          </li>
        ))}
        {more && (
          <li className="above-beside" data-over="" {...beside(more.z)}>
            <span className="above-more">{`${String(more.count)} more after those`}</span>
          </li>
        )}
      </ul>
      <div className="above-beside" data-now="" {...beside(z)}>
        <article ref={card} className="above-card" data-pace={pace} aria-label={tip?.title ?? island.title}>
          <div className="above-now" key={`${tip?.key ?? ''}${pace}`}>
            {tip ? <TaskNow task={tip} {...{ project, board, onReview }} /> : <h3>{standsSaid(goal)}</h3>}
          </div>
          <WaitingFor {...open} />
          <GoesOn {...{ goal, answered, others, onEnter, onOut }} />
        </article>
      </div>
    </div>
  )
}

/** However small the window is, a name has so many pixels: fewer where there are three of them. */
const LEAST = { few: 164, many: 150 }

export function AboveView(props: AboveProps) {
  const { above, lands, shelf, onEnter, onOver } = props
  const least = above.goals.filter((g) => g.named).length > 2 ? LEAST.many : LEAST.few
  if (above.open) return <Near open={above.open} {...props} />
  return (
    <ul className="above" aria-label="Goals on the table">
      {above.behind && (
        <li className="above-behind" {...placed({ x: 0, y: above.behind.y })}>
          <span>{`${String(above.behind.count)} more ${above.behind.count === 1 ? 'goal' : 'goals'}`}</span>
        </li>
      )}
      {shelf && (
        <li className="above-behind" data-new="" {...placed(shelf.at, shelf.at.z)}>
          <span>{newReports(shelf.count)}</span>
        </li>
      )}
      {above.goals.map((on) => (
        <OnTheTable
          key={on.goal.island.id}
          on={on}
          least={least}
          land={lands.find((l) => l.island.id === on.goal.island.id)}
          {...{ onEnter, onOver }}
        />
      ))}
    </ul>
  )
}

const SINCE = ' since you last looked'
const GoesTo = ({ to, says }: { to: Order; says: string }) => (
  <button type="button" data-on="" onClick={() => linkTo(to)?.click()}>
    {/* On a phone only what there is: since when is what Updates says. */}
    <span>
      {says.replace(SINCE, '')}
      {says.endsWith(SINCE) && <span className="above-since">{SINCE}</span>}
    </span>
    <Icon name="chevron" size={12} />
  </button>
)

/** At the head of all of it: what it says of this person's; what is new, for the window it is left by is behind the eye; and
 * that the table holds only so many. */
export function HeadAbove({ says, beyond, news }: { says: string; beyond: number; news: string | null }) {
  return (
    <div className="above-head" data-says="" key={says}>
      <h2>{says}</h2>
      <p>
        {news && <GoesTo to="updates" says={news} />}
        {beyond > 0 && <GoesTo to="goals" says={`${String(beyond)} more in Goals`} />}
      </p>
    </div>
  )
}

/** How far it is; and how much of it is under way, for that is in the pile too. */
function farSaid({ done, total, tasks }: Island): string {
  const moves = tasks.filter((t) => t.standing === 'moving').length
  const far = `${String(done)} of ${String(total)} ${total === 1 ? 'task' : 'tasks'} done`
  return moves > 0 ? `${far}, ${String(moves)} under way` : far
}

/** At the head of a goal gone down to: its name, how far it is, and the way up. */
export const HeadNear = ({ goal: { island }, onOut }: { goal: GoalNow; onOut: () => void }) => (
  <div className="above-head" data-heart={island.id} tabIndex={-1}>
    <h2>{island.title}</h2>
    <p>
      <button type="button" onClick={onOut}>
        <Icon name="chevron" size={12} />
        Map
      </button>
      {island.total > 0 && <span>{farSaid(island)}</span>}
    </p>
  </div>
)
