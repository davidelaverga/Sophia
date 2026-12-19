import { useId, type ComponentProps } from 'react'
import { createPortal } from 'react-dom'
import type { Goal, Membership } from '@sophia/contracts'
import type { Identity } from '../../app/dev-identity.ts'
import { Sheet } from '../../app/Sheet.tsx'
import { canInvite } from '../access/useAccess.ts'
import { TaskRow } from '../artifacts/TaskList.tsx'
import { TaskRefused } from '../artifacts/TaskRefused.tsx'
import { nativeTaskDetailKey, useOwnedTaskDetail } from '../artifacts/task-detail.ts'
import { useDocumentViewer } from '../artifacts/viewer-context.ts'
import { TaskCard } from '../conversation/TaskCard.tsx'
import { CopyLink } from '../resources/CopyLink.tsx'
import { addressOf, DECISION, GOAL, TASK, TODO } from '../resources/link.ts'
import { commandSpace } from '../resources/command-store.ts'
import { useActs } from '../resources/SessionActs.tsx'
import { Criteria } from './Criteria.tsx'
import { WorkControls } from './WorkControls.tsx'
import { Decision } from './planning/Decision.tsx'
import { Folded } from './planning/PlanNotes.tsx'
import { ProposalBand } from './planning/Proposal.tsx'
import type { ServedTaskBoard, ServedWork } from './planning/ServedWork.tsx'
import { TaskResult } from './planning/TaskResult.tsx'
import { TaskSheet } from './planning/TaskSheet.tsx'
import { WorkspaceVerdict } from './planning/WorkspaceVerdict.tsx'
import { proposed, shownPlan, type WorkPlan } from './planning/plan.ts'
import type { WorkspaceRow } from './planning/workspace-rows.ts'

export const PREFIX = { work: TASK, native: TASK, interactive: TASK, human: TODO, decision: DECISION, goal: GOAL }
export type OpenNativeResult = (projectId: string, sessionId: string, versionId: string) => void
export type NativeResultHref = (projectId: string, sessionId: string, versionId: string) => string | undefined

type Selection = { kind: keyof typeof PREFIX; id: string }

interface Shared {
  projectId: string
  identity: Identity
  membership: Membership | undefined
  board: ServedTaskBoard
  onClose: () => void
  returnTo: () => HTMLElement | null
  goal: Goal | undefined
  onSelect: (selection: Selection) => void
}

function WorkspaceSheet(props: Omit<ComponentProps<typeof Sheet>, 'id' | 'className'>) {
  const id = useId()
  return <Sheet id={id} className="workspace-task-sheet" {...props} />
}

function GoalLink({ goal, onSelect }: Pick<Shared, 'goal' | 'onSelect'>) {
  if (!goal) return null
  return (
    <p className="workspace-task-goal">
      <span className="field-label">Goal</span>{' '}
      <button className="text-button" type="button" onClick={() => onSelect({ kind: 'goal', id: goal.id })}>
        {goal.title}
      </button>
    </p>
  )
}

function WorkDetail({ work, ...props }: Shared & { work: Extract<WorkspaceRow, { kind: 'work' }> }) {
  const { board, projectId, identity, onClose, returnTo, onSelect } = props
  const live = board.coverage !== 'unavailable'
  const operable = work.operable && live && canInvite(props.membership)
  const acts = useActs(operable ? board.ports.command : undefined, projectId, commandSpace(projectId, board.viewerId))
  const open = (id: string) => onSelect({ kind: 'work', id })
  const step = (by: 1 | -1) => {
    const at = work.rows.findIndex((r) => r.item.id === work.id)
    const next = work.rows[(at + by + work.rows.length) % work.rows.length]
    if (next) open(next.item.id)
  }
  const verdict = (
    <WorkspaceVerdict work={work} projectId={projectId} identity={identity} viewerId={board.viewerId} enabled={live} />
  )
  const goal = <GoalLink {...props} />
  return work.plan ? (
    <TaskSheet
      row={work.row}
      rows={work.rows}
      plan={work.plan}
      operable={work.operable}
      next={work.checkpoint}
      now={board.now}
      viewerId={board.viewerId}
      onOpen={open}
      onStep={step}
      onClose={onClose}
      acts={acts}
      readResult={board.ports.readResult}
      workspace={{ status: work.status, verdict, goal, returnTo }}
    />
  ) : (
    createPortal(
      <WorkspaceSheet
        title={work.title}
        onClose={onClose}
        returnTo={returnTo}
        actions={<CopyLink href={() => addressOf(work.id, TASK)} />}
      >
        <div className="workspace-task-detail">
          <p>
            {work.owner} · {work.status}
          </p>
          {work.detail && <p>{work.detail}</p>}
          {verdict}
          {goal}
          <TaskResult row={work.row} readResult={board.ports.readResult} />
        </div>
      </WorkspaceSheet>,
      document.body,
    )
  )
}

interface DetailProps extends Shared {
  row: WorkspaceRow
  refreshHuman: () => void
  readEpoch?: number | undefined
  nativeResultHref?: NativeResultHref | undefined
  onOpenNativeResult?: OpenNativeResult | undefined
}

export function WorkspaceNativeRefusal({
  taskId,
  artifactId,
  projectId,
  identity,
  onClose,
  returnTo,
}: Pick<Shared, 'projectId' | 'identity' | 'onClose' | 'returnTo'> & {
  taskId: string
  artifactId?: string | undefined
}) {
  const report = useDocumentViewer()?.shown
  if (artifactId && report === artifactId) return null
  return createPortal(
    <WorkspaceSheet title="Task unavailable" onClose={onClose} returnTo={returnTo}>
      <TaskRefused {...{ taskId, projectId, identity }} />
    </WorkspaceSheet>,
    document.body,
  )
}

function NativeDetail({
  row,
  readEpoch,
  ...props
}: Shared & { row: Extract<WorkspaceRow, { kind: 'native' }>; readEpoch: number | undefined }) {
  const { projectId, identity, membership, onClose, returnTo } = props
  const { task } = row
  const report = useDocumentViewer()?.shown
  // Brief cards normally read only on expansion. A selected native task always checks its own authority.
  const { refused } = useOwnedTaskDetail({
    queryKey: nativeTaskDetailKey(projectId, task, identity.name, readEpoch),
    projectId,
    taskId: task.id,
    identity,
  })
  // The reader is under the sheet’s layer. Suspend the task while its own report is open and keep its address.
  if (report && report === task.artifactId) return null
  if (refused) return <WorkspaceNativeRefusal {...props} taskId={task.id} artifactId={task.artifactId} />
  return createPortal(
    <WorkspaceSheet
      title={row.title}
      onClose={onClose}
      returnTo={returnTo}
      actions={<CopyLink href={() => addressOf(task.id, TASK)} />}
    >
      <div className="workspace-task-detail">
        <GoalLink {...props} />
        <ul className="task-list">
          <TaskCard {...{ task, projectId, identity, readEpoch }} canAct={canInvite(membership)} />
        </ul>
      </div>
    </WorkspaceSheet>,
    document.body,
  )
}

export function WorkspaceTaskDetail({
  row,
  refreshHuman,
  readEpoch,
  nativeResultHref,
  onOpenNativeResult,
  ...props
}: DetailProps) {
  if (row.kind === 'native') return <NativeDetail {...props} row={row} readEpoch={readEpoch} />
  if (row.kind === 'work') return <WorkDetail work={row} {...props} />
  const { projectId, identity, membership, board, onClose, returnTo } = props
  return createPortal(
    <WorkspaceSheet
      title={row.title}
      onClose={onClose}
      returnTo={returnTo}
      actions={<CopyLink href={() => addressOf(row.id, PREFIX[row.kind])} />}
    >
      <div className="workspace-task-detail">
        <GoalLink {...props} />
        {row.kind === 'interactive' && (
          <InteractiveResult row={row} projectId={projectId} hrefFor={nativeResultHref} onOpen={onOpenNativeResult} />
        )}
        {row.kind === 'decision' && (
          <Decision
            decision={row.decision}
            people={board.people}
            now={board.now}
            viewerId={board.viewerId}
            onDecide={row.answerable ? board.ports.decide : undefined}
          />
        )}
        {row.kind === 'human' && membership && (
          <ul className="task-rows">
            <TaskRow
              task={row.task}
              me={membership}
              projectId={projectId}
              identity={identity}
              artifactId={null}
              onStale={refreshHuman}
            />
          </ul>
        )}
      </div>
    </WorkspaceSheet>,
    document.body,
  )
}

function InteractiveResult({
  row,
  projectId,
  hrefFor,
  onOpen,
}: {
  row: Extract<WorkspaceRow, { kind: 'interactive' }>
  projectId: string
  hrefFor: NativeResultHref | undefined
  onOpen: OpenNativeResult | undefined
}) {
  const { run } = row
  const result = run.stage === 'draft_ready' ? run.result : undefined
  const href = result && hrefFor?.(projectId, result.sessionId, result.versionId)
  return (
    <>
      <p>{row.status}</p>
      {href && (
        <a
          className="text-button"
          href={href}
          onClick={(event) => {
            if (!onOpen || event.defaultPrevented) return
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
            event.preventDefault()
            onOpen(projectId, result.sessionId, result.versionId)
          }}
        >
          Open draft
        </a>
      )}
    </>
  )
}

function ProposedPlan({ plan, selected }: { plan: WorkPlan; selected: string | undefined }) {
  const items = new Map(plan.items.map((item) => [item.id, item]))
  return (
    <section className="sheet-section workspace-proposed-plan">
      <h3>Proposed plan</h3>
      <p>Awaiting acceptance.</p>
      <ul>
        {[...items.values()].map((item) => (
          <li key={item.id} aria-current={item.id === selected || undefined}>
            {item.purpose}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function WorkspaceGoalDetail({
  goal,
  board,
  entry,
  onClose,
  returnTo,
  membership,
  projectId,
  identity,
  proposedTaskId,
}: Shared & {
  goal: Goal
  entry: ServedWork['entry']
  proposedTaskId?: string | undefined
}) {
  const view = board.goals.find((g) => g.goal_id === goal.id)
  const shown = shownPlan(view)
  const referenced = proposed(view).find((p) => p.items.some((item) => item.id === proposedTaskId))
  const proposal = referenced ?? (shown?.operable === false ? shown.plan : undefined)
  const canAct = canInvite(membership)
  return createPortal(
    <WorkspaceSheet
      title={goal.title}
      onClose={onClose}
      returnTo={returnTo}
      actions={<CopyLink href={() => addressOf(goal.id, GOAL)} />}
    >
      <div className="workspace-task-detail">
        <p>{goal.outcome}</p>
        <Criteria goal={goal} />
        {proposal && <ProposedPlan plan={proposal} selected={proposedTaskId} />}
        {shown && view && (
          <>
            <ProposalBand
              current={shown.plan}
              proposals={proposed(view).filter((p) => p !== shown.plan)}
              operable={shown.operable}
            />
            <Folded plan={shown.plan} decisions={view.decisions} people={board.people} />
          </>
        )}
        {entry?.(goal)}
        {board.exportPlan(goal.id)}
        {canAct && (
          <details className="workspace-execution">
            <summary>Execution details</summary>
            <WorkControls
              goal={goal}
              projectId={projectId}
              identity={identity.name}
              token={identity.token}
              admin={membership?.role === 'admin'}
            />
          </details>
        )}
      </div>
    </WorkspaceSheet>,
    document.body,
  )
}
