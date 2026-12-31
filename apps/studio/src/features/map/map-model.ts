// What the project's map holds (docs/plans/project-map.md): each goal with its tasks and the reports its work made,
// by relations the records carry (a task's goal, a report's task), never by likeness. The reports no goal's work
// made stand together. Pure: the snapshot and the board as served, read into pieces.
import type { ArtifactVersion, Goal, NativeTask, Snapshot } from '@sophia/contracts'
import type { ProjectTask } from '../../api/vision.ts'
import { shortName } from '../voice/room-view.ts'
import type { BoardDecision, GoalView, ItemView, Lifecycle, PlanItem } from '../work/planning/board-view.ts'
import { goalReports } from '../work/goal-reports.ts'

/** Where a piece stands, as its mark draws it. */
export type Standing = 'done' | 'moving' | 'waiting' | 'yours' | 'stopped' | 'planned'

interface Placed {
  /** Unique on the map: its kind and its record's id. */
  key: string
  id: string
  title: string
  standing: Standing
  /** What stands under its title once there is room to read it. */
  note: string
  /** The project it is of, where what is seen is of all of them (of-all.ts). */
  of?: string
}

/** Who has a task in their hands. */
export interface Hand {
  kind: 'person' | 'sophia'
  id: string | null
  name: string
  /** It is a tool of theirs that has it, and not they themselves. */
  tool?: true
}

export interface TaskPiece extends Placed {
  kind: 'task'
  /** Where it stands, in the board's own words. */
  state: string
  /** Who does it, as the board names them. */
  doer: string | null
  /** And whose it is: a person's own work, or their tool's, by their account where the board has it; or Sophia's. */
  by: Hand | null
  /** What waits on the viewer here: a decision's question, or what a tool asks to run. */
  asks: string | null
  decisionId: string | null
  /** What it waits on when that isn't the viewer. */
  waits: string | null
  /** Someone else is named for that. */
  theirs?: true
  said: string | null
  /** The tasks of its plan it can't begin before, by their ids. */
  after?: readonly string[]
  /** One that people gave each other (A39), and no part of a plan. */
  todo?: ProjectTask
  /** Of a plan nobody has agreed to yet. */
  proposed?: true
}

export interface ReportPiece extends Placed {
  kind: 'report'
  artifactId: string
  versionId: string
  versionNumber: number
  createdAt: string | null
  /** Its text, as another report cites it. */
  sourceId: string
  /** How many sources it cites, as its version records; 0 when it doesn't say. */
  cited: number
  taskId: string | null
}

/** A report Sophia is working on: its place is taken from the moment it is asked for. */
export interface MakingPiece extends Placed {
  kind: 'making'
  task: NativeTask
}

export type Piece = TaskPiece | ReportPiece | MakingPiece

export interface Island {
  id: string
  /** The goal's record; null for the reports no goal's work made. */
  goal: Goal | null
  title: string
  outcome: string | null
  done: number
  total: number
  tasks: readonly TaskPiece[]
  results: readonly (ReportPiece | MakingPiece)[]
}

export const LOOSE = 'loose'

const STANDING: Readonly<Record<Lifecycle, Standing>> = {
  planned: 'planned',
  queued: 'planned',
  running: 'moving',
  waiting: 'waiting',
  held: 'waiting',
  ready_for_review: 'waiting',
  changes_required: 'waiting',
  complete: 'done',
  stopped: 'stopped',
  cancelled: 'stopped',
  failed: 'stopped',
  superseded: 'stopped',
  unknown: 'planned',
}

const SAYS: Readonly<Record<Lifecycle, string>> = {
  planned: 'Not started',
  queued: 'Queued',
  running: 'Under way',
  waiting: 'Waiting',
  held: 'On hold',
  ready_for_review: 'Ready for review',
  changes_required: 'Changes asked for',
  complete: 'Done',
  stopped: 'Stopped',
  cancelled: 'Cancelled',
  failed: 'Failed',
  superseded: 'Replaced',
  unknown: 'Not known yet',
}

const openFor = (d: BoardDecision, viewer: string | null, now: number) =>
  d.state === 'proposed' && viewer !== null && d.decider_id === viewer && Date.parse(d.expires_at) > now

/** What in a task waits on the viewer: a decision of theirs first, else a request of a tool of theirs. */
function askOf(
  { id }: PlanItem,
  view: ItemView | undefined,
  decisions: readonly BoardDecision[],
  viewer: string | null,
  now: number,
) {
  const decision = decisions.find((d) => d.work_id === id && openFor(d, viewer, now))
  if (decision) return { asks: decision.question, decisionId: decision.decision_id }
  const wait = view?.waiting_on.find((w) => w.state === 'pending' && viewer !== null && w.respondent_id === viewer)
  return { asks: wait?.detail ?? null, decisionId: null }
}

/** Whose it is: who runs it, else the person the plan names; nobody's while no one has it. */
function handOf(item: PlanItem, view: ItemView | undefined): Hand | null {
  const executor = view?.assignment?.executor
  if (executor?.kind === 'sophia_native') return { kind: 'sophia', id: null, name: executor.display_name }
  if (executor)
    return {
      kind: 'person',
      id: executor.owner_id,
      name: executor.display_name,
      ...(executor.kind !== 'human' && { tool: true as const }),
    }
  return item.assignee_kind === 'human' ? { kind: 'person', id: item.assignee_id, name: 'Someone on the team' } : null
}

/** What was observed of a planned item; before anything is, it is only planned. */
const UNSEEN = { state: 'planned' as Lifecycle, doer: null, said: null, waits: null, theirs: false }
function seenOf(view: ItemView | undefined) {
  if (!view) return UNSEEN
  const wait = view.waiting_on.find((w) => w.state === 'pending')
  return {
    state: view.lifecycle,
    doer: view.assignment?.executor.display_name ?? null,
    said: view.activity?.said ?? null,
    waits: wait?.detail ?? null,
    theirs: wait !== undefined && wait.respondent_id !== null,
  }
}

/** What it waits on, but for this person: that is what it asks of them. */
const waitOf = ({ waits, theirs }: ReturnType<typeof seenOf>) => ({ waits, ...(theirs && { theirs: true as const }) })

/** One that is only proposed waits for whoever decides on it, and nothing of it has begun. */
const PROPOSED = { state: 'Proposed', waits: 'Waits for an answer' } as const

type Read = { viewer: string | null; now: number }
function taskPiece(item: PlanItem, view: ItemView | undefined, goal: GoalView, { viewer, now }: Read): TaskPiece {
  const { asks, decisionId } = askOf(item, view, goal.decisions, viewer, now)
  const seen = seenOf(view)
  const { state, doer, said } = seen
  return {
    kind: 'task',
    key: `task:${item.id}`,
    id: item.id,
    title: item.purpose,
    standing: asks ? 'yours' : STANDING[state],
    state: SAYS[state],
    note: asks ? 'Waits on you' : [SAYS[state], doer].filter(Boolean).join(' · '),
    doer,
    by: handOf(item, view),
    asks,
    decisionId,
    ...(asks ? { waits: null } : waitOf(seen)),
    said,
    after: item.blocked_by,
  }
}

/** The plan there is, and then what is proposed: whoever is asked about it finds it where the goal is, and not only on their Home. */
function taskPieces(goal: GoalView | undefined, read: Read): TaskPiece[] {
  if (!goal) return []
  const observed = new Map(goal.items.map((i) => [i.work_id, i]))
  const planned = (goal.current_plan?.items ?? []).map((item) => taskPiece(item, observed.get(item.id), goal, read))
  const there = new Set(planned.map((p) => p.id))
  const proposed = goal.proposed_plans
    .flatMap((plan) => plan.items)
    .filter((item) => !there.has(item.id))
    .map((item): TaskPiece => {
      const piece = { ...taskPiece(item, undefined, goal, read), proposed: true as const, state: PROPOSED.state }
      return piece.asks ? piece : { ...piece, standing: 'waiting', note: PROPOSED.waits, waits: PROPOSED.waits }
    })
  return [...planned, ...proposed]
}

const day = (iso: string) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(iso))

const reportPiece = (v: ArtifactVersion): ReportPiece => ({
  kind: 'report',
  key: `report:${v.artifactId}`,
  id: v.artifactId,
  title: v.title?.trim() || 'Untitled report',
  standing: 'done',
  note: v.createdAt ? day(v.createdAt) : 'Report',
  artifactId: v.artifactId,
  versionId: v.id,
  versionNumber: v.versionNumber ?? 1,
  createdAt: v.createdAt ?? null,
  sourceId: v.sourceId,
  cited: v.changeFacts?.cited ?? 0,
  taskId: v.trigger?.taskId ?? null,
})

const isRunning = (t: NativeTask) => t.kind === 'research' && (t.state === 'running' || t.state === 'pending')

const makingPiece = (task: NativeTask): MakingPiece => ({
  kind: 'making',
  // The key its report will have, where the task already names it: the same piece turns into the report, in place.
  key: task.artifactId ? `report:${task.artifactId}` : `making:${task.id}`,
  id: task.id,
  title: 'Sophia is researching',
  standing: 'moving',
  note: 'Under way',
  task,
})

/** Oldest first, so a new report takes the next place and moves none. */
const byAge = (a: ReportPiece, b: ReportPiece) =>
  (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id)

function islandOf(goal: Goal, snapshot: Snapshot, view: GoalView | undefined, at: Read) {
  const tasks = taskPieces(view, at)
  // What is only proposed is no part of how far the goal is.
  const agreed = tasks.filter((t) => !t.proposed)
  const reports = goalReports(goal.id, snapshot.work, snapshot.artifacts).map(reportPiece).toSorted(byAge)
  const out = new Set(reports.map((r) => r.artifactId))
  const making = snapshot.work
    .filter((t) => t.goalId === goal.id && isRunning(t) && !(t.artifactId && out.has(t.artifactId)))
    .map(makingPiece)
  return {
    id: goal.id,
    goal,
    title: goal.title,
    outcome: goal.outcome,
    done: agreed.filter((t) => t.standing === 'done').length,
    total: agreed.length,
    tasks,
    results: [...reports, ...making],
  }
}

/** What stands together: the project's goals in the order the project lists them, then the reports outside them. */
export function islandsOf(
  snapshot: Snapshot,
  board: readonly GoalView[],
  viewer: string | null,
  now: number,
): readonly Island[] {
  const views = new Map(board.map((g) => [g.goal_id, g]))
  const goals = snapshot.goals.map((g) => islandOf(g, snapshot, views.get(g.id), { viewer, now }))
  const placed = new Set(goals.flatMap((g) => g.results.map((r) => r.key)))
  const homeless = snapshot.work.filter((t) => isRunning(t) && !snapshot.goals.some((g) => g.id === t.goalId))
  const reports = snapshot.artifacts
    .map(reportPiece)
    .filter((r) => !placed.has(r.key))
    .toSorted(byAge)
  const out = new Set(reports.map((r) => r.key))
  const loose = [...reports, ...homeless.map(makingPiece).filter((m) => !out.has(m.key))]
  if (loose.length === 0) return goals
  const own = { id: LOOSE, goal: null, title: 'Outside any goal', outcome: null, done: 0, total: 0 }
  return [...goals, { ...own, tasks: [], results: loose }]
}

/** What people gave each other to do: the viewer's own is for them; whose the others are is said, and that they are open is all the
 * service knows of them. */
function todoPiece(todo: ProjectTask, viewer: string | null): TaskPiece {
  const { taskId: id, text: title, owner, ownerName, by, byName, doneAt } = todo
  const mine = viewer !== null && owner === viewer
  const standing: Standing = doneAt !== null ? 'done' : mine ? 'yours' : 'planned'
  const giver = by !== viewer && byName ? `Added by ${shortName(byName)}` : 'Added by you'
  const state = doneAt === null ? 'Open' : 'Done'
  const plain = { by: null, asks: null, decisionId: null, waits: null, said: null }
  const doer = mine ? 'You' : ownerName ? shortName(ownerName) : null
  return {
    kind: 'task',
    key: `todo:${id}`,
    id,
    title,
    standing,
    state,
    note: standing === 'yours' ? giver : state,
    doer,
    ...plain,
    todo,
  }
}
/** They are of no goal; null with none. */
export function todosOf(tasks: readonly ProjectTask[], viewer: string | null): Island | null {
  if (tasks.length === 0) return null
  const pieces = tasks.map((t) => todoPiece(t, viewer))
  const done = pieces.filter((p) => p.standing === 'done').length
  return {
    id: 'todos',
    goal: null,
    title: 'Task',
    outcome: null,
    done,
    total: pieces.length,
    tasks: pieces,
    results: [],
  }
}

export const piecesOf = (island: Island): readonly Piece[] => [...island.tasks, ...island.results]

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`

/** How far a goal's work is. */
export const doneOf = ({ done, total }: { done: number; total: number }): string =>
  `${String(done)} of ${String(total)} done`

/** A goal's second line: «5 of 8 done · 3 reports»; nothing is said for what it has none of. */
export function islandNote(island: Island): string {
  const reports = island.results.filter((r) => r.kind === 'report').length
  return [island.total > 0 ? doneOf(island) : null, reports > 0 ? count(reports, 'report', 'reports') : null]
    .filter(Boolean)
    .join(' · ')
}

/** What waits on the viewer, across the project, in the map's order. */
export const yoursOn = (islands: readonly Island[]): readonly { island: Island; piece: TaskPiece }[] =>
  islands.flatMap((island) => island.tasks.filter((t) => t.standing === 'yours').map((piece) => ({ island, piece })))
