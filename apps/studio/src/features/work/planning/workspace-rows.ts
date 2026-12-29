import { inPilot, WAITS_ON_YOU } from '../../../app/yours.ts'
import type { NativeInteractiveProgress, NativeTask, WorkspaceTaskFilterV1 } from '@sophia/contracts'
import type { ProjectTask } from '../../../api/vision.ts'
import { taskPhase, TASK_KIND } from '../../conversation/conversation-view.ts'
import { answers } from '../task-search.ts'
import {
  actionable,
  boardOf,
  forViewer,
  laneOf,
  latestDecisions,
  outsideOf,
  outsideRow,
  proposed,
  waitSaid,
  type BoardDecision,
  type GoalView,
  type PlanRow,
  type WaitRow,
  type WorkPlan,
} from './plan.ts'
import type { BoardView } from './board-view.ts'
import { resultsOf } from './results.ts'

export const FILTERS = {
  all: 'All',
  for_you: inPilot(WAITS_ON_YOU, 'For you'),
  waiting: 'Waiting',
  complete: 'Complete',
} satisfies Record<WorkspaceTaskFilterV1, string>

export interface RowLabel {
  id: string
  goal: string | null
  title: string
  owner: string
  status: string
  detail?: string | undefined
  result?: string | undefined
  forYou?: boolean | undefined
  waiting?: boolean | undefined
  complete?: boolean | undefined
}

export type WorkspaceRow = RowLabel &
  (
    | {
        kind: 'work'
        row: PlanRow
        rows: PlanRow[]
        plan: WorkPlan | null
        checkpoint: GoalView['next_checkpoint']
        operable: boolean
        sourceReview: boolean
      }
    | { kind: 'decision'; decision: BoardDecision; answerable: boolean }
    | { kind: 'human'; task: ProjectTask }
    | { kind: 'native'; task: NativeTask }
    | { kind: 'interactive'; run: NativeInteractiveProgress }
  )

export const rowKey = ({ kind, id }: Pick<WorkspaceRow, 'kind' | 'id'>) => JSON.stringify([kind, id])

export const workIsSourceReview = (r: PlanRow) =>
  r.view?.completion.policy_ref === 'policy:source-review-structural-v1' ||
  r.item.recipe_ref === 'sophia-source-review-v1'

const OPEN_MARKS = new Set(['waiting', 'changes', 'review', 'held', 'working', 'queued', 'later', 'free'])

const pendingWait = (row: PlanRow, viewer: string | null) => {
  const pending = row.waits.filter((w) => w.wait.state === 'pending')
  return pending.find((w) => viewer !== null && w.wait.respondent_id === viewer) ?? pending[0]
}

function waitDetail(wait: WaitRow, rows: readonly PlanRow[]) {
  const dependency =
    wait.wait.kind === 'dependency' ? rows.find((row) => row.item.id === wait.wait.reference_id) : undefined
  if (dependency) return `Depends on “${dependency.item.purpose}”`
  if (wait.wait.kind === 'dependency' && !wait.who && wait.wait.detail.trim()) return wait.wait.detail.trim()
  return waitSaid(wait)
}

const SHORT_STATUS: Partial<Record<PlanRow['status']['mark'], string>> = { working: 'Active', later: 'Up next' }

function workState(row: PlanRow, rows: PlanRow[], viewer: string | null) {
  const pending = pendingWait(row, viewer)
  const open = OPEN_MARKS.has(row.status.mark)
  const waiting =
    open &&
    row.status.mark !== 'held' &&
    (row.status.mark === 'waiting' || Boolean(pending) || laneOf(row, rows) === 'blocked')
  const forViewerNow = waiting && viewer !== null && pending?.wait.respondent_id === viewer
  if (waiting)
    return {
      text: forViewerNow ? inPilot(WAITS_ON_YOU, 'Waiting for you') : 'Waiting',
      detail: pending ? waitDetail(pending, rows) : row.status.text,
      waiting,
      open,
    }
  return { text: SHORT_STATUS[row.status.mark] ?? row.status.text, detail: row.status.detail, waiting, open }
}

function resultLabel(row: PlanRow, sourceReview: boolean) {
  const { current, earlier } = resultsOf(row.view)
  if (current) return sourceReview ? 'Source review result' : 'Current result'
  return earlier ? 'Earlier result' : undefined
}

function workLabel(row: PlanRow, rows: PlanRow[], viewer: string | null): Omit<RowLabel, 'goal'> {
  const state = workState(row, rows, viewer)
  const complete = row.status.mark === 'complete'
  const review = workIsSourceReview(row)
  return {
    id: row.item.id,
    title: row.item.purpose,
    owner: row.doer.name,
    status: complete && review ? 'Review finished' : state.text,
    detail: state.detail,
    result: resultLabel(row, review),
    forYou: state.open && forViewer(row, viewer),
    waiting: state.waiting,
    complete,
  }
}

function decisionStatus(decision: BoardDecision, forYou: boolean, waiting: boolean, complete: boolean) {
  if (forYou) return inPilot(WAITS_ON_YOU, 'Decision for you')
  if (waiting) return 'Decision needed'
  if (complete) return 'Decision recorded'
  if (decision.state === 'superseded') return 'Superseded'
  return decision.state === 'proposed' || decision.state === 'expired' ? 'Expired' : 'Decision closed'
}

function decisionLabel(
  decision: BoardDecision,
  now: Date,
  viewer: string | null,
  people: Readers['people'],
  live: boolean,
): Omit<RowLabel, 'goal'> {
  const waiting = actionable(decision, now)
  const complete =
    (decision.state === 'accepted' || decision.state === 'declined') && decision.choice_receipt_id !== null
  const forYou = waiting && decision.decider_id === viewer && live
  return {
    id: decision.decision_id,
    title: decision.question,
    owner: decision.decider_id === viewer ? 'You' : (people[decision.decider_id]?.name ?? 'Project member'),
    status: decisionStatus(decision, forYou, waiting, complete),
    detail: complete ? decision.choices.find((c) => c.key === decision.selected_choice)?.label : undefined,
    forYou,
    waiting,
    complete,
  }
}

type Readers = Parameters<typeof boardOf>[1]

function goalRows(goal: GoalView, readers: Readers): WorkspaceRow[] {
  const board = boardOf(goal, readers)
  const inForce = board?.operable ? board : null
  const observed = inForce?.outside ?? outsideOf(goal, null)
  const items = [...(inForce?.rows ?? []), ...observed.map((observation) => outsideRow(observation, readers))]
  return items.map((row): WorkspaceRow => ({
    kind: 'work',
    ...workLabel(row, items, readers.viewerId),
    goal: goal.goal_id,
    row,
    rows: items,
    plan: inForce?.plan ?? null,
    operable: inForce?.rows.includes(row) ?? false,
    checkpoint: goal.next_checkpoint,
    sourceReview: workIsSourceReview(row),
  }))
}

/** Historic task links can reach their proposed plan without turning its item into an active task. */
export const proposedGoalFor = (goals: readonly GoalView[], taskId: string): string | undefined =>
  goals.find((g) => proposed(g).some((p) => p.items.some((item) => item.id === taskId)))?.goal_id

export function boardRows(board: BoardView, readers: Readers, now: Date, canDecide: boolean): WorkspaceRow[] {
  const goals = board.goals
  const allDecisions = latestDecisions(goals.flatMap((g) => g.decisions))
  const live = canDecide && board.coverage !== 'unavailable'
  const decisions = allDecisions.flatMap((decision): WorkspaceRow[] => {
    const goal = goals.find((g) => g.decisions.includes(decision))
    if (!goal) return []
    const answerable =
      live &&
      [goal.current_plan, ...proposed(goal)].some(
        (p) =>
          p?.plan_id === decision.plan_id &&
          p.revision === decision.plan_revision &&
          (p.state === 'accepted' || p.state === 'proposed'),
      )
    return [
      {
        kind: 'decision',
        goal: goal.goal_id,
        decision,
        answerable,
        ...decisionLabel(decision, now, readers.viewerId, readers.people, answerable),
      },
    ]
  })
  return [...goals.flatMap((g) => goalRows(g, readers)), ...decisions]
}

export function humanRow(task: ProjectTask, viewer: string): WorkspaceRow {
  const complete = task.doneBy !== null
  const mine = task.owner === viewer
  return {
    kind: 'human',
    id: task.taskId,
    task,
    goal: null,
    title: task.text,
    owner: mine ? 'You' : (task.ownerName ?? (task.owner ? 'Project member' : 'Unassigned')),
    status: complete ? 'Complete' : 'Open',
    result: task.from && task.from !== 'unavailable' ? 'Linked source' : undefined,
    forYou: !complete && mine,
    complete,
  }
}

export function nativeRow(task: NativeTask): WorkspaceRow {
  const complete = task.state === 'succeeded' && task.phase === 'result_ready' && task.resultSourceId !== null
  const phase = taskPhase(task)
  return {
    kind: 'native',
    id: task.id,
    task,
    goal: task.goalId,
    title: TASK_KIND[task.kind],
    owner: 'Sophia',
    status: complete ? 'Complete' : task.phase === 'running' ? 'Active' : phase.label,
    detail: task.phase === 'failed' ? phase.note : undefined,
    result: complete ? phase.label : undefined,
    waiting: task.phase === 'queued' || task.phase === 'holding' || task.phase === 'stopping',
    complete,
  }
}

const interactiveStatus = {
  queued: 'Queued',
  running: 'Running',
  stopping: 'Stopping',
  stopped: 'Stopped',
  outcome_unknown: 'Not confirmed',
  draft_ready: 'Draft ready',
} satisfies Record<Exclude<NativeInteractiveProgress['stage'], 'ended_without_result'>, string>

const interactiveEnd = {
  completed_without_result: { status: 'No draft', visibleToViewer: true },
  runtime_ended: { status: 'Run ended', visibleToViewer: true },
  authority_lost: { status: 'Access lost', visibleToViewer: true },
  result_unavailable: { status: 'Result unavailable', visibleToViewer: false },
}

function interactiveEndOf(reason: keyof typeof interactiveEnd | undefined) {
  return reason ? interactiveEnd[reason] : { status: 'Run ended', visibleToViewer: false }
}

// A89 checks retained-result display authority before verifying the version and package.
export function interactiveVisibleToViewer(run: NativeInteractiveProgress): boolean {
  if (run.stage === 'draft_ready') return false
  return run.stage !== 'ended_without_result' || interactiveEndOf(run.reason).visibleToViewer
}

export function interactiveRow(run: NativeInteractiveProgress): WorkspaceRow {
  return {
    kind: 'interactive',
    id: run.taskId,
    goal: null,
    title: 'Interactive prototype',
    owner: 'Sophia',
    status: run.stage === 'ended_without_result' ? interactiveEndOf(run.reason).status : interactiveStatus[run.stage],
    waiting: run.stage === 'queued' || run.stage === 'stopping',
    complete: run.stage === 'draft_ready',
    run,
  }
}

function isIn(filter: WorkspaceTaskFilterV1, row: WorkspaceRow) {
  if (filter === 'all') return true
  if (filter === 'for_you') return row.forYou === true
  if (filter === 'waiting') return row.waiting === true
  return row.complete === true
}

export const canonicalRows = (rows: readonly WorkspaceRow[]): WorkspaceRow[] => [
  ...new Map(rows.map((row) => [rowKey(row), row])).values(),
]

/** Every collection and count comes from the same authorized, searched records. Record kinds keep unrelated IDs distinct. */
export function taskCollection(rows: readonly WorkspaceRow[], query: string, goalTitles: ReadonlyMap<string, string>) {
  const matched = rows.filter((row) =>
    answers(query, row.title, row.owner, row.status, row.detail, row.result, goalTitles.get(row.goal ?? '')),
  )
  return {
    all: matched,
    for_you: matched.filter((r) => isIn('for_you', r)),
    waiting: matched.filter((r) => isIn('waiting', r)),
    complete: matched.filter((r) => isIn('complete', r)),
  }
}
