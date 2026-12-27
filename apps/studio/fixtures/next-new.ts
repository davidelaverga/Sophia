// Someone who has just come to Sophia, on the pilot's page (`fx=new`): nothing of theirs is there, and what they make on Home is
// from then on: a project, who they ask to it, and when it meets. Nothing leaves the page and no email is sent. `new=unsent`: the
// invitation is made and its email doesn't go out; `new=lost`: the first project's reply is lost, after it was made;
// `new=unheard`: nobody hears of the first time that is asked for; `new=refused`: that one is refused.
import { needsAnswer } from './fixture-api.ts'
import type { Invitation, PersonalSpace, ProjectSummary, RoomSession } from '@sophia/contracts'

export const MADE_KEY = 'fixture.next.new'
const KEY = MADE_KEY
const LIKE = '00000000-0000-4000-8000-0000000000aa'
const TAKES = 380

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const after = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))
const fieldOf = (init: RequestInit | undefined, name: string): string => {
  const body: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}')
  return typeof body === 'object' && body !== null ? String(Reflect.get(body, name) ?? '') : ''
}
const uuid = () => crypto.randomUUID()

const SPACE: PersonalSpace = {
  companion: 'rehearsal',
  revision: 1,
  turns: [],
  earlier: false,
  notes: [],
  releases: [],
  epoch: 1,
  days: 0,
}

/** What was made on this page, kept for the tab. */
function making() {
  const kept: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]')
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- this page's own, written below
  let made = (Array.isArray(kept) ? kept : []) as ProjectSummary[]
  return {
    all: () => made,
    keep: (next: ProjectSummary[]) => {
      made = next
      sessionStorage.setItem(KEY, JSON.stringify(next))
    },
  }
}
type Made = ReturnType<typeof making>
type Answers = Record<string, (project: ProjectSummary, init?: RequestInit) => Promise<Response> | Response>

export const emptyBoard = (projectId: string) =>
  json({
    schema_version: 'sophia.work.board.v1',
    project_id: projectId,
    snapshot_cursor: '1',
    observed_at: new Date().toISOString(),
    coverage: 'complete',
    goals: [],
  })

const invitation = (email: string, sent: boolean): Invitation => ({
  id: uuid(),
  kind: 'member',
  role: 'editor',
  email,
  sessionId: null,
  expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  maxUses: 1,
  uses: 0,
  revokedAt: null,
  emailStatus: sent ? 'sent' : 'failed',
  createdAt: new Date().toISOString(),
  url: `${window.location.origin}/join#synthetic-invitation-token-0001`,
})

const sessionOf = (init?: RequestInit): RoomSession => ({
  id: uuid(),
  title: fieldOf(init, 'title'),
  startsAt: fieldOf(init, 'startsAt'),
  endsAt: fieldOf(init, 'endsAt'),
  timeZone: fieldOf(init, 'timeZone'),
})

/** A project with nothing in it yet. */
export async function emptySnapshot(read: (path: string) => Promise<Response>, projectId: string, title: string) {
  const body: unknown = await (await read(`/api/v1/projects/${LIKE}/snapshot`)).json()
  const like = typeof body === 'object' && body !== null ? body : {}
  return json({ ...like, projectId, title, goals: [], work: [], artifacts: [], lobby: [], sessions: [] })
}

/** The first time that is asked for isn't called: nobody hears of it, or it is refused. Any other is; null says so. */
function firstMeeting(fx: ReadonlySet<string>) {
  let asks = 0
  return (): Response | null => {
    asks += 1
    if (asks > 1) return null
    if (fx.has('new=unheard')) throw new TypeError('Failed to fetch')
    return fx.has('new=refused')
      ? json({ code: 'conflict', message: 'That time is taken', requestId: uuid(), retry: 'never' }, 409)
      : null
  }
}

/** What is asked of one of them. */
const answersOf = (
  made: Made,
  fx: ReadonlySet<string>,
  read: (path: string) => Promise<Response>,
  meets = firstMeeting(fx),
): Answers => ({
  'GET snapshot': ({ projectId, title }) => emptySnapshot(read, projectId, title),
  'GET plans': ({ projectId }) => emptyBoard(projectId),
  'POST invitations': async (_, init) => {
    await after(TAKES)
    return json(invitation(fieldOf(init, 'email'), !fx.has('new=unsent')))
  },
  'POST sessions': async ({ projectId }, init) => {
    await after(TAKES)
    const refused = meets()
    if (refused) return refused
    const session = sessionOf(init)
    made.keep(made.all().map((p) => (p.projectId === projectId ? { ...p, nextSession: session } : p)))
    return json(session)
  },
})

/** A meeting that was called on this page is called off. */
function calledOff(made: Made, pathname: string): Promise<Response> | null {
  const [, id] = /^\/api\/v1\/sessions\/([^/]+)\/cancel$/u.exec(pathname) ?? []
  if (!id) return null
  const session = made.all().find((p) => p.nextSession?.id === id)?.nextSession
  made.keep(made.all().map((p) => (p.nextSession?.id === id ? { ...p, nextSession: null } : p)))
  const answer = session ? json(session) : json({ code: 'not_found', message: 'No such meeting', retry: 'never' }, 404)
  return after(TAKES).then(() => answer)
}

/** One key makes one, however often it is asked. */
function creates(made: Made, loses: boolean) {
  const keys = new Map<string, string>()
  return async (init?: RequestInit) => {
    await after(TAKES)
    const key = new Headers(init?.headers).get('idempotency-key') ?? uuid()
    const had = keys.get(key)
    const projectId = had ?? uuid()
    keys.set(key, projectId)
    if (!had) {
      const one = { projectId, title: fieldOf(init, 'title'), role: 'admin' as const, members: 1 }
      made.keep([...made.all(), { ...one, room: null, nextSession: null, releases: [] }])
      if (loses && keys.size === 1) throw new TypeError('Failed to fetch')
    }
    return json({ projectId, cursor: '1' })
  }
}

/** The answer of a page where nothing was made yet, or null for any other request. */
export function startNew(fx: ReadonlySet<string>, read: (path: string) => Promise<Response>) {
  const made = making()
  const [of, create] = [answersOf(made, fx, read), creates(made, fx.has('new=lost'))]
  const reads: Record<string, () => unknown> = {
    '/api/v1/projects': () => ({ projects: made.all(), personalEpoch: 1 }),
    '/api/v1/projects/archived': () => ({ projects: [], personalEpoch: 1 }),
    '/api/v1/me/needs': () => ({ ...needsAnswer(Date.now(), true), needs: [] }),
    '/api/v1/me/invitations': () => ({ invitations: [] }),
    '/api/v1/personal': () => SPACE,
  }
  return (pathname: string, method: string, init?: RequestInit): Promise<Response> | null => {
    if (!fx.has('new')) return null
    if (method === 'POST' && pathname === '/api/v1/projects') return create(init)
    const all = method === 'GET' ? reads[pathname] : undefined
    if (all) return after(120).then(() => json(all()))
    const off = method === 'POST' && calledOff(made, pathname)
    if (off) return off
    const [, id, what] = /^\/api\/v1\/projects\/([^/]+)\/([a-z]+)$/u.exec(pathname) ?? []
    const project = made.all().find((p) => p.projectId === id)
    const answer = of[`${method} ${what ?? ''}`]
    return project && answer ? Promise.resolve(answer(project, init)) : null
  }
}
