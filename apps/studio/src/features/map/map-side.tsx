// What was pressed on the map (docs/plans/project-map.md): a task with what it waits on, a decision answered right there, or
// a report with the way into it. It is written on the piece itself, which grows for it (page.ts). The research Sophia is
// doing is read beside the map, which moves over to make room, until it is the report.
import { useEffect, useRef, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Icon, Tip } from '@sophia/ui'
import type { NativeTask, ReportSource } from '@sophia/contracts'
import { finishTask } from '../../api/tasks.ts'
import { useAdmission, type AdmissionState } from '../../api/useAdmission.ts'
import type { ProjectTask } from '../../api/vision.ts'
import { cameFor } from '../../app/came.ts'
import type { Identity } from '../../app/dev-identity.ts'
import { useMembership } from '../access/useAccess.ts'
import { isFinished } from '../home/finished.ts'
import { safeHref } from '../artifacts/markdown.ts'
import { hostOf, sourceTitle } from '../artifacts/report-view.ts'
import { nativeTaskDetailKey, useOwnedTaskDetail } from '../artifacts/task-detail.ts'
import { taskChanged } from '../artifacts/task-cache.ts'
import { mayAssign, mayFinish } from '../artifacts/task-view.ts'
import { useDocumentViewer } from '../artifacts/viewer-context.ts'
import { WorkCard } from '../artifacts/WorkCard.tsx'
import { useProjectGo } from '../studio/project-go.tsx'
import { Decision } from '../work/planning/Decision.tsx'
import type { ReadBoard } from '../work/planning/ServedWork.tsx'
import { TaskActs } from './acts.tsx'
import type { Lit } from './around-view.tsx'
import type { Spot } from './map-layout.ts'
import type { Island, Piece, ReportPiece, TaskPiece } from './map-model.ts'
import { useTall, type Pages } from './use-page.ts'
import { lying, sized } from './words.ts'

export interface SideProps {
  piece: Piece
  island: Island
  projectId: string
  identity: Identity
  canAct: boolean
  board: ReadBoard | undefined
  /** A finished report's sources: undefined while they are read. */
  sources: readonly ReportSource[] | undefined
  /** They couldn't be read: how to read them again. */
  readsAgain: (() => void) | null
  /** The research this piece comes from, while Sophia is at it. */
  task: NativeTask | undefined
  /** The finished research a report came from. */
  from: NativeTask | undefined
  /** The project's own records among the sources, by their place on the map. */
  own: ReadonlyMap<string, string>
  /** The source pointed at, in the list or on the map. */
  lit: Lit
  onOpen: (key: string) => void
  onClose: () => void
  /** Tasks is the section it is open in, whose list then has the rest of it. */
  inTasks: boolean
  /** Said before going to a task in Tasks. */
  onTask: () => void
  /** Where it opened as its own page: what stands there, how high its top is, how much of what it cites
   * stands around it, and what is told how tall it is. */
  page?: { spot: Spot; z: number; flat: boolean; around: number; pages: Pages } | undefined
}

/** Written on the piece itself, and gone wherever it goes. */
const writtenOn = ({ spot, z, flat, pages }: NonNullable<SideProps['page']>) => ({
  ...lying(spot, z, 'middle'),
  ...sized(spot),
  'data-rides': spot.piece.key,
  'data-place': flat || undefined,
  style: { width: spot.w, maxHeight: pages.most },
})

const NOBODY = () => undefined

export function MapSide(props: SideProps) {
  const { piece, island, onClose, task, page } = props
  const head = useRef<HTMLHeadingElement>(null)
  const side = useRef<HTMLElement>(null)
  useTall(side, page ? piece.key : null, page?.pages.sized ?? NOBODY)
  const working = piece.kind === 'making' || task !== undefined
  // What was opened takes the focus, so a screen reader and the keyboard go on from it; so does what
  // takes the place of what they were on: a report where its research was, a decision once it is answered.
  useEffect(() => head.current?.focus({ preventScroll: true }), [piece.key])
  useEffect(() => {
    if (document.activeElement === document.body) head.current?.focus({ preventScroll: true })
  }, [working, piece.standing])
  return (
    <aside
      ref={side}
      className={page ? 'map-side map-page' : 'map-side'}
      data-own
      data-kind={piece.kind}
      data-standing={piece.standing}
      aria-labelledby="map-side-title"
      {...(page && writtenOn(page))}
    >
      <header>
        <span className="map-side-where">{island.title}</span>
        <button type="button" className="round has-tip" aria-label="Close" onClick={onClose}>
          <Icon name="close" />
          <Tip label="Close" keys="Esc" side="bottom" align="end" />
        </button>
      </header>
      <div className="map-side-body" key={working ? 'work' : piece.key}>
        <h2 id="map-side-title" ref={head} tabIndex={-1}>
          {working ? 'Sophia’s research' : piece.title}
        </h2>
        <SideBody {...props} />
      </div>
    </aside>
  )
}

function SideBody(props: SideProps) {
  const { piece, task, projectId, identity, canAct } = props
  const at = task ?? (piece.kind === 'making' ? piece.task : undefined)
  if (at)
    return (
      <ul className="tasks map-side-work">
        <WorkCard task={at} projectId={projectId} identity={identity} canAct={canAct} />
      </ul>
    )
  if (piece.kind === 'task')
    return piece.todo ? <TodoSide {...props} piece={piece} todo={piece.todo} /> : <TaskSide {...props} piece={piece} />
  return piece.kind === 'report' ? <ReportSide {...props} piece={piece} /> : null
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="map-fact">
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** What a task's own decision asked: open for this person, or answered, so the result is left where the question was. */
function decisionAbout(piece: TaskPiece, board: ReadBoard | undefined) {
  const about = board?.goals.flatMap((g) => g.decisions).filter((d) => d.work_id === piece.id) ?? []
  return about.find((d) => d.decision_id === piece.decisionId) ?? about.find((d) => d.state === 'accepted')
}

function TaskSide({ piece, island, projectId, board, inTasks, onTask }: SideProps & { piece: TaskPiece }) {
  const decision = decisionAbout(piece, board)
  // What a tool of theirs asks to run: it is reviewed whole in Tasks, never allowed from here.
  const request = decision ? null : piece.asks
  return (
    <>
      <p className="map-side-standing" data-standing={piece.standing}>
        <span className="piece-mark" data-standing={piece.standing} />
        {piece.note}
      </p>
      {board && decision && (
        <Decision
          decision={decision}
          people={board.people}
          now={board.now}
          viewerId={board.viewerId}
          onDecide={board.coverage === 'unavailable' ? undefined : board.ports.decide}
        />
      )}
      {request && <p className="map-side-ask">{request}</p>}
      <TaskFacts piece={piece} />
      <TaskActs taskId={piece.id} goalId={island.id} {...{ projectId, board }} />
      <InTasks id={piece.id} request={request !== null} {...{ inTasks, onTask }} />
    </>
  )
}

/** As their Home has it, where they see it done. */
const mineOf = (of: string, { taskId, text, revision = 0 }: ProjectTask) => ({
  id: taskId,
  of,
  title: text,
  moving: false,
  given: { by: null, revision },
})

type Shown = Pick<ProjectTask, 'taskId' | 'revision'>
/** What became of saying it is done; nothing while it goes. */
const saidOf = (state: AdmissionState<Shown, ProjectTask>): string =>
  state.status === 'unknown'
    ? 'We couldn’t confirm it was saved. Try again: it’s safe.'
    : state.status === 'rejected'
      ? state.error.message
      : ''

/** One that people gave each other: whose it is, and that it is done is said here, as it was shown. */
function TodoSide({
  piece,
  todo,
  projectId,
  identity,
  inTasks,
  onTask,
}: SideProps & { piece: TaskPiece; todo: ProjectTask }) {
  const client = useQueryClient()
  const { data: me } = useMembership(projectId, identity.name, identity.token)
  const { state, send } = useAdmission<Shown, ProjectTask>((key, shown) =>
    finishTask(identity.token, projectId, shown, key),
  )
  const sending = state.status === 'sending'
  const { taskId, revision } = todo
  const finish = async () => {
    if (sending) return
    const done = await send(revision === undefined ? { taskId } : { taskId, revision })
    if (done) {
      taskChanged(client, done, { projectId, viewer: identity.name })
      if (cameFor(projectId)?.todoId === taskId) isFinished({ task: mineOf(projectId, todo), at: 0, stands: 'done' })
    }
    // It may have changed meanwhile: it is read again as it is now.
    else void client.invalidateQueries({ queryKey: ['vision', 'tasks', 'given', projectId] })
  }
  return (
    <>
      <p className="map-side-standing" data-standing={piece.standing}>
        <span className="piece-mark" data-standing={piece.standing} />
        {piece.note}
      </p>
      <dl>
        <Fact label="Assigned to">{piece.doer ?? 'Nobody yet'}</Fact>
      </dl>
      <div className="map-side-todo">
        {me && mayFinish(todo, me.actorId, me.role, true) && (
          <button type="button" className="pill primary" aria-busy={sending || undefined} onClick={() => void finish()}>
            {sending ? 'Marking it as done…' : 'Mark as done'}
          </button>
        )}
        {me && mayAssign(me.role) && piece.standing !== 'done' && (
          <InTasks
            todo
            id={taskId}
            request={false}
            says={piece.doer ? 'Assign it to someone else' : 'Assign it to someone'}
            {...{ inTasks, onTask }}
          />
        )}
      </div>
      {piece.standing !== 'done' && <p className="map-side-means">Everyone in the project will see it’s done.</p>}
      <p className="map-side-said" role="status">
        {saidOf(state)}
      </p>
    </>
  )
}

const TaskFacts = ({ piece }: { piece: TaskPiece }) => (
  <dl>
    {piece.asks && piece.doer && <Fact label="With">{piece.doer}</Fact>}
    {piece.waits && <Fact label="Waits on">{piece.waits}</Fact>}
    {piece.said && <Fact label="Last heard">{piece.said}</Fact>}
  </dl>
)

export function InTasks({
  id,
  request,
  todo = false,
  says,
  inTasks,
  onTask,
}: { id: string; request: boolean; todo?: boolean; says?: string } & Pick<SideProps, 'inTasks' | 'onTask'>) {
  const go = useProjectGo()
  if (!go) return null
  return (
    <button
      type="button"
      className={request ? 'pill primary' : 'pill'}
      onClick={() => {
        onTask()
        go(todo ? { view: 'work', todoId: id } : { view: 'work', taskId: id })
      }}
    >
      {says ?? `${request ? 'Review it' : 'Open'} in ${inTasks ? 'the full view' : 'Tasks'}`}
    </button>
  )
}

/** The question a report answers, from its research. */
function Answers({ from, projectId, identity }: { from: NativeTask } & Pick<SideProps, 'projectId' | 'identity'>) {
  const queryKey = nativeTaskDetailKey(projectId, from, identity.name)
  const { detail } = useOwnedTaskDetail({ queryKey, projectId, taskId: from.id, identity })
  const question = detail?.research?.question
  return question ? <Fact label="Answers">{question}</Fact> : null
}

function ReportSide({
  piece,
  sources,
  readsAgain,
  own,
  lit,
  onOpen,
  from,
  projectId,
  identity,
  page,
}: SideProps & { piece: ReportPiece }) {
  const viewer = useDocumentViewer()
  return (
    <>
      <p className="map-side-standing">
        {[piece.note, piece.versionNumber > 1 ? `Version ${String(piece.versionNumber)}` : null]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {viewer && (
        <button type="button" className="pill primary" onClick={() => viewer.open({ artifactId: piece.artifactId })}>
          Read the report
        </button>
      )}
      <dl>{from && <Answers {...{ from, projectId, identity }} />}</dl>
      <Cites {...{ piece, sources, readsAgain, own, lit, onOpen }} around={page?.around ?? 0} />
    </>
  )
}

/** What it cites: a page opens in its own tab; one of the project's own records is gone to on the map. */
function Cites({
  piece,
  sources,
  readsAgain,
  own,
  lit,
  onOpen,
  around,
}: Pick<SideProps, 'sources' | 'readsAgain' | 'own' | 'lit' | 'onOpen'> & { piece: ReportPiece; around: number }) {
  if (!sources && readsAgain)
    return (
      <p className="unsure" role="status">
        Couldn’t read what it cites.{' '}
        <button type="button" className="text-button" onClick={readsAgain}>
          Try again
        </button>
      </p>
    )
  if (!sources) return piece.cited > 0 ? <p className="read-note">Reading what it cites…</p> : null
  if (sources.length === 0) return null
  const rests = `Rests on ${String(sources.length)} ${sources.length === 1 ? 'source' : 'sources'}`
  // They are all around it, each by its thread: said again they would only be a list.
  if (around >= sources.length) return <p className="map-rests">{rests}</p>
  return (
    <section className="map-cites" aria-label="What it cites">
      <h3>{rests}</h3>
      <ul>
        {sources.map((s) => {
          const [key, href] = [own.get(s.sourceId), s.url ? safeHref(s.url) : null]
          return (
            <li
              key={s.sourceId}
              data-lit={lit.id === s.sourceId || undefined}
              onPointerEnter={() => lit.set(s.sourceId)}
              onPointerLeave={() => lit.set(null)}
              onFocus={() => lit.set(s.sourceId)}
              onBlur={() => lit.set(null)}
            >
              {key ? (
                <button type="button" className="text-button" onClick={() => onOpen(key)}>
                  {sourceTitle(s)}
                </button>
              ) : href ? (
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {sourceTitle(s)}
                </a>
              ) : (
                <span>{sourceTitle(s)}</span>
              )}
              <span className="map-cites-from">{s.url ? hostOf(s.url) : 'From the project'}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
