// The project's map on the pilot's fixture page (`fx=map`, next-app.tsx): the snapshot, the work board, the reports and
// their sources of the project in next-map-data.ts, and a research task that begins when the map asks (proposed:
// BACKEND_REQUESTS.md, request 13) and answers its steps by the clock (request 12). `map=refuse` refuses the first
// question, `map=lost` loses the first answer after taking it, `map=empty` serves a project with nothing in it, `map=slow`
// takes six seconds to bring the board, and `map=unread` refuses it. `map=failed` is a project whose only work is a research
// that failed; with `map=empty` its goal isn't listed, as the API's internal ones aren't. `map=away` is a person back after some days: the
// device remembers the map as it stood on their last visit (map-changes.ts). `map=at-19` opens it at that hour of the day.
// `map=many` gives the person three projects more (next-map-many.ts); with `map=inside` there are people in one of their
// rooms, and with `map=twelve` there are eight more.
// `map=goals-20` gives it that many goals (next-map-lots.ts).
// Simulated.
import { threeAtDoor } from './next-knocks.ts'
import { keptReports } from './next-make.ts'
import { personId } from './fake-people.ts'
import type {
  ArtifactVersion,
  Goal,
  GoalCommand,
  NativeTask,
  NativeTaskDetail,
  ProjectUpdates,
  ReportSource,
  WorkCommand,
} from '@sophia/contracts'
import type { BoardDecision, GoalView, ItemView, PlanItem } from '../src/features/work/planning/board-view.ts'
import { PROJECT } from './data.ts'
import {
  GOALS,
  goalId,
  goalRecord,
  id,
  LOOSE_REPORTS,
  pageOf,
  reportId,
  researchId,
  askId,
  taskId,
  textId,
  textOf,
  versionId,
  type GoalMade,
  type ReportMade,
  type TaskMade,
} from './next-map-data.ts'
import { waitingAtTheDoor } from './report-data.ts'
import { DECISION, answered, askedNow, reworded } from './next-map-needs.ts'
import { OTHERS, type OtherProject } from './next-map-many.ts'
import { remember, type Stood } from '../src/features/map/map-changes.ts'
import type { Standing } from '../src/features/map/map-model.ts'
import { clockFrom, sourceIdOf, stepNow, type Clock, type Planned } from './next-research.ts'

/** The page's own person (next-app.tsx). */
const PERSON = '00000000-0000-4000-8000-00000000a0a1'
const BASE = `/api/v1/projects/${PROJECT}`
/** Whose each hand is, as the people in the call are known (fake-people.ts). */
const OWNERS: Readonly<Record<string, string>> = {
  'Marco’s Claude Code': personId(1),
  Lucía: personId(2),
  Mara: PERSON,
  Tomás: personId(4),
  Rafa: PERSON.replace('a0a1', 'a0b7'),
}

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const refused = () =>
  json(
    {
      code: 'conflict',
      message: 'Three researches are already under way here.',
      requestId: '00000000-0000-4000-8000-0000000000be',
      retry: 'never',
    },
    409,
  )
const after = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function hashOf(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// ── The board ───────────────────────────────────────────────────────────────────────────────────────────────────────

const planItem = (goal: number, t: TaskMade, i: number): PlanItem => ({
  id: taskId(goal, i),
  purpose: t.title,
  deliverable_ref: `map-deliverable-${String(goal)}-${String(i)}`,
  criteria_ref: `map-criteria-${String(goal)}`,
  parent_id: null,
  blocked_by: (t.after ?? []).map((n) => taskId(goal, n)),
  assignee_kind: t.doer ? 'assignment' : 'unassigned',
  assignee_id: t.doer ? `map-assignment-${String(goal)}-${String(i)}` : null,
  source_scope_ref: 'map-manifest',
  review_policy_ref: 'map-review-policy',
  recipe_ref: 'map-recipe',
  activation: { kind: t.after ? 'dependencies_satisfied' : 'immediate', producer_work_id: null },
})

const assignmentOf = (goal: number, t: TaskMade, i: number): ItemView['assignment'] =>
  t.doer === null
    ? null
    : {
        assignment_id: `map-assignment-${String(goal)}-${String(i)}`,
        generation: 1,
        attempt_id: `map-attempt-${String(goal)}-${String(i)}`,
        native_session_id: null,
        executor: {
          kind: t.doer === 'Sophia' ? 'sophia_native' : t.doer.includes('Claude') ? 'owner_native' : 'human',
          display_name: t.doer,
          role: 'author',
          owner_id: OWNERS[t.doer] ?? null,
          resource_id: null,
        },
        observation_state: 'observed',
      }

// What the page sent to a goal or to one task's session, and what came of it. Simulated.
const sentTo = new Map<number, Pick<Goal, 'status' | 'authorityEpoch' | 'stateRevision'>>()
const taskSent = new Map<string, 'held' | 'stopped'>()
const operations = new Map<string, WorkCommand>()
/** Until the runtime confirms it, a command is on its way. */
const CONFIRMS = 1600
const told = () => window.dispatchEvent(new Event('fixture.publish'))

/** A task stands as its record says, unless it was sent something, or its goal was. */
function standsNow(goal: number, i: number, state: ItemView['lifecycle']): ItemView['lifecycle'] {
  if (state !== 'running') return state
  const of = sentTo.get(goal)?.status
  return of === 'held' || of === 'stopped' ? of : (taskSent.get(taskId(goal, i)) ?? state)
}

const offered = (kind: 'hold' | 'resume' | 'stop', reason: string) =>
  ({ kind, availability: 'allowed', boundary: null, reason }) as const
const actionsNow = (held: boolean): ItemView['available_actions'] => [
  held ? offered('resume', 'Goes on from where it was.') : offered('hold', 'Holds at its next safe point.'),
  offered('stop', 'Stops this task; completed work is kept.'),
]

const MOVES: Partial<Record<GoalCommand['kind'], readonly [Goal['status'], Goal['status']]>> = {
  hold: ['holding', 'held'],
  stop: ['stopping', 'stopped'],
  resume: ['running', 'running'],
}

/** A goal's command: it moves at once, and is confirmed a moment later, as the API and its runtime do. */
function goalSent(body: string): Response {
  const { kind, goalId: to } = JSON.parse(body) as GoalCommand // oxlint-disable-line typescript/no-unsafe-type-assertion
  const n = GOALS.findIndex((_, i) => goalId(i) === to)
  const [goal, moves] = [GOALS[n], MOVES[kind]]
  if (!goal || !moves) return refused()
  const was = { ...goalRecord(goal, n), ...sentTo.get(n) }
  const move = (status: Goal['status']) => () => {
    sentTo.set(n, { status, authorityEpoch: was.authorityEpoch + 1, stateRevision: was.stateRevision + 1 })
    told()
  }
  setTimeout(move(moves[0]), 40)
  setTimeout(move(moves[1]), CONFIRMS)
  const at = { goalId: to, goalRevision: was.revision, authorityEpoch: was.authorityEpoch }
  return json({ commandId: crypto.randomUUID(), projectId: PROJECT, cursor: '1', stage: 'admitted', ...at })
}

const EFFECT = { hold: 'held', stop: 'stopped', resume: 'resumed', guidance: 'not_applicable' } as const

/** A command to a task's session, as its receipt says it stands: recorded first, then what came of it. */
const receiptOf = (c: WorkCommand, revision: 1 | 2): Response =>
  json({
    schema_version: 'sophia.work.receipt.v1',
    operation_id: c.operation_id,
    receipt_id: `map-sent-${c.operation_id}`,
    project_id: PROJECT,
    work_id: c.work_id,
    assignment_id: c.assignment_id,
    assignment_generation: c.assignment_generation,
    kind: c.kind,
    revision,
    observed_at: new Date().toISOString(),
    admission: 'recorded',
    delivery: revision > 1 ? 'delivered' : 'queued',
    effect: revision > 1 || c.kind === 'guidance' ? EFFECT[c.kind] : 'pending',
    rejection: null,
    evidence_refs: ['map-operation'],
  })

function taskCommand(body: string): Response {
  const c = JSON.parse(body) as WorkCommand // oxlint-disable-line typescript/no-unsafe-type-assertion
  setTimeout(() => {
    operations.set(c.operation_id, c)
    if (c.kind === 'resume') taskSent.delete(c.work_id)
    if (c.kind === 'hold' || c.kind === 'stop') taskSent.set(c.work_id, EFFECT[c.kind])
    told()
  }, CONFIRMS)
  return receiptOf(c, 1)
}

/** What the page sends about the map's project, but for its questions and answers. */
function commanded(pathname: string, method: string, body: string): Response | null {
  if (method === 'POST' && pathname === `${BASE}/commands`) return goalSent(body)
  if (method === 'POST' && pathname.startsWith(`${BASE}/assignments/`)) return taskCommand(body)
  const operation = operations.get(pathname.split('/work/operations/')[1] ?? '')
  return operation ? receiptOf(operation, 2) : null
}

const itemView = (goal: number, t: TaskMade, i: number): ItemView => ({
  work_id: taskId(goal, i),
  lifecycle: standsNow(goal, i, t.decide && decided ? 'running' : t.state),
  assignment: assignmentOf(goal, t, i),
  waiting_on: t.waits
    ? [
        {
          kind: 'native_permission',
          reference_id: askId(goal, i),
          respondent_id: t.waits.yours ? PERSON : null,
          detail: t.waits.detail,
          state: 'pending',
        },
      ]
    : [],
  activity: t.said
    ? {
        observation_id: `map-seen-${String(goal)}-${String(i)}`,
        attempt_id: `map-attempt-${String(goal)}-${String(i)}`,
        assignment_generation: 1,
        said: t.said,
        observed_at: new Date(Date.now() - 60_000).toISOString(),
        connection: 'online',
      }
    : null,
  candidates: [],
  review: { state: 'not_requested', candidate_version_ref: null, evidence_refs: [] },
  completion: {
    policy_ref: 'map-policy',
    status: t.state === 'complete' ? 'satisfied' : 'not_evaluated',
    evidence_refs: t.state === 'complete' ? ['map-evidence'] : [],
  },
  closed_reason: null,
  available_actions: t.state === 'running' ? actionsNow(standsNow(goal, i, t.state) === 'held') : [],
})

/** The person's answer to the map's one decision, once given. */
let decided: string | null = null

const decisionOf = (goal: number, t: TaskMade, i: number): BoardDecision[] =>
  t.decide
    ? [
        {
          decision_id: DECISION,
          revision: askedNow().revision,
          work_id: taskId(goal, i),
          plan_id: `map-plan-${String(goal)}`,
          plan_revision: 1,
          candidate_version_ref: null,
          question: askedNow().question,
          decider_id: PERSON,
          choices: t.decide.choices.map((label, n) => ({ key: String(n), label })),
          expires_at: new Date(opened + 26 * 3_600_000).toISOString(),
          state: decided ? 'accepted' : 'proposed',
          selected_choice: decided,
          choice_receipt_id: decided ? 'map-receipt' : null,
          plan_reaction: decided ? 'recorded' : 'not_needed',
        },
      ]
    : []

const opened = Date.now()

const goalView = (g: GoalMade, n: number): GoalView => ({
  goal_id: goalId(n),
  current_plan:
    g.tasks.length === 0
      ? null
      : {
          schema_version: 'sophia.work.plan.v2',
          plan_id: `map-plan-${String(n)}`,
          project_id: PROJECT,
          goal_id: goalId(n),
          goal_revision: 1,
          criteria_ref: `map-goal-criteria-${String(n)}`,
          revision: 1,
          mission_revision: 1,
          source_manifest_ref: 'map-manifest',
          state: 'accepted',
          decision_ref: `map-plan-accepted-${String(n)}`,
          assumptions: [],
          items: g.tasks.map((t, i) => planItem(n, t, i)),
        },
  proposed_plans: [],
  next_checkpoint: null,
  items: g.tasks.map((t, i) => itemView(n, t, i)),
  decisions: g.tasks.flatMap((t, i) => decisionOf(n, t, i)),
})

const board = (goals: readonly GoalMade[], from = 0, projectId = PROJECT) =>
  json({
    schema_version: 'sophia.work.board.v1',
    project_id: projectId,
    snapshot_cursor: '1',
    observed_at: new Date().toISOString(),
    coverage: 'complete',
    goals: goals.map((g, i) => {
      const view = goalView(g, from + i)
      return { ...view, current_plan: view.current_plan && { ...view.current_plan, project_id: projectId } }
    }),
  })

/** Why an answer isn't taken, by `fx`; a conflict refuses the first, and serves the decision's next revision. */
function refusalOf(revision: string, fx: ReadonlySet<string>): 'expired' | 'denied' | 'conflict' | null {
  if (fx.has('decide=expired')) return 'expired'
  if (fx.has('decide=denied')) return 'denied'
  if (!fx.has('decide=conflict') || revision !== '1') return null
  reworded()
  return 'conflict'
}

async function answerDecision(body: string, fx: ReadonlySet<string>): Promise<Response> {
  const sent: unknown = JSON.parse(body)
  const field = (name: string) => (typeof sent === 'object' && sent !== null ? String(Reflect.get(sent, name)) : '')
  await after(fx.has('decide=slow') ? 1600 : 900)
  // It may have got there: its answer is lost on the way back.
  if (fx.has('decide=lost')) throw new TypeError('Failed to fetch')
  const rejection = refusalOf(field('revision'), fx)
  if (!rejection) {
    decided = field('choice')
    answered()
  }
  setTimeout(() => window.dispatchEvent(new Event('fixture.publish')), 60)
  return json({
    schema_version: 'sophia.work.receipt.v1',
    operation_id: field('operation_id'),
    receipt_id: 'map-receipt',
    project_id: PROJECT,
    work_id: taskId(1, 1),
    assignment_id: null,
    assignment_generation: null,
    kind: 'decision',
    revision: 2,
    observed_at: new Date().toISOString(),
    admission: rejection ? 'rejected' : 'recorded',
    delivery: rejection ? 'not_sent' : 'not_applicable',
    effect: rejection ? 'not_applicable' : 'choice_recorded',
    rejection,
    evidence_refs: ['map-decision'],
  })
}

// ── The reports ─────────────────────────────────────────────────────────────────────────────────────────────────────

const ALL_REPORTS: readonly ReportMade[] = [...GOALS.flatMap((g) => g.reports), ...LOOSE_REPORTS]
function ofGoal(r: ReportMade): number {
  const has = (g: GoalMade) => g.reports.includes(r)
  const other = OTHERS.find((p) => p.goals.some(has))
  return other ? other.from + other.goals.findIndex(has) : GOALS.findIndex(has)
}

async function versionOf(r: ReportMade): Promise<ArtifactVersion> {
  const cited = r.pages + (r.rests?.length ?? 0)
  return {
    id: versionId(r.key),
    artifactId: reportId(r.key),
    projectId: PROJECT,
    parentId: null,
    sourceId: textId(r.key),
    sourceHash: await hashOf(textOf(r)),
    state: 'stable',
    previewId: null,
    format: 'markdown',
    exportEditability: 'source_editable',
    title: r.title,
    versionNumber: 1,
    createdAt: `${r.day}T10:00:00.000Z`,
    renditions: [],
    limitations: [],
    changeFacts: { cited, added: [], dropped: [] },
    ...(ofGoal(r) >= 0 && { trigger: { kind: 'research', taskId: researchId(r.key) } }),
  }
}

/** The finished research a report came from, as the snapshot keeps it. */
const workOf = (r: ReportMade): NativeTask => ({
  id: researchId(r.key),
  kind: 'research',
  goalId: goalId(ofGoal(r)),
  attemptId: id(`b5${r.key}`),
  commandId: id(`b6${r.key}`),
  actorId: PERSON,
  createdAt: `${r.day}T09:00:00.000Z`,
  contextSourceId: id(`b7${r.key}`),
  inputSourceIds: [],
  reason: null,
  state: 'succeeded',
  phase: 'result_ready',
  resultSourceId: textId(r.key),
  artifactId: reportId(r.key),
})

const web = (s: { sourceId: string; title: string | null; url: string | null }, at: string): ReportSource => ({
  ...s,
  kind: 'web_read',
  provider: 'jina',
  coverage: 'complete',
  originHttpStatus: 200,
  limitations: [],
  mime: 'text/markdown',
  retrievedAt: at,
})

/** One of the project's own reports, cited by another. */
const ownSource = (key: string): ReportSource => ({
  sourceId: textId(key),
  kind: 'input',
  provider: null,
  title: ALL_REPORTS.find((r) => r.key === key)?.title ?? null,
  url: null,
  coverage: 'complete',
  originHttpStatus: null,
  limitations: [],
  mime: 'text/markdown',
  retrievedAt: null,
})

const sourcesOf = (r: ReportMade): ReportSource[] => [
  ...(r.rests ?? []).map(ownSource),
  ...Array.from({ length: r.pages }, (_, i) => web(pageOf(r.key, i), `${r.day}T09:30:00.000Z`)),
]

async function contentOf(sourceId: string, name: string, text: string) {
  return {
    sourceId,
    sha256: await hashOf(text),
    mime: 'text/markdown',
    byteLength: new TextEncoder().encode(text).byteLength,
    filename: `${name}.md`,
    disposition: 'inline',
    text,
    downloadUrl: null,
    expiresAt: null,
  }
}

/** The one research of a project that has nothing else, and the goal the API makes for it. */
const FAILED: GoalMade = {
  title: 'What other teams do in week three',
  outcome: 'A report on it',
  status: 'ready',
  tasks: [],
  reports: [],
}
const failedWork: NativeTask = {
  id: id('f001'),
  kind: 'research',
  goalId: goalId(0),
  attemptId: id('f002'),
  commandId: id('f003'),
  actorId: PERSON,
  createdAt: '2026-12-20T09:00:00.000Z',
  contextSourceId: id('f004'),
  inputSourceIds: [],
  reason: null,
  state: 'failed',
  phase: 'failed',
  resultSourceId: null,
}

// ── What is asked from the map ──────────────────────────────────────────────────────────────────────────────────────

const ASKED = { task: id('e001'), report: id('e002'), version: id('e003'), text: id('e004') }
const TITLE = 'What two teams needed in week three'
const ENDS = 27
const own = (key: string) => ({ record: textId(key), title: ALL_REPORTS.find((r) => r.key === key)?.title ?? key })

/** What she does with the question: the project's own reports first, then pages, one of which refuses her. */
const PLAN: readonly Planned[] = [
  { kind: 'read', from: 1.4, to: 4.6, ...own('31'), coverage: 'complete', cited: true },
  { kind: 'read', from: 4.6, to: 7.6, ...own('41'), coverage: 'complete', cited: true },
  { kind: 'search', from: 7.6, to: 9.4, query: 'new admin takes over a workspace setup', results: 5 },
  {
    kind: 'read',
    from: 9.4,
    to: 12.6,
    url: 'https://example.net/when-the-person-who-set-it-up-leaves',
    title: 'When the person who set it up leaves',
    coverage: 'complete',
    cited: true,
  },
  {
    kind: 'read',
    from: 11.6,
    to: 15.4,
    url: 'https://example.org/first-weeks',
    title: 'First weeks: what a new team needs to see',
    coverage: 'complete',
    cited: true,
  },
  { kind: 'read', from: 15.4, to: 17.2, url: 'https://example.com/members-only', status: 403 },
  {
    kind: 'read',
    from: 17.2,
    to: 20.2,
    url: 'https://example.com/a-checklist-people-finish',
    title: 'A checklist people finish',
    coverage: 'complete',
    cited: true,
  },
  {
    kind: 'read',
    from: 20.2,
    to: 22.6,
    url: 'https://example.org/hosted-calendars',
    title: 'Choosing a hosted calendar',
    coverage: 'complete',
  },
]

const ANSWER = `# ${TITLE}

Both teams changed admin in week three, and the new admin never saw the checklist.

## What the sources agree on

- New admins asked first who owned the setup [${textId('31')}].
- Six of the 41 tickets came from those two teams, all in the same week [${textId('41')}].
- A handover works when the list goes to the new person by itself [${sourceIdOf(3)}].

## Conclusion

Send the checklist to a new admin on their first day.
`

interface Asked {
  question: string
  goalId: string
  clock: Clock
}
let asked: Asked | null = null
let asks = 0

const isOut = (a: Asked) => a.clock.elapsed() >= ENDS

const askedTask = (a: Asked): NativeTask => ({
  id: ASKED.task,
  kind: 'research',
  goalId: a.goalId,
  attemptId: id('e005'),
  commandId: id('e006'),
  actorId: PERSON,
  createdAt: a.clock.at(0),
  contextSourceId: id('e007'),
  inputSourceIds: [],
  reason: null,
  state: isOut(a) ? 'succeeded' : 'running',
  phase: isOut(a) ? 'result_ready' : 'running',
  resultSourceId: isOut(a) ? ASKED.text : null,
  artifactId: ASKED.report,
})

const askedVersion = async (a: Asked): Promise<ArtifactVersion> => ({
  id: ASKED.version,
  artifactId: ASKED.report,
  projectId: PROJECT,
  parentId: null,
  sourceId: ASKED.text,
  sourceHash: await hashOf(ANSWER),
  state: 'stable',
  previewId: null,
  format: 'markdown',
  exportEditability: 'source_editable',
  title: TITLE,
  versionNumber: 1,
  createdAt: a.clock.at(ENDS),
  renditions: [],
  limitations: [],
  trigger: { kind: 'research', taskId: ASKED.task },
  changeFacts: { cited: PLAN.filter((p) => p.cited).length, added: [], dropped: [] },
})

function askedSteps({ clock }: Asked) {
  const now = clock.elapsed()
  const begun = PLAN.map((p, i) => ({ p, i })).filter(({ p }) => p.from <= now)
  return {
    steps: begun.map(({ p, i }) => stepNow(p, i, p.to <= now, clock.at(p.from))),
    thinking: now < ENDS && begun.every(({ p }) => p.to <= now),
  }
}

async function askedDetail(a: Asked): Promise<NativeTaskDetail> {
  const now = a.clock.elapsed()
  const used = (kind: Planned['kind']) => PLAN.filter((p) => p.kind === kind && p.from <= now).length
  const spent = Math.min(0.62, 0.04 + 0.022 * now)
  const byteLength = new TextEncoder().encode(ANSWER).byteLength
  const file = { sourceId: ASKED.text, sha256: await hashOf(ANSWER) }
  return {
    task: askedTask(a),
    instruction: a.question,
    result: isOut(a)
      ? {
          ...file,
          markdown: ANSWER,
          provider: null,
          model: null,
          inputTokens: null,
          outputTokens: null,
          capturedAt: a.clock.at(ENDS),
          outputs: [{ ...file, artifactVersionId: ASKED.version, format: 'markdown', byteLength, limitations: [] }],
        }
      : null,
    research: {
      question: a.question,
      specialist: 'sophia-research-md-v1',
      outputs: ['markdown'],
      rootTaskId: ASKED.task,
      capUsd: 5,
      committedUsd: spent,
      spentUsd: spent,
      searches: { used: used('search'), max: 5 },
      reads: { used: used('read'), max: 8 },
    },
  }
}

const askedSources = (a: Asked): ReportSource[] =>
  PLAN.flatMap((p, i) => {
    if (!p.cited) return []
    const key = ALL_REPORTS.find((r) => textId(r.key) === p.record)?.key
    if (key) return [ownSource(key)]
    return [web({ sourceId: sourceIdOf(i), title: p.title ?? null, url: p.url ?? null }, a.clock.at(p.to))]
  })

async function takeQuestion(body: string, fx: ReadonlySet<string>): Promise<Response> {
  asks += 1
  await after(900)
  if (fx.has('map=refuse') && asks === 1) return refused()
  const sent: unknown = JSON.parse(body)
  const field = (name: string): unknown => (typeof sent === 'object' && sent !== null ? Reflect.get(sent, name) : null)
  const question = field('question')
  const goal = field('goalId')
  asked ??= {
    question: typeof question === 'string' ? question : '',
    goalId: typeof goal === 'string' ? goal : goalId(1),
    clock: clockFrom(Date.now()),
  }
  // The page reads the snapshot again when its stream says the project moved, as with the API.
  setTimeout(() => window.dispatchEvent(new Event('fixture.publish')), 60)
  setTimeout(() => window.dispatchEvent(new Event('fixture.publish')), ENDS * 1000 + 50)
  if (fx.has('map=lost') && asks === 1) throw new TypeError('Failed to fetch')
  return json({ taskId: ASKED.task })
}

// ── Every request it answers ────────────────────────────────────────────────────────────────────────────────────────

const listIn = (body: object, key: string): readonly object[] => {
  const list: unknown = Reflect.get(body, key)
  return Array.isArray(list) ? list.filter((one): one is object => typeof one === 'object' && one !== null) : []
}
/** Who is at the door is there while they are among what waits on Home (`fx=knows`); and a message says whose it is. */
const KNOCKS = location.search.includes('knows')
const isAnswered = () => (sessionStorage.getItem('fixture.next.seen') ?? '').includes('guest:')
const atDoor = () => (isAnswered() ? [] : [waitingAtTheDoor])
const whoKnocks = (fx: ReadonlySet<string>) => (fx.has('door=three') ? threeAtDoor() : KNOCKS ? atDoor() : [])
const namedIn = (body: object) => listIn(body, 'discussion').map((m) => ({ ...m, authorName: 'Marco Ruiz' }))

/** The goals the page's project has. */
const goalsNow = (fx: ReadonlySet<string>): readonly GoalMade[] =>
  fx.has('map=empty') ? [] : fx.has('map=failed') ? [FAILED] : GOALS

async function snapshotNow(passOn: () => Promise<Response>, fx: ReadonlySet<string>): Promise<Response> {
  const answer = await passOn()
  const body: unknown = answer.ok ? await answer.clone().json() : null
  if (typeof body !== 'object' || body === null) return answer
  const failed = fx.has('map=failed')
  const empty = failed || fx.has('map=empty')
  const goals = goalsNow(fx).map((g, i) => ({ ...goalRecord(g, i), ...sentTo.get(i) }))
  const reports = empty ? [] : await Promise.all(ALL_REPORTS.map(versionOf))
  const work = failed ? [failedWork] : empty ? [] : ALL_REPORTS.filter((r) => ofGoal(r) >= 0).map(workOf)
  const out = asked && isOut(asked) ? [await askedVersion(asked)] : []
  return json({
    ...body,
    goals,
    lobby: whoKnocks(fx),
    discussion: namedIn(body),
    work: [...work, ...(asked ? [askedTask(asked)] : [])],
    artifacts: [...reports, ...out, ...keptReports()],
  })
}

const REPORT_READ = /^\/api\/v1\/artifacts\/([0-9a-f-]{36})\/versions(\/[0-9a-f-]{36}\/sources)?$/
const CONTENT = /^\/api\/v1\/sources\/([0-9a-f-]{36})\/content$/

/** A report's versions, or its sources; null for a report that isn't the map's. */
async function reportRead(artifact: string, sources: boolean): Promise<Response | null> {
  if (asked && artifact === ASKED.report) {
    return sources ? json({ sources: askedSources(asked) }) : json([await askedVersion(asked)])
  }
  const r = ALL_REPORTS.find((x) => reportId(x.key) === artifact)
  if (!r) return null
  return sources ? json({ sources: sourcesOf(r) }) : json([await versionOf(r)])
}

async function textRead(source: string): Promise<Response | null> {
  if (source === ASKED.text) return json(await contentOf(source, 'week-three', ANSWER))
  const r = ALL_REPORTS.find((x) => textId(x.key) === source)
  return r ? json(await contentOf(source, `report-${r.key}`, textOf(r))) : null
}

/** The finished research of a report of the map, or null when the address names no such one. */
function finishedDetail(pathname: string): NativeTaskDetail | null {
  const r = ALL_REPORTS.find((x) => x.asked && pathname === `${BASE}/native-tasks/${researchId(x.key)}`)
  if (!r?.asked) return null
  const none = { used: 0, max: 0 }
  return {
    task: workOf(r),
    instruction: r.asked,
    result: null,
    research: {
      question: r.asked,
      specialist: 'sophia-research-md-v1',
      outputs: ['markdown'],
      rootTaskId: researchId(r.key),
      capUsd: 5,
      committedUsd: 0.4,
      spentUsd: 0.4,
      searches: none,
      reads: { used: r.pages, max: 8 },
    },
  }
}

/** The research that was asked for: its record and its steps. */
function researchRead(pathname: string): Response | Promise<Response> | null {
  const finished = finishedDetail(pathname)
  if (finished) return json(finished)
  if (!asked) return null
  if (pathname === `${BASE}/native-tasks/${ASKED.task}`) return askedDetail(asked).then((d) => json(d))
  return pathname === `${BASE}/native-tasks/${ASKED.task}/steps` ? json(askedSteps(asked)) : null
}

async function plans(fx: ReadonlySet<string>): Promise<Response> {
  if (fx.has('map=unread'))
    return json({ code: 'internal', message: 'The board could not be read', retry: 'never' }, 500)
  if (fx.has('map=slow')) await new Promise((resolve) => setTimeout(resolve, 6_000))
  return board(goalsNow(fx))
}

async function read(pathname: string, passOn: () => Promise<Response>, fx: ReadonlySet<string>): Promise<Response> {
  if (pathname === `${BASE}/snapshot`) return snapshotNow(passOn, fx)
  if (pathname === `${BASE}/plans`) return plans(fx)
  if (pathname === `${BASE}/since` && fx.has('map=away')) return json(sinceNow())
  const [, artifact, sources] = REPORT_READ.exec(pathname) ?? []
  const [, source] = CONTENT.exec(pathname) ?? []
  const answer = artifact ? await reportRead(artifact, !!sources) : source ? await textRead(source) : null
  return answer ?? (await researchRead(pathname)) ?? passOn()
}

/** What is proposed and decided in the page's own project is no other's. */
async function ownBrief(projectId: string, answer: Response): Promise<Response> {
  const body: unknown = await answer.json()
  return json({ ...(typeof body === 'object' ? body : {}), projectId, pending: [], decided: [] })
}

const NOTHING_NEW: ProjectUpdates = {
  fromSequence: '1',
  toSequence: '1',
  more: false,
  decided: [],
  made: [],
  noted: [],
  open: [],
  work: [],
  names: {},
}

/** Another project of the person's: its own goals and what came of them, and all else as this one has it. */
async function otherRead({ projectId, title, from, goals }: OtherProject, pathname: string): Promise<Response> {
  if (pathname.endsWith('/plans')) return board(goals, from, projectId)
  // What changed in the page's own is no other's.
  if (pathname.endsWith('/since')) return json(NOTHING_NEW)
  const answer = await window.fetch(pathname.replace(projectId, PROJECT))
  if (pathname.endsWith('/mission') && answer.ok) return ownBrief(projectId, answer)
  const body: unknown = pathname.endsWith('/snapshot') && answer.ok ? await answer.json() : null
  if (typeof body !== 'object' || body === null) return answer
  const reports = goals.flatMap((g) => g.reports)
  return json({
    ...body,
    projectId,
    title,
    goals: goals.map((g, i) => ({ ...goalRecord(g, from + i), projectId })),
    work: reports.map(workOf),
    discussion: [],
    lobby: [],
    artifacts: (await Promise.all(reports.map(versionOf))).map((v) => ({ ...v, projectId })),
  })
}

const READS = /\/(?:snapshot|plans|since|versions|sources|content|steps)$|\/native-tasks\/[0-9a-f-]{36}$/

/** How a task stands on the map, as its record says. */
const standingOf = (t: TaskMade): Standing =>
  t.decide || t.waits?.yours
    ? 'yours'
    : t.state === 'complete'
      ? 'done'
      : t.state === 'running'
        ? 'moving'
        : t.state === 'planned'
          ? 'planned'
          : 'waiting'

/** The map as this person last had it: what changed since then stands otherwise, or isn't there. */
function lastVisit(): Stood {
  const now: Record<string, string> = {}
  for (const [g, goal] of GOALS.entries()) {
    now[`goal:${goalId(g)}`] = ''
    for (const [i, t] of goal.tasks.entries()) now[`task:${taskId(g, i)}`] = standingOf(t)
  }
  now['goal:loose'] = ''
  for (const r of ALL_REPORTS) now[`report:${reportId(r.key)}`] = 'v1'
  const since: Stood = {
    [`task:${taskId(0, 1)}`]: 'moving',
    [`task:${taskId(0, 3)}`]: 'planned',
    [`task:${taskId(1, 1)}`]: 'moving',
    [`task:${taskId(4, 1)}`]: 'moving',
  }
  delete now[`report:${reportId('53')}`]
  return { ...now, ...since }
}

/** The same by the project's own record of it (A34): the report that came, and a note that is no piece of the map. */
function sinceAway(): ProjectUpdates {
  const report = ALL_REPORTS.find((r) => r.key === '53')
  const lucia = id('a0a2')
  return {
    fromSequence: '40',
    toSequence: '52',
    more: false,
    decided: [],
    made: report
      ? [
          {
            artifactId: reportId(report.key),
            artifactVersionId: versionId(report.key),
            title: report.title,
            versionNumber: 1,
            askedBy: lucia,
          },
        ]
      : [],
    noted: [
      {
        entryId: id('c0a1'),
        kind: 'observation',
        text: 'Admins open the checklist twice before they start it.',
        authoredBy: 'member',
        actorId: lucia,
        at: `${new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)}T15:00:00.000Z`,
      },
    ],
    open: [],
    work: [],
    names: { [lucia]: 'Lucía' },
  }
}

/** Updates' window: once it is marked seen, nothing is in it. */
let seenAll = false
const sinceNow = () => (seenAll ? { ...sinceAway(), made: [], noted: [], names: {} } : sinceAway())

function markedSeen(pathname: string, method: string): Response | null {
  if (method !== 'PUT' || pathname !== `${BASE}/seen`) return null
  seenAll = true
  return new Response(null, { status: 204 })
}

/** What the page asks, answers or sends, but for what it reads. */
function writtenTo(pathname: string, method: string, body: string, fx: ReadonlySet<string>) {
  if (method === 'POST' && pathname === `${BASE}/research`) return takeQuestion(body, fx)
  if (method === 'POST' && pathname === `${BASE}/decisions/${DECISION}/answer`) return answerDecision(body, fx)
  return commanded(pathname, method, body) ?? (fx.has('map=away') ? markedSeen(pathname, method) : null)
}

type Serve = (
  pathname: string,
  method: string,
  init: RequestInit | undefined,
  passOn: () => Promise<Response>,
) => Promise<Response> | null

/** Answers the map's project when the page asks for it (`fx=map…`), else nothing. */
export function startMap(fx: ReadonlySet<string>): Serve {
  if (![...fx].some((f) => f === 'map' || f.startsWith('map='))) return () => null
  const hour = [...fx].find((f) => f.startsWith('map=at-'))?.slice('map=at-'.length)
  if (hour) Reflect.defineProperty(Date.prototype, 'getHours', { value: () => Number(hour) })
  if (fx.has('map=away')) remember(PERSON, PROJECT, lastVisit())
  return (pathname, method, init, passOn) => {
    const other = method === 'GET' ? OTHERS.find((p) => pathname.startsWith(`/api/v1/projects/${p.projectId}/`)) : null
    if (other) return otherRead(other, pathname)
    const body = typeof init?.body === 'string' ? init.body : '{}'
    const answer = writtenTo(pathname, method, body, fx)
    if (answer) return Promise.resolve(answer)
    return method === 'GET' && READS.test(pathname) ? read(pathname, passOn, fx) : null
  }
}
