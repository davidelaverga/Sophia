// The signed-in Studio app on its fixture page (app.tsx), with the Violet pilot's Home reads and writes answered in
// front of the app's own fixture API (e2e-next/home.spec.ts). Simulated: fictional people, the fixture project, a
// synthetic sign-in, no account. What it answers, by the page's `fx` query (kept for the tab, so a reload keeps it):
//   slow        the needs read takes 8 s            refuse401 / refuse403   the service refuses the read
//   empty       nothing waits                       expired                 two needs past their deadline
//   send=slow   a private message takes 2.5 s       send=lost    no reply ever comes (the write may have landed)
//   send=refuse the service refuses the message     (default)    the message is received once
//   url         a mention titled with a web address  markers     a private word in the reply, a project word in a decision
//   arrive      a mention arrives 15 s after opening  ticking     the decision's deadline passes 90 s after the page opened
//   projects-late   the projects read answers after 3 s    projects-fail   the projects read is refused (503)
//   seen=slow   a seen mark takes 1.5 s             seen=fail    the first seen mark is refused (503, may be asked again)
//   seen=refuse every seen mark is refused (403, never again)
//   (and `demo=1`, its own query: signs in as the fixture's person and turns the pilot on, to look at it by hand, with
//   a guide above the app that walks its scenes: fixtures/next-tour.ts; `scene=3` opens the third)
//   decide=slow / lost / expired / conflict / denied   how the first card's decision takes its answer (default: recorded)
//     (conflict: the first answer is refused and the board then serves the decision's second revision, a longer question)
//   decide=none   the board carries no decision, as the app's own fixture has it
//   door=slow / lost / refuse   how «Let in» on the guest's card is taken (default: the guest is let in and the card goes)
//   sources     a research task runs for its first 27 s, each search and page listed as it is opened (next-research.ts)
//   sources=fail   the same, but what she reads can't be loaded for the first 12 s     sources=done   it had ended before
//   reread-fail the first needs re-read (10 s or more after opening) is refused (503) after 1.2 s; later ones answer after 1.2 s
//   figures     the others in the room made their figures, as if the profile served them (next-talk.ts)
//   talk        the others in the room take turns to speak (next-talk.ts; `people=4`, its own query, says how many)
//   lively      once the call is on, the others react, write, ask Sophia and raise a hand, one after another
//               (next-lively.ts)
//   graphics    how much of the room is drawn is told by an event, and not held still (next-graphics.ts)
//   floor       the first of the others holds the floor as the page opens (app.tsx)
//   stays       Sophia is asked in from the page, and notes what one said if they let her (next-stays.ts; `stays=off`, `stays=refuse`)
// `window.nextFixture` lists what was asked: the needs reads, the marks seen, and each private message with its key,
// its epoch and its body; `delivered` holds the keys the service has taken, once each. `mode` can be set mid-test.
import { toldGraphics } from './next-graphics.ts'
import { answersOne } from './next-knocks.ts'
import { INSIDE, othersListed, sessionIn } from './next-map-many.ts'
import { flagsOf, answerFor } from './next-home-data.ts'
import type { HomeFlags } from './next-home-data.ts'
import { arriving, startTour } from './next-tour.ts'
import { PROJECT_NAME } from './demo.ts'
import { waitingAtTheDoor } from './report-data.ts'
import { firstGoal } from './work-data.ts'
import { needsOnMap } from './next-map-needs.ts'
import { startCall } from './next-call.ts'
import { lively } from './next-lively.ts'
import { figured, talking } from './next-talk.ts'
import { joinedListed, startKnows } from './next-knows.ts'
import { startNew } from './next-new.ts'
import { startMake } from './next-make.ts'
import { startStays } from './next-stays.ts'
import { serveJoin } from './next-door.ts'
import { onTheWay, opensIn, startWay } from './next-way.ts'

arriving()

type SendMode = 'ok' | 'slow' | 'lost' | 'refuse'

interface Sent {
  key: string | null
  epoch: string | null
  body: string
  path: string
}

interface Log {
  /** How the private send is answered now. */
  mode: SendMode
  sent: Sent[]
  /** Keys of the messages the service took: each is delivered once, however often it is sent. */
  delivered: string[]
  /** Every needs read, and every seen mark. */
  reads: string[]
  seen: string[]
  /** Every request the app made through `fetch` (the fixture API is answered in the page, so the network never sees them). */
  requests: { method: string; url: string; body: string; key: string | null }[]
  /**
   * Every request that was not a read, as `METHOD path`, since this tab opened: kept across page loads, so a check can
   * see what a page wrote just before it loaded again.
   */
  written: string[]
}

declare global {
  interface Window {
    nextFixture?: Log
  }
}

const KEY = 'fixture.next.fx'
const SEEN_KEY = 'fixture.next.seen'
const given = new URLSearchParams(window.location.search).get('fx')
if (given !== null) sessionStorage.setItem(KEY, given)
const fx = new Set((sessionStorage.getItem(KEY) ?? '').split(',').filter(Boolean))
startCall()
if (fx.has('talk')) talking()
if (fx.has('figures')) figured()
if (fx.has('lively')) lively()
toldGraphics(fx.has('graphics'), fx.has('graphics=real'))
const flags: HomeFlags = flagsOf(
  new URLSearchParams({
    slow: fx.has('slow') ? '1' : '0',
    refuse: fx.has('refuse401') ? '401' : fx.has('refuse403') ? '403' : '',
    empty: fx.has('empty') ? '1' : '0',
    expired: fx.has('expired') ? '1' : '0',
    url: fx.has('url') ? '1' : '0',
    markers: fx.has('markers') ? '1' : '0',
    arrive: fx.has('arrive') ? '1' : '0',
    ticking: fx.has('ticking') ? '1' : '0',
  }),
)
const MODES: readonly SendMode[] = ['slow', 'lost', 'refuse']
const WRITTEN_KEY = 'fixture.next.written'
const writtenBefore = (): string[] => {
  const value: unknown = JSON.parse(sessionStorage.getItem(WRITTEN_KEY) ?? '[]')
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}
const log: Log = {
  mode: MODES.find((m) => fx.has(`send=${m}`)) ?? 'ok',
  written: writtenBefore(),
  sent: [],
  delivered: [],
  reads: [],
  seen: [],
  requests: [],
}
window.nextFixture = log

const stored = (): string[] => {
  const value: unknown = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '[]')
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
}
const seen = new Set<string>(stored())

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
const after = (ms: number, signal?: AbortSignal | null) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener('abort', () => {
      clearTimeout(timer)
      reject(new DOMException('aborted', 'AbortError'))
    })
  })
const receipt = {
  operation: 'send_turn',
  revision: 1,
  turnId: null,
  seq: null,
  suggestionId: null,
  noteId: null,
  releaseId: null,
  projectId: null,
  erased: null,
}

const textOf = (body: unknown): string => {
  const parsed: unknown = JSON.parse(typeof body === 'string' ? body : '{}')
  const text: unknown = typeof parsed === 'object' && parsed !== null ? Reflect.get(parsed, 'text') : null
  return typeof text === 'string' ? text : ''
}

/** The demo is kept for the tab, so a reload on any address keeps it (and its guide, fixtures/next-tour.ts). */
const DEMO_KEY = 'fixture.next.demo'

/** One part of an unsigned token: base64url of its JSON. */
const tokenPart = (value: object) =>
  btoa(JSON.stringify(value)).replaceAll('=', '').replaceAll('+', '-').replaceAll('/', '_')

/**
 * `demo=1`: the page signs in as the fixture's own person and turns the pilot on by itself, so it can be opened by hand
 * in any browser to be looked at (the browser checks seed the same storage themselves, e2e-next/support.ts). Synthetic,
 * as everything here: an unsigned session only this page's synthetic Auth service ever sees.
 */
/** What the Auth service gives whoever signs in. */
function sessionOf(person: { id: string; email: string }) {
  const exp = Math.floor(Date.now() / 1000) + 24 * 3600
  const claims = { sub: person.id, email: person.email, role: 'authenticated', aud: 'authenticated', exp }
  return {
    access_token: `${tokenPart({ alg: 'none', typ: 'JWT' })}.${tokenPart({ ...claims, is_anonymous: false })}.synthetic`,
    refresh_token: `synthetic-refresh-${person.id}`,
    token_type: 'bearer',
    expires_in: 24 * 3600,
    expires_at: exp,
    user: {
      id: person.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: person.email,
      is_anonymous: false,
      app_metadata: { provider: 'email' },
      user_metadata: {},
      created_at: '2026-10-01T00:00:00Z',
    },
  }
}

function seedDemo(): boolean {
  if (new URLSearchParams(window.location.search).get('demo') === '1') sessionStorage.setItem(DEMO_KEY, '1')
  if (sessionStorage.getItem(DEMO_KEY) !== '1') return false
  const person = { id: '00000000-0000-4000-8000-00000000a0a1', email: 'mara@sophia.test' }
  localStorage.setItem('sophia.next', 'on')
  if (onTheWay()) startWay(person, sessionOf)
  else localStorage.setItem('sb-127-auth-token', JSON.stringify(sessionOf(person)))
  return true
}

const PROJECT = '00000000-0000-4000-8000-0000000000aa'
/** The page's own person: the one `demo=1` signs in, and the one the browser checks seed. */
const PERSON = '00000000-0000-4000-8000-00000000a0a1'
const DECISION_NEED = 'decision:d1'
/** The decision the first card is about, on the project's board, for the page's own person to decide. */
const decisionD1 = () => ({
  decision_id: 'd1',
  revision: revised ? 2 : 1,
  work_id: 'work-1',
  plan_id: 'plan-1',
  plan_revision: 2,
  candidate_version_ref: null,
  question: revised ? REVISED_QUESTION : 'Ship the retry with the hotfix?',
  decider_id: PERSON,
  choices: [
    { key: 'ship', label: 'Ship it with the hotfix' },
    { key: 'hold', label: 'Hold it for the next release' },
  ],
  expires_at: new Date(Date.now() + 20 * 60_000).toISOString(),
  state: seen.has(DECISION_NEED) ? 'accepted' : 'proposed',
  selected_choice: decided,
  choice_receipt_id: decided ? 'receipt-d1' : null,
  plan_reaction: decided ? 'pending' : 'not_needed',
})
let decided: string | null = null
/** `decide=conflict`: the decision moved to its second revision while the person was choosing on the first. */
let revised = false
const REVISED_QUESTION = 'Ship the retry with the hotfix, now that the export fix is out of it and ships next week?'
/** How many answers the page took, so `decide=lost` can lose only the first reply. */
let answersTaken = 0

/** The project's board with that decision (`fx` without `decide=none`); the app's own fixture reads no decision. */
function boardWithDecision(): Response {
  return json({
    schema_version: 'sophia.work.board.v1',
    project_id: PROJECT,
    snapshot_cursor: '1',
    observed_at: new Date().toISOString(),
    coverage: 'complete',
    // The project's own goal with its plan and tasks (work-data.ts), so a card that opens Tasks lands on its record:
    // the task that waits on the permission, and the decision. A board with the decision alone left Tasks empty.
    goals: [{ ...waitingOnThePerson(firstGoal('mara')), decisions: [decisionD1()] }],
  })
}

/**
 * The permission Home's card says waits on the page's own person names them on the board too: the app's fixture has
 * another member answer it, and a card that says «Waiting on you» over a record that says someone else would read as
 * a fault of Home's.
 */
function waitingOnThePerson<T extends { items: { waiting_on: { kind: string; respondent_id: string | null }[] }[] }>(
  goal: T,
): T {
  const items = goal.items.map((item) => ({
    ...item,
    waiting_on: item.waiting_on.map((w) => (w.kind === 'native_permission' ? { ...w, respondent_id: PERSON } : w)),
  }))
  return { ...goal, items }
}

/** Why an answer is refused, by `fx`; a conflict refuses only an answer to the first revision, and moves the board on. */
function rejectionOf(revision: string): 'expired' | 'conflict' | 'denied' | null {
  if (fx.has('decide=expired')) return 'expired'
  if (fx.has('decide=denied')) return 'denied'
  if (!fx.has('decide=conflict') || revision !== '1') return null
  revised = true
  return 'conflict'
}

/**
 * The answer to that decision, by `fx`: `decide=slow` takes 1.5 s, `decide=lost` loses its first reply after recording
 * it, `decide=expired` and `decide=denied` refuse it, `decide=conflict` refuses the first and serves the decision's next
 * revision, which takes its answer; otherwise it is recorded and the need goes.
 */
async function answerD1(init: RequestInit | undefined): Promise<Response> {
  const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : null
  const field = (name: string) => (typeof body === 'object' && body !== null ? String(Reflect.get(body, name)) : '')
  answersTaken += 1
  if (fx.has('decide=slow')) await after(1500, init?.signal)
  const rejection = rejectionOf(field('revision'))
  if (!rejection) {
    decided = field('choice')
    seen.add(DECISION_NEED)
    sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen]))
  }
  log.requests.push({
    method: 'POST',
    url: `/decisions/d1/answer`,
    body: `${field('choice')} ${field('operation_id')}`,
    key: null,
  })
  if (fx.has('decide=lost') && answersTaken === 1) throw new TypeError('Failed to fetch')
  return json({
    schema_version: 'sophia.work.receipt.v1',
    operation_id: field('operation_id'),
    receipt_id: 'receipt-d1',
    project_id: PROJECT,
    work_id: 'work-retry',
    assignment_id: null,
    assignment_generation: null,
    kind: 'decision',
    revision: 2,
    observed_at: new Date().toISOString(),
    admission: rejection ? 'rejected' : 'recorded',
    // The contract's own rule: a rejected answer was never sent on, and has no effect.
    delivery: rejection ? 'not_sent' : 'not_applicable',
    effect: rejection ? 'not_applicable' : 'choice_recorded',
    rejection,
    evidence_refs: ['fixture-decision'],
  })
}

/** The board and the decision's answer, where the page serves them itself; null for anything else. */
function decisionRoutes(pathname: string, method: string, init: RequestInit | undefined): Promise<Response> | null {
  if (fx.has('decide=none')) return null
  if (method === 'GET' && pathname === `/api/v1/projects/${PROJECT}/plans`) return Promise.resolve(boardWithDecision())
  if (method === 'POST' && pathname === `/api/v1/projects/${PROJECT}/decisions/d1/answer`) return answerD1(init)
  return null
}

const GUEST_NEED = 'guest:g1'
const DOOR = /^\/api\/v1\/lobby\/[^/]+\/decision$/
/** How many answers the door took, so `door=lost` can lose only the first reply. */
let doorAnswers = 0

/**
 * «Let in» from the guest's card, by `fx`: `door=slow` takes 1.5 s, `door=refuse` refuses it, `door=lost` loses its
 * first reply after letting the guest in; otherwise the guest is let in and the need goes. The answer is the room's
 * own door's (fixture-api.ts), by the entry that waits there, so the room stops listing the guest too.
 */
async function answerDoor(init: RequestInit | undefined): Promise<Response> {
  doorAnswers += 1
  if (fx.has('door=slow')) await after(1500, init?.signal)
  if (fx.has('door=refuse')) return json({ code: 'forbidden', message: 'Not permitted', retry: 'never' }, 403)
  const answer = await inner(`/api/v1/lobby/${waitingAtTheDoor.id}/decision`, init)
  seen.add(GUEST_NEED)
  sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen]))
  if (fx.has('door=lost') && doorAnswers === 1) throw new TypeError('Failed to fetch')
  return answer
}

/** `reread-fail` has refused its one re-read. */
let rereadFailed = false

async function readNeeds(signal?: AbortSignal | null): Promise<Response> {
  log.reads.push('needs')
  // `reread-fail`: the first re-read (one that starts 10 s or more after the page opened) is refused after a moment,
  // once; those after it go after a moment. By the clock, not by count: a development build reads twice as it mounts.
  if (fx.has('reread-fail') && performance.now() >= 10_000) {
    await after(1200, signal)
    if (!rereadFailed) {
      rereadFailed = true
      return json({ code: 'dependency_unavailable', message: 'Not now', retry: 'safe_read' }, 503)
    }
  }
  if (flags.slow) await after(8000, signal)
  if (flags.refuse) return json({ code: 'forbidden', message: 'Not permitted', retry: 'never' }, flags.refuse)
  return json(onTheBoard(answerFor(flags, Date.now(), seen)))
}

/**
 * The needs as the rest of this page holds their records. The permission names the task that holds its wait on the
 * board this page serves (work-data.ts, `work-1`). In the guided demo the guest is the one who waits at the room's own
 * door (report-data.ts), so the card and the door name one person. With `fx=map` the decision and the permission are
 * the two that wait on the map (next-map.ts), so a card and its piece say the same.
 */
function onTheBoard<T extends { needs: Record<string, unknown>[] }>(answer: T): T {
  if (fx.has('map')) return { ...answer, needs: needsOnMap(answer.needs) }
  const needs = answer.needs.map((n) => {
    const ref = n['ref']
    if (n['kind'] === 'guest' && demo) return { ...n, title: waitingAtTheDoor.displayName }
    if (n['kind'] !== 'permission' || typeof ref !== 'object' || ref === null) return n
    return { ...n, ref: { ...ref, within: 'work-1' } }
  })
  return { ...answer, needs }
}

/** The seen marks that were refused once already (`seen=fail` refuses only the first). */
const failedOnce = new Set<string>()

async function markSeen(id: string, signal: AbortSignal | null | undefined): Promise<Response> {
  if (fx.has('seen=slow')) await after(1500, signal)
  if (fx.has('seen=refuse')) return json({ code: 'forbidden', message: 'Not permitted', retry: 'never' }, 403)
  if (fx.has('seen=fail') && !failedOnce.has(id)) {
    failedOnce.add(id)
    return json({ code: 'dependency_unavailable', message: 'Not now', retry: 'safe_read' }, 503)
  }
  seen.add(id)
  sessionStorage.setItem(SEEN_KEY, JSON.stringify([...seen]))
  log.seen.push(id)
  return new Response(null, { status: 204 })
}

async function takeMessage(init: RequestInit | undefined, headers: Headers): Promise<Response> {
  const key = headers.get('idempotency-key')
  const epoch = headers.get('x-sophia-personal-epoch')
  log.sent.push({ key, epoch, body: JSON.stringify({ text: textOf(init?.body) }), path: '/api/v1/personal/turns' })
  if (log.mode === 'slow') await after(2500, init?.signal)
  if (log.mode === 'lost') throw new TypeError('Failed to fetch')
  if (log.mode === 'refuse') return json({ code: 'invalid_request', message: 'Not accepted', retry: 'never' }, 400)
  if (key && !log.delivered.includes(key)) log.delivered.push(key)
  return json(receipt)
}

const demo = seedDemo()
// `fx=back`: they were last on their Home yesterday afternoon.
if (fx.has('back')) {
  localStorage.setItem(`sophia.home.last.v1.${PERSON}`, new Date(Date.now() - 20 * 3_600_000).toISOString())
}
// What this page answers itself is read before the app starts: a first read that went by it stayed on screen.
const [{ serveStudio }, { serveBuild }, { startResearch }, { startMap }, { startPersonal }] = await Promise.all([
  import('./next-studio.ts'),
  import('./next-build.ts'),
  import('./next-research.ts'),
  import('./next-map.ts'),
  import('./next-personal.ts'),
])
// The app's root wears the pilot's look before anything is drawn, where the pilot is on (app/App.tsx); this page starts
// below it.
if ((await import('../src/app/next.ts')).NEXT) {
  const [{ wearRoomLook }] = await Promise.all([
    import('../src/next/room-look/wear.ts'),
    import('../src/next/theme/violet.css'),
    import('../src/next/room-look/room-look.css'),
    import('../src/next/theme/board.css'),
    import('../src/next/room-look/face.css'),
    import('../src/next/theme/night.css'),
  ])
  wearRoomLook()
}
await import('./app.tsx')
if (demo) startTour()
const serveResearch = startResearch(fx)
const serveMap = startMap(fx)
const personal = startPersonal(fx)
const serveKnows = startKnows(fx, (path) => window.fetch(path))
const serveNew = startNew(fx, (path) => window.fetch(path))
const serveStays = startStays(fx, (path) => window.fetch(path))
const serveMake = startMake(fx)
const inner = window.fetch.bind(window)
const SEEN = /^\/api\/v1\/me\/needs\/([^/]+)\/seen$/

/** The projects list the page makes slow or refuses (`projects-late`, `projects-fail`); null when it leaves it be. */
function projectsRead(init: RequestInit | undefined, passOn: () => Promise<Response>): Promise<Response> | null {
  if (fx.has('projects-fail')) {
    return Promise.resolve(json({ code: 'dependency_unavailable', message: 'Not now', retry: 'safe_read' }, 503))
  }
  if (fx.has('projects-late')) return after(3000, init?.signal).then(passOn)
  if (personal.epoch() > 1) return passOn().then(inEpoch)
  return demo ? passOn().then(namedAsTheCards) : null
}

/** Once the person's space was erased, the list says so by its epoch, which is how another page of theirs hears of it. */
async function inEpoch(answer: Response): Promise<Response> {
  const body: unknown = await (demo ? await namedAsTheCards(answer) : answer).json()
  return json({ ...(typeof body === 'object' && body), personalEpoch: personal.epoch() }, answer.status)
}

const MANY = fx.has('map=many')

/**
 * In the guided demo the project goes by one name: the app's fixture lists it as «Fixture project» while the needs
 * name it as the demo does, so the way into its room and the cards about it read as two projects. Here the list takes
 * the needs' name. Any other page keeps the list as the app's fixture gives it.
 */
async function namedAsTheCards(answer: Response): Promise<Response> {
  if (!answer.ok) return answer
  const body: unknown = await answer.clone().json()
  if (typeof body !== 'object' || body === null) return answer
  const listed: unknown = Reflect.get(body, 'projects')
  if (!Array.isArray(listed)) return answer
  const projects = listed.map((p: unknown) =>
    typeof p === 'object' && p !== null && Reflect.get(p, 'projectId') === PROJECT
      ? { ...p, title: PROJECT_NAME, ...(MANY && ownRoom()) }
      : p,
  )
  return json(
    // `map=alone`: the project of the page is the only one there is.
    {
      ...body,
      projects: MANY && !fx.has('map=alone') ? [...projects, ...othersListed(fx), ...joinedListed()] : projects,
    },
    answer.status,
  )
}

/** Who is in the page's own project now (`map=here`; with `map=nobody`, no one), or when it meets next: with `map=soon`, in eight minutes. */
const ownRoom = () =>
  fx.has('map=here')
    ? { room: INSIDE, nextSession: sessionIn(fx.has('map=soon') ? 7 : 200, 'Rollout review') }
    : {
        ...(fx.has('map=nobody') && { room: { people: [], sophia: false } }),
        nextSession: sessionIn(25, 'Weekly sync'),
      }

/** The research at work, then Approval and Build (it reads the query), then the Studio loop; null for anything else. */
const servePilot = (
  pathname: string,
  search: string,
  method: string,
  init: RequestInit | undefined,
  passOn: () => Promise<Response>,
) =>
  serveJoin(pathname, init) ??
  serveMake(pathname, method, init) ??
  serveStays(pathname, search, method, init) ??
  serveKnows(pathname, search, method, init) ??
  serveNew(pathname, method, init) ??
  serveMap(pathname, method, init, passOn) ??
  personal.serve(pathname, method, search, init) ??
  serveResearch(pathname, method, passOn) ??
  serveBuild(pathname + search, method, init, fx) ??
  serveStudio(pathname, method, init, fx)

/** A seen mark's answer, or null when the address is not one. */
function seenMark(pathname: string, init: RequestInit | undefined): Promise<Response> | null {
  const marked = SEEN.exec(pathname)
  return marked ? markSeen(decodeURIComponent(marked[1] ?? ''), init?.signal) : null
}

/** One of the three there, or the one there always is. */
function atTheDoor(pathname: string, init: RequestInit | undefined): Promise<Response> {
  const one = answersOne(pathname, init)
  return one ? Promise.resolve(json(one)) : answerDoor(init)
}

/** What this page answers itself, or null for the app's own fixture API. */
function serve(
  pathname: string,
  method: string,
  init: RequestInit | undefined,
  passOn: () => Promise<Response>,
  search: string,
): Promise<Response> | null {
  const studio = servePilot(pathname, search, method, init, passOn) ?? decisionRoutes(pathname, method, init)
  if (studio) return studio
  if (method === 'GET' && pathname === '/api/v1/me/needs') return readNeeds(init?.signal)
  if (method === 'GET' && pathname === '/api/v1/projects') return projectsRead(init, passOn)
  if (method !== 'POST') return null
  if (pathname === '/api/v1/personal/turns') return takeMessage(init, new Headers(init?.headers))
  return DOOR.test(pathname) ? atTheDoor(pathname, init) : seenMark(pathname, init)
}

/** A request as the checks read it. */
const asSent = (method: string, url: string, init: RequestInit | undefined) => ({
  method,
  url,
  body: typeof init?.body === 'string' ? init.body : '',
  key: new Headers(init?.headers).get('idempotency-key'),
})

window.fetch = (input, init) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  const method = (init?.method ?? 'GET').toUpperCase()
  const at = new URL(href, window.location.href)
  log.requests.push(asSent(method, at.pathname + at.search, init))
  if (method !== 'GET') {
    log.written.push(`${method} ${at.pathname}`)
    sessionStorage.setItem(WRITTEN_KEY, JSON.stringify(log.written))
  }
  const passOn = () => inner(input, init)
  const late = fx.has('opens') && method === 'GET' ? opensIn(at.pathname) : 0
  if (late > 0) return after(late).then(() => serve(at.pathname, method, init, passOn, at.search) ?? passOn())
  return serve(at.pathname, method, init, passOn, at.search) ?? passOn()
}
