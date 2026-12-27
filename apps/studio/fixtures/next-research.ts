// A research task at work on the pilot's fixture page (`fx=sources`, next-app.tsx): what the project's snapshot, the
// task's record, its steps (proposed: BACKEND_REQUESTS.md, request 12) and its report answer, by the clock from the
// moment the page opened. Simulated: an invented question, invented pages on the reserved example domains, a report
// written here. `sources=fail` refuses the steps for the first 12 s; `sources=done` opens with the research ended.
import type { ArtifactVersion, NativeTask, NativeTaskDetail, ReportSource } from '@sophia/contracts'
import type { ResearchStep } from '../src/api/research-steps.ts'
import { PROJECT } from './data.ts'
import { goal } from './work-data.ts'

const id = (tail: string) => `00000000-0000-4000-8000-${tail.padStart(12, '0')}`
export const RESEARCH_TASK = id('f001')
const REPORT = id('f002')
const VERSION = id('f003')
const TEXT = id('f004')
const QUESTION = 'How should the PDF export retry when the renderer times out, without printing a report twice?'
const TITLE = 'Retrying the PDF export'

/** What a step is, and when it runs: seconds from the page's opening. */
export interface Planned {
  kind: ResearchStep['kind']
  from: number
  to: number
  /** What a search asks. */
  query?: string
  results?: number
  url?: string
  title?: string
  coverage?: ReportSource['coverage']
  /** What the site answers: 200, or why it brought nothing. */
  status?: number
  /** The report cites it. */
  cited?: true
  /** One of the project's own records: its text's id, known from the moment she opens it. */
  record?: string
}

const PLAN: readonly Planned[] = [
  { kind: 'search', from: 1.2, to: 3.4, query: 'retry a render job after a timeout without duplicates', results: 5 },
  {
    kind: 'read',
    from: 3.4,
    to: 6.4,
    url: 'https://example.org/idempotent-jobs',
    title: 'Idempotent jobs: one key, one result',
    coverage: 'complete',
    cited: true,
  },
  {
    kind: 'read',
    from: 5.2,
    to: 9,
    url: 'https://example.com/backoff-with-jitter',
    title: 'Backoff with jitter, measured on 4 queues',
    coverage: 'complete',
    cited: true,
  },
  { kind: 'read', from: 9, to: 11, url: 'https://example.net/render-farm-notes', status: 403 },
  { kind: 'search', from: 13, to: 15, query: 'headless browser pdf timeout limits', results: 4 },
  {
    kind: 'read',
    from: 15,
    to: 18.6,
    url: 'https://example.org/headless-pdf-limits',
    title: 'What a headless browser gives up on, and when',
    coverage: 'partial',
    cited: true,
  },
  {
    kind: 'read',
    from: 18.6,
    to: 21,
    url: 'https://example.com/queue-pricing',
    title: 'Choosing a hosted queue',
    coverage: 'complete',
  },
]
/** She works on what she read, then the report is out. */
const ENDS = 27
const FAILS_UNTIL = 12

export const sourceIdOf = (i: number) => id(`f1${String(i).padStart(2, '0')}`)
const citedIds = PLAN.flatMap((p, i) => (p.cited ? [sourceIdOf(i)] : []))

const REPORT_TEXT = `# ${TITLE}

Retry the export up to three times, with one key per report, and wait a little longer each time.

## What the sources agree on

- One key per report means a second try finds the first one's result instead of printing again [${citedIds[0] ?? ''}].
- Waiting longer each time, with some randomness, clears a busy queue sooner than a fixed wait [${citedIds[1] ?? ''}].
- A render that passes 30 seconds rarely finishes, so that is where to stop waiting [${citedIds[2] ?? ''}].

## Conclusion

Three tries, one key, and a stop at 30 seconds.
`
const BYTES = new TextEncoder().encode(REPORT_TEXT)

/** The report's checksum: the viewer shows nothing that does not match it. */
async function textHash(): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', BYTES))
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** The research's clock: how far it is, and when a moment of it was. */
export interface Clock {
  elapsed: () => number
  at: (seconds: number) => string
}

export const clockFrom = (start: number): Clock => ({
  elapsed: () => (Date.now() - start) / 1000,
  at: (seconds) => new Date(start + seconds * 1000).toISOString(),
})

function taskNow({ elapsed, at }: Clock): NativeTask {
  const ended = elapsed() >= ENDS
  return {
    id: RESEARCH_TASK,
    kind: 'research',
    goalId: goal.id,
    attemptId: id('f005'),
    commandId: id('f006'),
    actorId: id('a1'),
    createdAt: at(0),
    contextSourceId: id('f007'),
    inputSourceIds: [],
    reason: null,
    state: ended ? 'succeeded' : 'running',
    phase: ended ? 'result_ready' : 'running',
    resultSourceId: ended ? TEXT : null,
    artifactId: REPORT,
  }
}

/** A step that has begun, as it is now: under way, or over with what it brought or what the site answered. */
export function stepNow(p: Planned, i: number, over: boolean, startedAt: string): ResearchStep {
  const failed = p.status !== undefined
  const open: ResearchStep = {
    id: id(`f2${String(i).padStart(2, '0')}`),
    kind: p.kind,
    state: 'under_way',
    query: p.query ?? null,
    url: p.url ?? null,
    sourceId: p.record ?? null,
    title: p.record ? (p.title ?? null) : null,
    coverage: null,
    results: null,
    originHttpStatus: null,
    startedAt,
  }
  if (!over) return open
  if (failed) return { ...open, state: 'failed', originHttpStatus: p.status ?? null }
  return { ...open, ...broughtBy(p, i), state: 'done' }
}

const broughtBy = (p: Planned, i: number) => ({
  sourceId: p.record ?? sourceIdOf(i),
  title: p.title ?? null,
  coverage: p.coverage ?? null,
  results: p.results ?? null,
})

function stepsNow({ elapsed, at }: Clock) {
  const now = elapsed()
  const begun = PLAN.map((p, i) => ({ p, i })).filter(({ p }) => p.from <= now)
  return {
    steps: begun.map(({ p, i }) => stepNow(p, i, p.to <= now, at(p.from))),
    thinking: now < ENDS && begun.every(({ p }) => p.to <= now),
  }
}

async function detailNow(clock: Clock): Promise<NativeTaskDetail> {
  const now = clock.elapsed()
  const used = (kind: Planned['kind']) => PLAN.filter((p) => p.kind === kind && p.from <= now).length
  const spent = Math.min(0.62, 0.04 + 0.022 * now)
  const file = { sourceId: TEXT, sha256: await textHash() }
  const output = { artifactVersionId: VERSION, format: 'markdown' as const, byteLength: BYTES.byteLength }
  const result: NativeTaskDetail['result'] = {
    ...file,
    markdown: REPORT_TEXT,
    provider: null,
    model: null,
    inputTokens: null,
    outputTokens: null,
    capturedAt: clock.at(ENDS),
    outputs: [{ ...file, ...output, limitations: [] }],
  }
  return {
    task: taskNow(clock),
    instruction: QUESTION,
    result: now < ENDS ? null : result,
    research: {
      question: QUESTION,
      specialist: 'sophia-research-md-v1',
      outputs: ['markdown'],
      rootTaskId: RESEARCH_TASK,
      capUsd: 5,
      committedUsd: spent,
      spentUsd: spent,
      searches: { used: used('search'), max: 5 },
      reads: { used: used('read'), max: 8 },
    },
  }
}

const version = async ({ at }: Clock): Promise<ArtifactVersion> => ({
  id: VERSION,
  artifactId: REPORT,
  projectId: PROJECT,
  parentId: null,
  sourceId: TEXT,
  sourceHash: await textHash(),
  state: 'stable',
  previewId: null,
  format: 'markdown',
  exportEditability: 'source_editable',
  title: TITLE,
  versionNumber: 1,
  createdAt: at(ENDS),
  renditions: [],
  limitations: [],
  trigger: { kind: 'research', taskId: RESEARCH_TASK },
  changeFacts: { cited: citedIds.length, added: [], dropped: [] },
})

const citedSource = (p: Planned, i: number, retrievedAt: string): ReportSource => ({
  sourceId: sourceIdOf(i),
  kind: 'web_read',
  provider: 'jina',
  title: p.title ?? null,
  url: p.url ?? null,
  coverage: p.coverage ?? null,
  originHttpStatus: 200,
  limitations: [],
  mime: 'text/markdown',
  retrievedAt,
})

const reportText = async () => ({
  sourceId: TEXT,
  sha256: await textHash(),
  mime: 'text/markdown',
  byteLength: BYTES.byteLength,
  filename: 'retrying-the-pdf-export-v1.md',
  disposition: 'inline',
  text: REPORT_TEXT,
  downloadUrl: null,
  expiresAt: null,
})

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } })

/** The project as the app's fixture has it, with this task in its work and, once out, its report. */
async function snapshotWith(clock: Clock, passOn: () => Promise<Response>): Promise<Response> {
  const answer = await passOn()
  const body: unknown = answer.ok ? await answer.clone().json() : null
  if (typeof body !== 'object' || body === null) return answer
  const out = clock.elapsed() < ENDS ? {} : { artifacts: [await version(clock)] }
  return json({ ...body, work: [taskNow(clock)], ...out }, answer.status)
}

type Read = (passOn: () => Promise<Response>) => Promise<Response>

/** Every read of the task and of its report, by its address. */
function readsOf(clock: Clock, fails: boolean): Readonly<Record<string, Read>> {
  const base = `/api/v1/projects/${PROJECT}`
  const report = `/api/v1/artifacts/${REPORT}/versions`
  const refused = () => json({ code: 'dependency_unavailable', message: 'Not now', retry: 'safe_read' }, 503)
  const steps = () => (fails && clock.elapsed() < FAILS_UNTIL ? refused() : json(stepsNow(clock)))
  const sources = () => PLAN.flatMap((p, i) => (p.cited ? [citedSource(p, i, clock.at(p.to))] : []))
  return {
    [`${base}/snapshot`]: (passOn) => snapshotWith(clock, passOn),
    [`${base}/native-tasks/${RESEARCH_TASK}`]: async () => json(await detailNow(clock)),
    [`${base}/native-tasks/${RESEARCH_TASK}/steps`]: () => Promise.resolve(steps()),
    [report]: async () => json([await version(clock)]),
    [`${report}/${VERSION}/sources`]: () => Promise.resolve(json({ sources: sources() })),
    [`/api/v1/sources/${TEXT}/content`]: async () => json(await reportText()),
  }
}

type Serve = (pathname: string, method: string, passOn: () => Promise<Response>) => Promise<Response> | null

/** Starts the research's clock when the page asks for it (`fx=sources…`), and answers its reads; else answers none. */
export function startResearch(fx: ReadonlySet<string>): Serve {
  const done = fx.has('sources=done')
  const fails = fx.has('sources=fail')
  if (!done && !fails && !fx.has('sources')) return () => null
  const reads = readsOf(clockFrom(Date.now() - (done ? 3 * 60_000 : 0)), fails)
  // The page reads the snapshot again when its stream says the project moved, as with the API.
  if (!done) setTimeout(() => window.dispatchEvent(new Event('fixture.publish')), ENDS * 1000 + 50)
  return (pathname, method, passOn) => (method === 'GET' ? (reads[pathname]?.(passOn) ?? null) : null)
}
