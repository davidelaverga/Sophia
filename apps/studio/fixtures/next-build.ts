// Approval and Build on the pilot's fixture page (VP-09), in front of the app's own fixture API. SIMULATED, all of it:
// the approval of a version, the Build record of that approval in the shapes api/explore-build-handoff.ts reads, the
// handoff, and a run whose events no API serves yet (BACKEND_REQUESTS.md, request 9). No Build ran: each look at the
// run's events lets the made-up run go one step further. What the page sent is kept on `window.nextBuildFixture`.
//
// Switches (`fx=`): `approve-lost` and `handoff-lost` lose the first request on its way (`-unanswered`: it is recorded
// and never answered); `approve-stale`
// refuses an approval; `handed` starts with the handoff made; `no-binding` has no repository; `build-off` serves no
// Build; `build-stop-N` ends the run after N events (3: the builder says done and nothing comes back); `build-gap`
// drops the second event from what arrives; `snapshot-off` refuses the whole-run read; `check-fails` fails the review;
// `app-waiting` leaves the app check waiting and `app-fails` fails it; `events-fail(-first)` fail the looks at the run;
// `approve-denied`, `handoff-denied` refuse without a conflict; `approve-slow`, `handoff-slow` answer late.
// Who builds (request 11, SIMULATED): your Codex subscription on your computer, which agrees with the record's one
// transport, unless `who-claude-cloud` (your Claude Code subscription in the cloud), `who-codex-low` (another
// owner's Codex, low, on their computer), `who-out` (nothing left), `who-metered` (no subscription, a VM),
// `who-quota-unknown`, `who-reset-due` (its reset time has passed), `who-unpicked` (none chosen yet) or `who-off`
// (the route is not served).
import { SESSION, VERSION_ID } from './next-studio-data.ts'
import { APPROVAL_ID, APPROVED_KEY, json, missing, version, type Slot } from './next-studio.ts'

interface BuildLog {
  /** Every approval request, with its key; the same key twice is one approval. */
  approvalPosts: { key: string; versionId: string; manifest: string; revision: number }[]
  /** Every handoff request's key; the same key twice is one handoff. */
  handoffPosts: string[]
  /** How many times the whole run was asked for after a gap. */
  snapshots: number
  /** How many times the run's events were asked for. */
  runLooks: number
}

declare global {
  interface Window {
    nextBuildFixture?: BuildLog
  }
}

const log: BuildLog = { approvalPosts: [], handoffPosts: [], snapshots: 0, runLooks: 0 }
window.nextBuildFixture = log

const HANDED_KEY = 'fixture.next.build.handed'
const STEP_KEY = 'fixture.next.build.step'
const KINDS = ['accepted', 'started', 'provider_done', 'returned', 'checked'] as const
const id = (n: number) => `00000000-0000-4000-8000-00000000090${String(n)}`
const [BINDING, EXPORT, RETURN, FILE, SOURCE] = [id(1), id(2), id(3), id(4), id(5)]
const REPOSITORY = { repositoryId: '900100', repository: 'finch-co/finch-app', defaultBranch: 'main' }
const SEED = '5eed'.repeat(10)
const CANDIDATE = 'c4d1da7e'.repeat(5)
const EXPORT_SHA = 'e0'.repeat(32)
const unavailable = () => json({ code: 'dependency_unavailable', message: 'Not now', retry: 'never' }, 503)

const SLOTS: readonly Slot[] = ['b1', 'b2', 'b3']
const slotOfApproval = (approvalId: string): Slot | null => SLOTS.find((s) => APPROVAL_ID[s] === approvalId) ?? null
const keyOf = (init: RequestInit | undefined) => new Headers(init?.headers).get('idempotency-key') ?? ''
const text = (from: unknown, key: string): string => {
  const value: unknown = typeof from === 'object' && from !== null ? Reflect.get(from, key) : ''
  return typeof value === 'string' ? value : ''
}
const bodyOf = (init: RequestInit | undefined): unknown => JSON.parse(typeof init?.body === 'string' ? init.body : '{}')

/** How far the run may go: `build-stop-N`, else to its end. */
const stopAt = (fx: ReadonlySet<string>): number => {
  const named = [...fx].find((f) => f.startsWith('build-stop-'))
  return named ? Number(named.slice('build-stop-'.length)) : KINDS.length
}
const handed = (fx: ReadonlySet<string>) => fx.has('handed') || sessionStorage.getItem(HANDED_KEY) !== null
const step = () => Number(sessionStorage.getItem(STEP_KEY) ?? '0')

const revisionOf = (body: unknown): number => {
  const revision: unknown = typeof body === 'object' && body !== null ? Reflect.get(body, 'expectedSessionRevision') : 0
  return typeof revision === 'number' ? revision : 0
}

/** `approve-stale` refuses with a conflict, `approve-denied` without one. */
function refused(fx: ReadonlySet<string>): Response | null {
  if (fx.has('approve-stale')) return json({ code: 'conflict', message: 'The session changed', retry: 'never' }, 409)
  return fx.has('approve-denied') ? json({ code: 'forbidden', message: 'Not allowed', retry: 'never' }, 403) : null
}

async function approved(init: RequestInit | undefined, fx: ReadonlySet<string>): Promise<Response> {
  const body = bodyOf(init)
  const versionId = text(body, 'prototypeVersionId')
  const slot = SLOTS.find((s) => VERSION_ID[s] === versionId)
  const key = keyOf(init)
  const first = !log.approvalPosts.some((p) => p.key === key)
  const revision = revisionOf(body)
  log.approvalPosts.push({
    key,
    versionId,
    manifest: text(body, 'expectedManifestDigest'),
    revision,
  })
  if (!slot) return missing()
  const no = refused(fx)
  if (no) return no
  // `approve-slow`: the reply takes a moment, long enough for a second press to be tried.
  if (fx.has('approve-slow')) await new Promise((resolve) => setTimeout(resolve, 1_200))
  const v = await version(slot, fx)
  // `approve-lost`: the first request never arrives; `approve-unanswered`: it is recorded and its reply never comes.
  // The same key again is answered, and is the one approval.
  if (first && fx.has('approve-lost')) throw new TypeError('Failed to fetch')
  if (sessionStorage.getItem(APPROVED_KEY) === null) {
    sessionStorage.setItem(APPROVED_KEY, `${slot}|${new Date().toISOString()}`)
  }
  if (first && fx.has('approve-unanswered')) throw new TypeError('Failed to fetch')
  const at = (sessionStorage.getItem(APPROVED_KEY) ?? '').split('|')[1] ?? ''
  return json({
    id: APPROVAL_ID[slot],
    versionId: v.id,
    manifestSha256: v.manifestSha256,
    approvedAt: at,
    acceptanceCriteria: [],
  })
}

async function exported(slot: Slot, fx: ReadonlySet<string>) {
  const v = await version(slot, fx)
  return {
    id: EXPORT,
    revision: 1,
    sha256: EXPORT_SHA,
    manifest: {
      ...REPOSITORY,
      acceptanceCriteria: [],
      approvalId: APPROVAL_ID[slot],
      bindingId: BINDING,
      files: [
        { byteCount: 4096, id: FILE, mime: 'text/html', path: 'index.html', sha256: v.entrySha256, sourceId: SOURCE },
      ],
      prototypeManifestSha256: v.manifestSha256,
      recipient: 'owner',
      seedCommit: SEED,
      transport: 'manual_owner_codex',
      versionId: v.id,
    },
  }
}

/** The checks at one step of the run: both come in at the fifth, unless a switch holds or fails one. */
function checksAt(at: number, fx: ReadonlySet<string>) {
  const done = at >= 5
  const review = done ? (fx.has('check-fails') ? 'failed' : 'passed') : 'pending'
  const held = !done || fx.has('check-fails') || fx.has('app-waiting')
  const app = held ? 'pending' : fx.has('app-fails') ? 'failed' : 'passed'
  const verified = review === 'passed' && app === 'passed'
  return { review, app, status: verified ? 'verified_in_app' : at >= 4 ? 'awaiting_verification' : 'reported' }
}

/** The Build record as the made-up run has left it: a return from the fourth event on, its review from the fifth. */
async function record(slot: Slot, fx: ReadonlySet<string>) {
  const out = handed(fx)
  const at = out ? step() : 0
  const back = at >= 4
  const { review, app, status } = checksAt(at, fx)
  return {
    revision: 1 + (out ? 1 : 0) + at,
    binding: fx.has('no-binding')
      ? null
      : { ...REPOSITORY, seedCommit: SEED, id: BINDING, revision: 1, privateConfirmed: true, provenance: 'reported' },
    export: out ? await exported(slot, fx) : null,
    returns: back
      ? [
          {
            exportId: EXPORT,
            exportSha256: EXPORT_SHA,
            repositoryId: REPOSITORY.repositoryId,
            candidateSha: CANDIDATE,
            pullRequestNumber: 41,
            id: RETURN,
            status: 'reported',
          },
        ]
      : [],
    verification: {
      status,
      currentReturnId: back ? RETURN : null,
      receipts: [],
      checks: { sourceReview: review, deployedApp: app },
    },
  }
}

async function handOver(slot: Slot, init: RequestInit | undefined, fx: ReadonlySet<string>): Promise<Response> {
  const key = keyOf(init)
  const first = !log.handoffPosts.includes(key)
  log.handoffPosts.push(key)
  if (fx.has('no-binding')) return json({ code: 'conflict', message: 'No repository', retry: 'never' }, 409)
  // `handoff-lost`: the first request never arrives; `handoff-unanswered`: it is taken and its reply never comes.
  if (first && fx.has('handoff-lost')) throw new TypeError('Failed to fetch')
  if (fx.has('handoff-denied')) return json({ code: 'forbidden', message: 'Not allowed', retry: 'never' }, 403)
  if (fx.has('handoff-slow')) await new Promise((resolve) => setTimeout(resolve, 1_200))
  if (sessionStorage.getItem(HANDED_KEY) === null) sessionStorage.setItem(HANDED_KEY, key)
  if (first && fx.has('handoff-unanswered')) throw new TypeError('Failed to fetch')
  return json(await exported(slot, fx))
}

/** The run's events. Each look that is not a whole-run read lets the run go one step further, up to its stop. */
function events(query: URLSearchParams, fx: ReadonlySet<string>): Response {
  // `events-fail-first`: the first look at the run fails; `events-fail`: every look does. Neither says where it is from.
  log.runLooks += 1
  if (fx.has('events-fail') || (fx.has('events-fail-first') && log.runLooks === 1)) return unavailable()
  if (!handed(fx)) return json({ events: [], source: 'simulated' })
  const whole = query.get('snapshot') === '1'
  if (whole) {
    log.snapshots += 1
    if (fx.has('snapshot-off')) return unavailable()
  } else {
    sessionStorage.setItem(STEP_KEY, String(Math.min(step() + 1, stopAt(fx))))
  }
  const after = Number(query.get('after') ?? '0')
  // Sequences go out as the API writes them: decimal strings.
  const all = KINDS.slice(0, step()).map((kind, i) => ({ seq: i + 1, kind }))
  const sent = all.filter((e) => e.seq > after && (whole || !fx.has('build-gap') || e.seq !== 2))
  return json({ events: sent.map((e) => ({ ...e, seq: String(e.seq) })), source: 'simulated' })
}

const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString()

const quota = (fx: ReadonlySet<string>, theirs: boolean) => ({
  percentLeft: fx.has('who-out') ? 0 : theirs ? 8 : 62,
  resetsAt: inHours(fx.has('who-reset-due') ? -1 : theirs ? 2 : 3),
})

/** Who builds what this design hands over. Made up: no tool was asked, and no quota was read. */
function who(fx: ReadonlySet<string>): Response {
  if (fx.has('who-off')) return missing()
  if (fx.has('who-unpicked')) return json({ resource: null, source: 'simulated' })
  const other = { label: 'Marco Pereira', isYou: false }
  if (fx.has('who-metered')) {
    return json({ resource: { tool: 'claude-code', plan: 'metered' }, owner: other, environment: 'vm' })
  }
  const theirs = fx.has('who-codex-low') || fx.has('who-out')
  const claude = fx.has('who-claude-cloud')
  return json({
    resource: { tool: claude ? 'claude-code' : 'codex', plan: 'subscription' },
    owner: theirs ? other : { label: 'Mina Okafor', isYou: true },
    quota: fx.has('who-quota-unknown') ? null : quota(fx, theirs),
    environment: claude ? 'cloud' : 'owner_computer',
  })
}

const WHO = new RegExp(`^/api/v1/projects/[^/]+/explore/sessions/${SESSION}/build-resource$`, 'u')
const APPROVALS = new RegExp(`^/api/v1/projects/[^/]+/explore/sessions/${SESSION}/approvals$`, 'u')
const HANDOFF = new RegExp(`^/api/v1/projects/[^/]+/explore/sessions/${SESSION}/handoff/([^/]+)/(.+)$`, 'u')

/** What approval and Build answer on the fixture page; null for anything else. `address` is the path and its query. */
export function serveBuild(
  address: string,
  method: string,
  init: RequestInit | undefined,
  fx: ReadonlySet<string>,
): Promise<Response> | null {
  const [pathname = '', search = ''] = address.split('?')
  if (APPROVALS.test(pathname)) return method === 'POST' ? approved(init, fx) : null
  if (WHO.test(pathname)) return method === 'GET' ? Promise.resolve(who(fx)) : null
  const [, approvalId, rest] = HANDOFF.exec(pathname) ?? []
  if (approvalId === undefined) return null
  const slot = slotOfApproval(decodeURIComponent(approvalId))
  if (!slot || fx.has('build-off')) return Promise.resolve(missing())
  return handoff(`${method} ${rest ?? ''}`, slot, { init, fx, query: new URLSearchParams(search) })
}

interface Asked {
  init: RequestInit | undefined
  fx: ReadonlySet<string>
  query: URLSearchParams
}

async function handoff(route: string, slot: Slot, { init, fx, query }: Asked): Promise<Response> {
  if (route === 'GET destination') return json(await record(slot, fx))
  if (route === 'POST exports') return handOver(slot, init, fx)
  return route === 'GET events' ? events(query, fx) : missing()
}
