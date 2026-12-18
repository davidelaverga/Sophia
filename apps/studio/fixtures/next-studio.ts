// The Studio loop's fixture API (VP-08), in front of the app's own on the pilot's fixture page (fixtures/next-app.tsx).
// SIMULATED: it answers the design session, a preview permit for one exact version, feedback saved against a version,
// and the two routes no API serves yet (the element map and a new version from pinned comments) from a recording
// (fixtures/next-studio-data.ts). What the page sent is kept on `window.nextStudioFixture` for the checks.
import { membership } from './data.ts'
import { BRIEF, COOP, elementsOf, pageHtml, SESSION, SUMMARY, VERSION_ID, type PageKey } from './next-studio-data.ts'

interface StudioLog {
  /** Every comment saved: the version, its checksums, the view and the words. */
  feedback: {
    versionId: string
    entrySha256: string
    manifestSha256: string
    viewId: string
    text: string
    key: string
  }[]
  /** Every new version asked for from pinned comments. */
  asked: { versionId: string; comments: unknown }[]
  /** How many times the recorded session's version was read. */
  edits: number
  /** Anything a frame managed to say to the page. It must stay empty. */
  escaped: string[]
}

declare global {
  interface Window {
    nextStudioFixture?: StudioLog
  }
}

const log: StudioLog = { feedback: [], asked: [], edits: 0, escaped: [] }
window.nextStudioFixture = log
window.addEventListener('message', (event) => {
  if (event.source !== window) log.escaped.push(String(event.data))
})

const B3_KEY = 'fixture.next.studio.b3'
const DIRECTION = '00000000-0000-4000-8000-0000000008d0'
const content = `http://localhost:${window.location.port}`

export const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })
export const missing = () => new Response('Not found', { status: 404 })

async function sha(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export type Slot = keyof typeof VERSION_ID

/** Which page a version shows now: B2 can be rendered again (`b2-rerendered`), with another checksum. */
const pageOf = (slot: Slot, fx: ReadonlySet<string>): PageKey =>
  slot === 'b2' && fx.has('b2-rerendered') ? 'b2r' : slot

export async function version(slot: Slot, fx: ReadonlySet<string>) {
  const html = pageHtml(pageOf(slot, fx), window.location.origin)
  const number = Number(slot.slice(1))
  return {
    id: VERSION_ID[slot],
    number,
    parentVersionId: slot === 'b1' ? null : VERSION_ID[slot === 'b2' ? 'b1' : 'b2'],
    directionId: DIRECTION,
    entrySha256: await sha(html),
    manifestSha256: await sha(`manifest:${html}`),
    changeSummary: SUMMARY[slot],
    acceptanceCriteria: [],
    mockReplacements: [],
  }
}

const slots = (): Slot[] => (sessionStorage.getItem(B3_KEY) ? ['b1', 'b2', 'b3'] : ['b1', 'b2'])

/** The approval of each version, were it approved: one id per version, so a Build is always one approval's. */
export const APPROVAL_ID: Record<Slot, string> = {
  b1: '00000000-0000-4000-8000-0000000008e1',
  b2: '00000000-0000-4000-8000-0000000008e2',
  b3: '00000000-0000-4000-8000-0000000008e3',
}
/** Where an approval given on this page is kept (fixtures/next-build.ts writes it): the slot and when. */
export const APPROVED_KEY = 'fixture.next.build.approved'

function approvedHere(): { slot: Slot; at: string } | null {
  const [slot, at] = (sessionStorage.getItem(APPROVED_KEY) ?? '').split('|')
  return (slot === 'b1' || slot === 'b2' || slot === 'b3') && at ? { slot, at } : null
}

let reads = 0

async function session(fx: ReadonlySet<string>) {
  const versions = await Promise.all(slots().map((slot) => version(slot, fx)))
  // Approved before this page (`approved-b1`, `approved-b2`), then whatever was approved on it.
  const given: { slot: Slot; at: string }[] = [
    ...(fx.has('approved-b1') ? [{ slot: 'b1' as const, at: '2026-12-17T10:00:00Z' }] : []),
    ...(fx.has('approved-b2') ? [{ slot: 'b2' as const, at: '2026-12-17T11:00:00Z' }] : []),
  ]
  const here = approvedHere()
  if (here) given.push(here)
  const approvals = given.flatMap(({ slot, at }) => {
    const v = versions.find((each) => each.id === VERSION_ID[slot])
    return v
      ? [
          {
            id: APPROVAL_ID[slot],
            versionId: v.id,
            manifestSha256: v.manifestSha256,
            approvedAt: at,
            acceptanceCriteria: [],
          },
        ]
      : []
  })
  return {
    id: SESSION,
    // `revision-moves`: the design's state moves on at every read.
    revision: versions.length + (fx.has('revision-moves') ? (reads += 1) : 0),
    seed: { entryId: '00000000-0000-4000-8000-0000000008f0', revision: 1, text: BRIEF, sha256: await sha(BRIEF) },
    funding: { routeId: 'fixture', label: 'OpenAI API credits' },
    turns: [],
    directions: [],
    selectedDirectionId: null,
    versions,
    approvals,
  }
}

const SLOTS: readonly Slot[] = ['b1', 'b2', 'b3']
const slotOf = (versionId: string): Slot | null => SLOTS.find((slot) => VERSION_ID[slot] === versionId) ?? null

const bodyOf = (init: RequestInit | undefined): object => {
  const parsed: unknown = JSON.parse(typeof init?.body === 'string' ? init.body : '{}')
  return typeof parsed === 'object' && parsed !== null ? parsed : {}
}
const word = (from: unknown, key: string): string => {
  const value: unknown = typeof from === 'object' && from !== null ? Reflect.get(from, key) : ''
  return typeof value === 'string' ? value : ''
}

async function permit(slot: Slot, fx: ReadonlySet<string>): Promise<Response> {
  const v = await version(slot, fx)
  return json({
    url: `${content}/v1/previews/${pageOf(slot, fx)}/index.html`,
    // `pass-short`: the pass runs out a few seconds after it is given.
    expiresAt: new Date(Date.now() + (fx.has('pass-short') ? 8_000 : 10 * 60_000)).toISOString(),
    versionId: v.id,
    manifestSha256: v.manifestSha256,
    entrySha256: v.entrySha256,
    viewId: await sha(`view:${v.entrySha256}`),
  })
}

function saved(projectId: string, slot: Slot, init: RequestInit | undefined, lost: boolean): Response {
  const body = bodyOf(init)
  const from: unknown = Reflect.get(body, 'target')
  const target = {
    scope: 'version',
    viewId: word(from, 'viewId'),
    manifestSha256: word(from, 'manifestSha256'),
    entrySha256: word(from, 'entrySha256'),
  }
  const key = new Headers(init?.headers).get('idempotency-key') ?? ''
  const text = word(body, 'text')
  const versionId = VERSION_ID[slot]
  const first = !log.feedback.some((f) => f.key === key)
  if (first) log.feedback.push({ versionId, ...target, text, key })
  // `feedback-lost`: the first comment is taken and its reply never comes; the same key again is answered.
  if (first && lost && log.feedback.length === 1) throw new TypeError('Failed to fetch')
  const now = new Date().toISOString()
  return json({
    id: crypto.randomUUID(),
    projectId,
    sessionId: SESSION,
    artifactId: SESSION,
    versionId,
    actorId: membership.actorId,
    target,
    operation: 'comment',
    status: 'submitted',
    text,
    servedAt: now,
    createdAt: now,
  })
}

function asked(slot: Slot, init: RequestInit | undefined, fx: ReadonlySet<string>): Response {
  log.asked.push({ versionId: VERSION_ID[slot], comments: Reflect.get(bodyOf(init), 'comments') })
  if (fx.has('regen-off')) return missing()
  sessionStorage.setItem(B3_KEY, '1')
  return json({ versionId: VERSION_ID.b3 })
}

/**
 * The recorded cooperation session: not served with `coop-off`, unreadable with `coop-fail`, never answered with
 * `coop-lost` (the network), a 30 s budget with `coop-short`.
 */
function cooperation(fx: ReadonlySet<string>): Response {
  if (fx.has('coop-lost')) throw new TypeError('Failed to fetch')
  if (fx.has('coop-off')) return missing()
  if (fx.has('coop-fail')) return json({ code: 'dependency_unavailable', message: 'Not now', retry: 'never' }, 503)
  const terms = fx.has('coop-short') ? { ...COOP.terms, budgetMs: 30_000 } : COOP.terms
  return json({ terms, script: COOP.script, replies: COOP.replies })
}

/**
 * The version the recorded session makes, read once the recording has reached it: the recording's B3 is among the
 * design's versions from that read on. A read, never a request under a key: `log.asked` stays as the person left it.
 * Not served with `regen-off`, unreadable with `edit-fail`; with `edit-slow` it is read two seconds after it is asked.
 */
function cooperationEdit(fx: ReadonlySet<string>): Response {
  log.edits += 1
  if (fx.has('regen-off')) return missing()
  if (fx.has('edit-fail')) return json({ code: 'dependency_unavailable', message: 'Not now', retry: 'never' }, 503)
  sessionStorage.setItem(B3_KEY, '1')
  return json({ versionId: VERSION_ID.b3 })
}

const EDIT_SLOW_MS = 2_000
const editRead = (fx: ReadonlySet<string>): Promise<Response> =>
  fx.has('edit-slow')
    ? new Promise((resolve) => setTimeout(() => resolve(cooperationEdit(fx)), EDIT_SLOW_MS))
    : Promise.resolve(cooperationEdit(fx))
const COOPERATION_EDIT = new RegExp(`^/api/v1/projects/[^/]+/explore/sessions/${SESSION}/cooperation/edit$`, 'u')
const COOPERATION = new RegExp(`^/api/v1/projects/[^/]+/explore/sessions/${SESSION}/cooperation$`, 'u')
const ROUTE = new RegExp(`^/api/v1/projects/([^/]+)/explore/sessions/${SESSION}(?:/versions/([^/]+)/(.+))?$`, 'u')

/** What the Studio loop's fixture answers; null for anything else. */
export function serveStudio(
  pathname: string,
  method: string,
  init: RequestInit | undefined,
  fx: ReadonlySet<string>,
): Promise<Response> | null {
  if (COOPERATION_EDIT.test(pathname)) return method === 'GET' ? editRead(fx) : null
  if (COOPERATION.test(pathname)) {
    return method === 'GET' ? new Promise((resolve) => resolve(cooperation(fx))) : null
  }
  const [, projectId, versionId, rest] = ROUTE.exec(pathname) ?? []
  if (projectId === undefined) return null
  if (versionId === undefined) return method === 'GET' ? session(fx).then((s) => json(s)) : null
  const slot = slotOf(decodeURIComponent(versionId))
  if (!slot || !slots().includes(slot)) return Promise.resolve(missing())
  return answer(`${method} ${rest ?? ''}`, { projectId: decodeURIComponent(projectId), slot, init, fx })
}

interface Asking {
  projectId: string
  slot: Slot
  init: RequestInit | undefined
  fx: ReadonlySet<string>
}

async function answer(route: string, { projectId, slot, init, fx }: Asking): Promise<Response> {
  if (route === 'POST feedback/preview-permits') return permit(slot, fx)
  if (route === 'GET elements') {
    if (fx.has('elements-fail'))
      return json({ code: 'dependency_unavailable', message: 'Not now', retry: 'never' }, 503)
    return fx.has('elements-off') ? missing() : json({ elements: elementsOf(pageOf(slot, fx)) })
  }
  if (route === 'POST feedback') {
    return fx.has('feedback-off') ? missing() : saved(projectId, slot, init, fx.has('feedback-lost'))
  }
  return route === 'POST pinned-revisions' ? asked(slot, init, fx) : missing()
}
