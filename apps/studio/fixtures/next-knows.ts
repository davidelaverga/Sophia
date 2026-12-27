// What Home says that the records already had (docs/plans/what-sophia-knows.md), on the pilot's page (`fx=knows`): tasks people gave
// each other, an invitation, a proposal for a brief, and what changed in each project since it was last open here. `knows=after`:
// someone whose first meeting ended three quarters of an hour ago, with what it left in the brief. `knows=refuse`: neither the
// invitation nor the proposal can be accepted. `knows=unsaid`: their only project has nothing in it, nor what it is for.
// `done=lost`: the first task marked as done is, and its answer never comes; with `done=blind`, nor can the tasks be read until it is
// marked again; with `done=refuse`, it is refused. Simulated: nothing leaves the page.
import type {
  MissionContext,
  MissionDecision,
  MissionEntry,
  PendingInvitation,
  ProjectSummary,
} from '@sophia/contracts'
import {
  doneAnswer,
  ownerAnswer,
  projectPage,
  type Answer,
  type HumanTask,
  type HumanTasks,
  type TaskWorld,
} from './human-tasks-data.ts'
import { emptyBoard, emptySnapshot, MADE_KEY } from './next-new.ts'

const id = (tail: string) => `00000000-0000-4000-8000-${tail.padStart(12, '0')}`
const [OWN, ME] = [id('aa'), id('a0a1')]
const PEOPLE = { lucia: id('a0b2'), tomas: id('a0b3'), noor: id('a0b4') }
const NAMES = new Map([
  [ME, 'Mara'],
  [PEOPLE.lucia, 'Lucía Ortega'],
  [PEOPLE.tomas, 'Tomás'],
  [PEOPLE.noor, 'Noor'],
])
const [LAUNCH, TALKS, OFFICE, BRAND] = [id('d1'), id('d2'), id('d3'), id('d9')]
const HOUR = 3_600_000
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString()

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const after = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

// ── Tasks ───────────────────────────────────────────────────────────────────────────────────────────────────────────
let made = 0
const task = (title: string, ownerId: string | null, createdBy: string, hours: number, doneBy?: string): HumanTask => ({
  taskId: id(`e${String((made += 1)).padStart(3, '0')}`),
  title,
  ownerId,
  state: doneBy ? 'done' : 'open',
  revision: 1,
  createdBy,
  createdAt: ago(hours),
  doneBy: doneBy ?? null,
  doneAt: doneBy ? ago(1) : null,
  origin: null,
})
const listOf = (...list: HumanTask[]): HumanTasks => ({
  list,
  byKey: new Map(),
  unavailable: new Set(),
  proposed: false,
})
const TASKS = new Map<string, HumanTasks>([
  [
    OWN,
    listOf(
      task('Send Ana the two contracts', ME, PEOPLE.lucia, 3),
      task('Book the room for Thursday', PEOPLE.tomas, ME, 20),
      task('Find a second reader', null, PEOPLE.lucia, 30),
    ),
  ],
  [LAUNCH, listOf(task('Choose the photo for the cover', ME, PEOPLE.noor, 26))],
  [TALKS, listOf(task('Write to the last three', PEOPLE.lucia, ME, 50, PEOPLE.lucia))],
])
const worldOf = (projectId: string): TaskWorld => ({
  projectId,
  me: ME,
  role: 'editor',
  members: new Set(NAMES.keys()),
  nameOf: (who) => NAMES.get(who) ?? null,
  versions: new Map(),
  report: { artifactId: id('0'), title: '' },
})
const answerOf = ({ status, body }: Answer) => json(body, status)

function tasksAnswer(projectId: string, rest: string, method: string, init?: RequestInit): Response | null {
  const tasks = TASKS.get(projectId) ?? listOf()
  const world = worldOf(projectId)
  if (method === 'GET' && rest === '') return json(projectPage(tasks, world, null))
  const [, taskId, act] = /^\/([0-9a-f-]{36})(?:\/(owner|done))?$/u.exec(rest) ?? []
  if (!taskId || !act) return null
  const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}')
  const key = new Headers(init?.headers).get('idempotency-key') ?? ''
  return answerOf(
    act === 'done' ? doneAnswer(tasks, world, taskId, key, body) : ownerAnswer(tasks, world, taskId, body),
  )
}

// ── The briefs ──────────────────────────────────────────────────────────────────────────────────────────────────────
const decision = (n: number, statement: string, over: Partial<MissionDecision>): MissionDecision => ({
  id: id(`f${String(n)}`),
  revision: 1,
  kind: 'mission',
  state: 'proposed',
  statement,
  purpose: null,
  destination: null,
  origin: null,
  textKind: 'sophia_paraphrase',
  proposedBy: PEOPLE.lucia,
  proposedVia: 'voice',
  createdAt: ago(5),
  baseMissionRevision: 1,
  stale: false,
  supersedesDecisionId: null,
  supportingEntryIds: [],
  decidedBy: null,
  decidedAt: null,
  decidedVia: null,
  sourceId: id(`fa${String(n)}`),
  sha256: 'a'.repeat(64),
  proposedByName: 'Lucía Ortega',
  decidedByName: null,
  ...over,
})
const note = (n: number, text: string, hours: number): MissionEntry => ({
  id: id(`fb${String(n)}`),
  kind: 'observation',
  epistemic: 'reported',
  state: 'current',
  text,
  textKind: 'sophia_paraphrase',
  authoredBy: 'sophia',
  actorId: ME,
  origin: 'voice',
  exchangeId: null,
  inputEpoch: null,
  relatedEntryId: null,
  supersedesEntryId: null,
  supersededById: null,
  goalId: null,
  decisionId: null,
  sourceId: id(`fc${String(n)}`),
  sha256: 'b'.repeat(64),
  ledgerRevision: n,
  observedAt: ago(hours),
  recordedAt: ago(hours),
  changedAt: null,
  authorName: null,
})
const accepted = { state: 'accepted', decidedBy: PEOPLE.tomas, decidedByName: 'Tomás', decidedVia: 'studio' } as const
let taken = false
const PROPOSED = decision(1, 'Every team that tries it for a week can say in one sentence what changed for them.', {})

/** What it is for once that was accepted. */
const NOW_FOR = { statement: PROPOSED.statement, purpose: null }
const missionIn = (brief: object): object => {
  const is: unknown = Reflect.get(brief, 'mission')
  return typeof is === 'object' && is !== null ? is : {}
}
const briefOf = (projectId: string): Partial<MissionContext> => {
  if (projectId === LAUNCH)
    return taken
      ? { pending: [], decided: [{ ...PROPOSED, ...accepted, decidedBy: ME, decidedAt: ago(0) }] }
      : { pending: [PROPOSED], decided: [] }
  if (projectId === TALKS)
    return {
      pending: [],
      decided: [
        decision(2, 'Talk only to teams under twenty people', { ...accepted, kind: 'constraint', decidedAt: ago(2) }),
      ],
    }
  return { pending: [], decided: [] }
}
/** Of a project nobody said the purpose of, and once it was said here. */
const saidFor = (): Partial<MissionContext> => {
  const nothing = { pending: [], decided: [], entries: [], constraints: [] }
  return taken ? { ...nothing, readState: 'present' } : { ...nothing, readState: 'empty', mission: null }
}
const AFTER: Partial<MissionContext> = {
  pending: [],
  entries: [
    note(1, 'The first version is for teams that already meet every week.', 1.4),
    note(2, 'Tomás worries that two weeks is too short for the film.', 1.2),
    note(3, 'They want one page that says what is new.', 1),
  ],
  decided: [decision(3, 'Launch with one page and no film', { ...accepted, kind: 'constraint', decidedAt: ago(0.95) })],
}

// ── The invitation ──────────────────────────────────────────────────────────────────────────────────────────────────
let joined = sessionStorage.getItem('fixture.next.joined') === '1'
const INVITED: PendingInvitation = {
  id: id('91'),
  projectId: BRAND,
  projectTitle: 'Brand refresh',
  inviter: 'noor@company.com',
  role: 'editor',
  expiresAt: new Date(Date.now() + 6.2 * 24 * HOUR).toISOString(),
}
/** What they are in since they accepted. */
export const joinedListed = (): ProjectSummary[] =>
  joined
    ? [
        {
          projectId: BRAND,
          title: 'Brand refresh',
          role: 'editor',
          members: 4,
          room: null,
          nextSession: null,
          releases: [],
        },
      ]
    : []

// ── Since when ──────────────────────────────────────────────────────────────────────────────────────────────────────
const day = (is: string) => Date.parse(`2026-12-${is}T18:00:00Z`)
/** Whoever has met once has the one project they met about. */
function onlyLaunch(): void {
  const one = { projectId: LAUNCH, title: 'Spring launch', role: 'admin', members: 3 }
  sessionStorage.setItem(MADE_KEY, JSON.stringify([{ ...one, room: null, nextSession: null, releases: [] }]))
}

/** When each was last open here, once for the tab: from then on it is as they go. */
function seeds(isAfter: boolean): void {
  const SEEDED = 'fixture.next.knows'
  if (sessionStorage.getItem(SEEDED) === (isAfter ? 'after' : 'knows')) return
  sessionStorage.setItem(SEEDED, isAfter ? 'after' : 'knows')
  const last = isAfter
    ? { [LAUNCH]: Date.now() }
    : { [OWN]: day('10'), [LAUNCH]: day('08'), [TALKS]: day('14'), [OFFICE]: Date.now() }
  localStorage.setItem(`sophia.project.last.v1.${ME}`, JSON.stringify(last))
  if (!isAfter) return
  const met = { id: id('51'), projectId: LAUNCH, title: 'First meeting', startsAt: ago(1.5), endsAt: ago(0.75) }
  localStorage.setItem(`sophia.home.met.v1.${ME}`, JSON.stringify([met]))
  localStorage.setItem(`sophia.home.last.v1.${ME}`, ago(1.6))
  onlyLaunch()
}

const OF_PROJECT = /^\/api\/v1\/projects\/([^/]+)\/([a-z]+)(.*)$/u
const REFUSED = {
  code: 'dependency_unavailable',
  message: 'This can’t be done right now.',
  retry: 'same_admission_key',
}

let marked = 0
/** The tasks, and by `done` what goes wrong with the first that is marked as done. */
const tasksAnswered = (
  fx: ReadonlySet<string>,
  projectId: string,
  rest: string,
  method: string,
  init?: RequestInit,
): Promise<Response> | null => {
  const first = rest.endsWith('/done') && (marked += 1) === 1
  if (first && fx.has('done=refuse'))
    return after(120).then(() => json({ ...REFUSED, requestId: OWN, retry: 'never' }, 403))
  const answer = tasksAnswer(projectId, rest, method, init)
  if (!answer) return null
  const lost = first && (fx.has('done=lost') || fx.has('done=blind'))
  const unread = method === 'GET' && marked === 1 && fx.has('done=blind')
  return after(120).then(() => {
    if (lost) throw new TypeError('Failed to fetch')
    return unread ? json({ ...REFUSED, requestId: OWN, retry: 'safe_read' }, 503) : answer
  })
}

/** The answer to what this asks for, or null for any other request. */
export function startKnows(fx: ReadonlySet<string>, read: (path: string) => Promise<Response>) {
  const [isAfter, refuses] = [fx.has('knows=after'), fx.has('knows=refuse')]
  // `knows=none`: the same page with nothing of all this in it.
  const none = fx.has('knows=none')
  const unsaid = fx.has('knows=unsaid')
  const on = fx.has('knows') || isAfter || none || unsaid
  if (on && !none && !unsaid) seeds(isAfter)
  if (unsaid || (none && fx.has('new'))) onlyLaunch()
  const mission = async (projectId: string) => {
    const base: unknown = await (await read(`/api/v1/projects/${OWN}/mission?names=1&roomOrigins=1&plain=1`)).json()
    const like = typeof base === 'object' && base !== null ? base : {}
    if (unsaid) return json({ ...like, projectId, ...saidFor() })
    const own = none ? { pending: [], decided: [], entries: [] } : isAfter ? AFTER : briefOf(projectId)
    const aim = taken && projectId === LAUNCH ? { mission: { ...missionIn(like), ...NOW_FOR } } : {}
    return json({ ...like, projectId, readState: 'present', ...own, ...aim })
  }
  const accepts = async (path: string) => {
    await after(600)
    if (refuses) return json(REFUSED, 503)
    if (path.startsWith('/api/v1/invitations/')) {
      joined = true
      sessionStorage.setItem('fixture.next.joined', '1')
      return json({ projectId: BRAND })
    }
    taken = path.includes('/decision')
    const nothing = { entryId: null, sourceId: null, sha256: null, affected: [], cursor: '1' }
    const revisions = { decisionRevision: 2, ledgerRevision: 2, missionRevision: 2, eligibilityRevision: 1 }
    const what = { status: 'committed', operation: 'decide', decision: 'accepted' }
    return json({ ...nothing, ...revisions, ...what, projectId: LAUNCH, decisionId: PROPOSED.id })
  }
  /** What is read of a project here, or done to one of its tasks. */
  const projectAnswer = (pathname: string, search: string, method: string, init?: RequestInit) => {
    const [, projectId = '', what = '', rest = ''] = OF_PROJECT.exec(pathname) ?? []
    if (what === 'tasks' && !isAfter && !none && !unsaid) return tasksAnswered(fx, projectId, rest, method, init)
    return method === 'GET' ? readOf(projectId, what + rest, search) : null
  }
  const readOf = (projectId: string, what: string, search: string) => {
    if (what === 'membership') return Promise.resolve(json({ actorId: ME, role: fx.has('admin') ? 'admin' : 'editor' }))
    if (what === 'mission') return search.includes('plain=1') ? null : mission(projectId)
    return projectId === BRAND ? joinedAnswer(what) : null
  }
  const joinedAnswer = (what: string) => {
    if (what === 'snapshot') return emptySnapshot(read, BRAND, 'Brand refresh')
    return what === 'plans' ? Promise.resolve(emptyBoard(BRAND)) : null
  }
  const isAccepted = (path: string) =>
    path === `/api/v1/invitations/${INVITED.id}/accept` || path.includes('/mission/proposals')
  return (pathname: string, search: string, method: string, init?: RequestInit): Promise<Response> | null => {
    if (!on) return null
    if (method === 'GET' && pathname === '/api/v1/me/invitations')
      return Promise.resolve(json({ invitations: joined || isAfter || none || unsaid ? [] : [INVITED] }))
    if (method === 'POST' && isAccepted(pathname)) return accepts(pathname)
    return projectAnswer(pathname, search, method, init)
  }
}
