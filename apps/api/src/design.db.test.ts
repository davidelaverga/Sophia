// SDD-01 through real HTTP (level: sql-run): HTML asked for at start_research, the design admitted with the report's
// publication, the designer's and reviewer's runtime operations (A12), the capture job through the renderer's routes,
// the hard gate, the review loop and publication. The capture receipt and its PNGs here are synthetic, so the service
// side is exercised exactly; the real confined capture kernel against this API is tests/integration's crossing.
import { createHash, randomUUID } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm, symlink } from 'node:fs/promises'
import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve as absolutePath } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { SignJWT } from 'jose'
import type { AddressInfo } from 'node:net'
import type { FastifyInstance } from 'fastify'
import pg from 'pg'
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import type {
  MissionReceipt,
  MissionWithdrawalPreview,
  NativeStaticDesignFeedbackAddress,
  RuntimeCommand,
} from '@sophia/contracts'
import {
  parseArtifactVersionList,
  parseMissionContext,
  parseNativeStaticDesignPreflight,
  parseNativeStaticDesignReceipt,
  parseNativeStaticDesignFeedback,
  parseNativeStaticDesignFeedbackList,
  parseNativeStaticDesignRevisionPreflight,
  parseNativeStaticDesignRevisionReceipt,
  parseReportList,
  parseReportSummary,
  parseSnapshot,
  parseSourceReviewAvailability,
} from '@sophia/contracts/validate'
import { plainPage } from '@sophia/design/testing'
import type { ContentPackage } from '@sophia/design'
import {
  claimRuntimeOutbox,
  createPool,
  dispatchRuntimeOutbox,
  readNativeTask,
  readSnapshot,
  retryFailedDesign,
  runtimeTokenHash,
  startExchange,
  withActor,
} from '@sophia/persistence'
import { createTestDatabase, registerRuntime, seedProject, type TestDatabase } from '@sophia/test-support'
import { dispatchOnce } from '@sophia/worker'
import { buildApp } from './app.ts'
import { probeUploadDeadline } from './renderer-deadline.testing.ts'
import { createActorVerifier } from './auth.ts'
import { ByteStoreError, memoryByteStore, withByteBackup, type ByteStore } from './byte-store.ts'
import { diskByteBackup, type ByteBackup } from './byte-backup.ts'

const SECRET = 'synthetic-test-secret-at-least-32-bytes-long!!'
const ISSUER = 'https://synthetic.supabase.test/auth/v1'
const MEDIA_TOKEN = 'media-bridge-capability-for-design-tests-0001'
const RUNNER = `capture-runner-capability-${randomUUID()}`
const A = randomUUID()
const E = randomUUID()
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==',
  'base64',
)
const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex')
const token = (sub: string) =>
  new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuer(ISSUER)
    .setAudience('authenticated')
    .setIssuedAt()
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(SECRET))

const MD_ROLE = { id: 'sophia-research-md-v1', route: 'research-sol-medium-v1', presetDigest: 'sha256:md' }
const DESIGNER = { id: 'sophia-html-designer-v1', route: 'research-sol-medium-v1', presetDigest: 'sha256:designer' }
const REVIEWER = { id: 'sophia-visual-review-v1', route: 'research-sol-medium-v1', presetDigest: 'sha256:reviewer' }

let db: TestDatabase
let pool: pg.Pool
let worker: pg.Pool
let bytes: ReturnType<typeof memoryByteStore>
let app: FastifyInstance
let base: string
const chargedJob = new Map<string, string | undefined>()
let captureBackup: ByteBackup | undefined
let captureBackupCalls = 0
let uncertainCapturePut = false
let store: ByteStore
let reviewUpgrade: Awaited<ReturnType<typeof exerciseStaticReviewUpgrade>>
const reviewRepair = '0153_native_static_review_launch_denial.sql'

// oxlint-disable-next-line typescript/no-explicit-any -- test helper over heterogeneous response bodies
type Body = any

interface CallInit {
  bearer?: string
  body?: unknown
  headers?: Record<string, string>
  method?: string
  raw?: Buffer
  type?: string
}

const headersOf = (init: CallInit): Record<string, string> => ({
  ...(init.bearer ? { authorization: `Bearer ${init.bearer}` } : {}),
  ...(init.body === undefined ? {} : { 'content-type': 'application/json' }),
  ...(init.raw === undefined ? {} : { 'content-type': init.type ?? 'application/octet-stream' }),
  ...init.headers,
})

async function call(path: string, init: CallInit = {}) {
  const res = await fetch(`${base}${path}`, {
    method: init.method ?? (init.body === undefined && init.raw === undefined ? 'GET' : 'POST'),
    headers: headersOf(init),
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    ...(init.raw === undefined ? {} : { body: Uint8Array.from(init.raw) }),
  })
  const text = await res.text()
  const contentType = res.headers.get('content-type') ?? ''
  const json: Body = text && contentType.includes('json') ? JSON.parse(text) : text
  return { status: res.status, json, text }
}

async function databaseBeforeReviewRepair() {
  const migrations = absolutePath('db/migrations')
  const files = (await readdir(migrations)).filter((file) => file.endsWith('.sql')).toSorted()
  const snapshot = await mkdtemp(join(tmpdir(), 'sophia-before-review-repair-'))
  try {
    await Promise.all(
      files.filter((file) => file < reviewRepair).map((file) => symlink(join(migrations, file), join(snapshot, file))),
    )
    const database = await createTestDatabase(snapshot)
    return { database, migrations, later: files.filter((file) => file > reviewRepair) }
  } finally {
    await rm(snapshot, { recursive: true, force: true })
  }
}

before(async () => {
  const upgrade = await databaseBeforeReviewRepair()
  db = upgrade.database
  pool = createPool(db.apiUrl, { max: 6 })
  worker = createPool(db.workerUrl, { max: 2 })
  const verifyActor = createActorVerifier({ issuer: ISSUER, audience: 'authenticated', secret: SECRET })
  const mediaBridgeTokenSha256 = createHash('sha256').update(MEDIA_TOKEN, 'utf8').digest()
  bytes = memoryByteStore()
  const countedStore = {
    ...bytes,
    put: async (path: string, data: Uint8Array, mime: string, context?: { rendererJobId: string }) => {
      chargedJob.set(path.split('/')[1] ?? '', context?.rendererJobId)
      await bytes.put(path, data, mime)
      if (uncertainCapturePut) throw new ByteStoreError(503, 'synthetic accepted PUT with uncertain answer')
    },
  }
  store = withByteBackup(countedStore, async (key, data, context) => {
    if (captureBackup) {
      captureBackupCalls += 1
      await captureBackup(key, data, context)
    }
  })
  app = buildApp({ pool, verifyActor, mediaBridgeTokenSha256, byteStore: store, nativeStaticDesign: true })
  await app.listen({ port: 0, host: '127.0.0.1' })
  base = `http://127.0.0.1:${String((app.server.address() as AddressInfo).port)}`
  const admin = new pg.Client({ connectionString: db.ownerUrl })
  await admin.connect()
  await admin.query(`SELECT sophia.register_render_runner('design-test-runner', $1)`, [runtimeTokenHash(RUNNER)])
  await admin.end()
  reviewUpgrade = await exerciseStaticReviewUpgrade(join(upgrade.migrations, reviewRepair))
  await owner(async (c) => {
    for (const file of upgrade.later) await c.query(await readFile(join(upgrade.migrations, file), 'utf8'))
  })
})
after(async () => {
  await app.close()
  await pool.end()
  await worker.end()
  await db.drop()
})

const dispatchDue = () => dispatchOnce(worker, { workerId: 'test-worker', batchSize: 50 })
const runner = (path: string, init: CallInit = {}) => call(path, { bearer: RUNNER, ...init })
/** The capture runner asks for work, naming png: HTML design can be offered from now. */
async function captureRunnerSeen() {
  const res = await runner('/v1/renderer/claim', { body: { formats: ['pdf', 'png'] } })
  assert.equal(res.status, 200, JSON.stringify(res.json))
  return res
}

async function world(roles = [MD_ROLE, DESIGNER, REVIEWER], nativeStatic = false) {
  const { projectId } = await seedProject(db.ownerUrl, { admin: A, editors: [E], viewers: [] })
  const admin = new pg.Client({ connectionString: db.ownerUrl })
  await admin.connect()
  await admin.query(`SELECT sophia.set_research_grant($1, 'enabled', 5, 40, 'web-pilot-v1', 'approval:test')`, [
    projectId,
  ])
  await admin.end()
  const rt = await registerRuntime(db.ownerUrl, { projectId, admin: A })
  const headers = {
    'x-sophia-runtime-unit': rt.runtimeUnitId,
    'x-sophia-bridge-instance': randomUUID(),
    'x-sophia-bridge-protocol': '1',
  }
  const runtime = (path: string, body?: unknown) => call(path, { bearer: rt.token, headers, body })
  const hello = await runtime('/v1/runtime/hello', {
    bundle: nativeStatic ? '@sophia/dsh-bundle@0.1.0' : 'test',
    protocolVersion: 1,
    dshVersion: nativeStatic ? '0.2.0-rc.2' : 'x',
    roles,
  })
  assert.equal(hello.status, 200, JSON.stringify(hello.json))
  assert.equal((await runtime('/v1/runtime/ready', { state: 'ready', reason: null, unrecovered: [] })).status, 204)
  const snap = await withActor(pool, E, 'read', (c) => readSnapshot(c, projectId))
  assert.ok(snap)
  const exchange = await withActor(pool, E, 'write', (c) =>
    startExchange(c, snap.room.id, randomUUID(), { expectedRoomRevision: snap.room.revision, allowVision: false }),
  )
  return { projectId, runtime, runtimeId: rt.runtimeId, exchangeId: exchange.exchangeId }
}
type World = Awaited<ReturnType<typeof world>>

let n = 0
async function startResearch(w: World, args: object) {
  n += 1
  const res = await call('/v1/media/tool-calls', {
    bearer: MEDIA_TOKEN,
    body: {
      exchangeId: w.exchangeId,
      connectionGeneration: 1,
      callId: `d-${String(n)}`,
      name: 'start_research',
      args,
      inputEpoch: 1,
      actorId: E,
      guide: 'v1.2',
    },
  })
  assert.equal(res.status, 200, JSON.stringify(res.json))
  return res.json as { status: string; output: Body }
}

/** The create (or input) command the dispatcher sent a session, and the operation context of that session. */
async function sent(w: World, kind: 'create' | 'input', role?: string) {
  await dispatchDue()
  const batch = await w.runtime('/v1/runtime/commands?after=0&waitMs=0')
  const command = (batch.json.commands as Array<{ command: RuntimeCommand }>)
    .map((q) => q.command)
    .filter((cmd) => cmd.kind === kind && (role === undefined || cmd.payload.role === role))
    .at(-1)
  assert.ok(command, `a ${kind}${role ? ` for ${role}` : ''} was sent`)
  return {
    command,
    at: { attemptId: command.binding.attemptId, nativeSessionId: `sophia-${command.binding.attemptId}` },
  }
}

/** Research the Markdown report and publish it; HTML was asked for, so its design is admitted with it. */
async function published(w: World): Promise<Body> {
  const { at } = await sent(w, 'create', MD_ROLE.id)
  const reserve = await w.runtime('/v1/runtime/research/reserve', {
    ...at,
    callId: 'q1',
    kind: 'search',
    provider: 'tavily',
    amountUsd: 0.01,
    query: 'sandboxes',
  })
  const capture = await w.runtime('/v1/runtime/research/capture', {
    ...at,
    reservationId: reserve.json.reservationId,
    kind: 'search_results',
    provider: 'tavily',
    providerHttpStatus: 200,
    coverage: 'complete',
    limitations: [],
    results: [{ url: 'https://hosts.example.org/a', title: 'Hosts' }],
  })
  const src = String(capture.json.sourceId)
  const text = `# Sandboxed rendering\n\n## Summary\n\nHosts confine the browser [${src}].\n\n- Namespaces isolate it [${src}].\n- A seccomp filter narrows it.\n\n## Conclusion\n\nConfinement is the norm.\n`
  const draft = await w.runtime('/v1/runtime/research/draft', { ...at, callId: 'r1', expectedSha256: null, text })
  const done = await w.runtime('/v1/runtime/research/submit', {
    ...at,
    callId: 's1',
    result: {
      draftSha256: draft.json.sha256,
      title: 'Sandboxed rendering',
      summary: 'How hosts confine a browser.',
      resultSummary: 'Hosts confine it.',
      limitations: ['Only one host was read.'],
      citations: [src],
    },
  })
  assert.equal(done.status, 200, JSON.stringify(done.json))
  return { ...done.json, citedSourceId: src }
}

const check = (name: string, target: string | null, outcome = 'passed') => ({ name, target, outcome, detail: null })

interface CaptureOptions {
  /** Issues the kernel reports per block. */
  readonly issues?: Record<string, string[]>
  /** The page source, to place each block in its section (all in the first one otherwise). */
  readonly html?: string
  /** Every section after the first moves down this far, its blocks with it: reflow. */
  readonly shift?: number
  /** Blocks that render this much taller than the others. */
  readonly grow?: Record<string, number>
  /** Overview tiles per target (a page taller than one tile). */
  readonly overviewTiles?: number
  /** Tiles per section and target (a section taller than one tile). */
  readonly sectionTiles?: number
  /** Margins outside the sections per target (a header, a footer), one tile each. */
  readonly margins?: number
}

/** Each block's section in a page source: the data-section it sits in. */
function blockSections(html: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const part of html.split('<section ').slice(1)) {
    const id = /data-section="([^"]+)"/.exec(part)?.[1]
    if (id) for (const m of part.matchAll(/data-block="([^"]+)"/g)) out.set(m[1] ?? '', id)
  }
  return out
}

/** The capture runner claims the queued capture. */
async function claimCapture(): Promise<Body> {
  const claimed = await captureRunnerSeen()
  const job = claimed.json.job
  assert.equal(job?.format, 'png', JSON.stringify(claimed.json))
  return job
}

/** The capture runner claims the queued capture, uploads one PNG per name and settles with a receipt. */
async function captured(pkg: ContentPackage, sections: string[], opts: CaptureOptions = {}) {
  return settleCapture(await claimCapture(), pkg, sections, opts)
}

/** The block measures of a page: each block in its section, one under another, the section's own place applied. */
function blockMeasures(pkg: ContentPackage, sections: string[], opts: CaptureOptions) {
  const placed = opts.html ? blockSections(opts.html) : new Map<string, string>()
  const top = (id: string) => sections.indexOf(id) * 500 + (sections.indexOf(id) > 0 ? (opts.shift ?? 0) : 0)
  const seen = new Map<string, number>()
  return pkg.blocks.map((b) => {
    const section = placed.get(b.id) ?? sections[0] ?? 's1'
    const k = seen.get(section) ?? 0
    seen.set(section, k + 1)
    return {
      id: b.id,
      section,
      box: { x: 0, y: top(section) + 30 * k, width: 300, height: 20 + (opts.grow?.[b.id] ?? 0) },
      fontPx: 18,
      issues: opts.issues?.[b.id] ?? [],
      contrast: { ratio: 12, floor: 4.5, large: false, detail: null },
    }
  })
}

/** Upload one PNG per name for a claimed capture and settle it with a receipt; the settle's answer comes back too. */
async function settleCapture(job: Body, pkg: ContentPackage, sections: string[], opts: CaptureOptions = {}) {
  const issues = opts.issues ?? {}
  const lease = { 'x-sophia-render-lease': job.leaseToken }
  const entry = await runner(`/v1/renderer/jobs/${String(job.jobId)}/file?path=index.html`, { headers: lease })
  assert.equal(entry.status, 200)
  const targets = job.targets as string[]
  const tiles = opts.overviewTiles ?? 1
  const overview = (t: string) => Array.from({ length: tiles }, (_, i) => `${t}.overview.${String(i + 1)}.png`)
  const sectionTiles = opts.sectionTiles ?? 1
  const section = (t: string, s: string) =>
    Array.from({ length: sectionTiles }, (_, i) => `${t}.section.${s}.${String(i + 1)}.png`)
  const margin = (t: string) =>
    Array.from({ length: opts.margins ?? 0 }, (_, i) => `${t}.margin.m${String(i + 1)}.1.png`)
  const names = targets.flatMap((t) => [...overview(t), ...sections.flatMap((s) => section(t, s)), ...margin(t)])
  for (const name of names) {
    const put = await runner(`/v1/renderer/jobs/${String(job.jobId)}/captures/${name}`, {
      method: 'PUT',
      raw: PNG,
      type: 'image/png',
      headers: lease,
    })
    assert.equal(put.status, 200, JSON.stringify(put.json))
    assert.equal(
      chargedJob.get(String(put.json.sourceId)),
      job.jobId,
      'every fresh PNG key charges the validated lease job',
    )
  }
  const receipt = {
    schema: 'sophia.html-capture-receipt.v1',
    jobId: job.jobId,
    status: 'succeeded',
    error: null,
    renderer: {
      kernel: 'renderers/web/pdf/capture-html.mjs',
      rendererSha256: sha('kernel'),
      playwrightCore: '1.56.1',
      browser: '141.0',
    },
    source: { manifestSha256: job.sourceManifestHash, entry: { path: 'index.html', sha256: job.files[0].sha256 } },
    language: 'en',
    sandbox: { active: true },
    fonts: ['Liberation Serif'],
    targets: targets.map((id) => ({
      id,
      width: id === 'w390-light' ? 390 : 1280,
      height: 844,
      scheme: 'light',
      page: {
        width: 390,
        height: 2000,
        viewportWidth: 390,
        viewportHeight: 844,
        overflowPx: 0,
        overflowing: [],
        sections: sections.map((s, i) => ({
          id: s,
          x: 0,
          y: i * 500 + (i > 0 ? (opts.shift ?? 0) : 0),
          width: 390,
          height: 500,
        })),
        blocks: blockMeasures(pkg, sections, opts),
      },
      coverage: {
        requested: null,
        captured: sections,
        missing: [],
        margins: opts.margins ?? 0,
        marginsCaptured: opts.margins ?? 0,
        truncated: false,
      },
    })),
    captures: names.map((name) => {
      const [target = '', kind = '', part, sectionTile] = name.split('.')
      return {
        name,
        target,
        kind,
        section: kind === 'overview' ? null : part,
        tile: Number(kind === 'overview' ? part : sectionTile),
        tiles: kind === 'overview' ? tiles : sectionTiles,
        clip: { x: 0, y: 0, width: 390, height: 500 },
        scale: 1,
        width: 2,
        height: 2,
        sha256: sha(PNG),
        bytes: PNG.byteLength,
      }
    }),
    blockedRequests: [],
    checks: [
      check('source_verified', null),
      check('sandbox_active', null),
      check('requests_contained', null),
      check('source_unchanged', null),
      check('widths_visible', null),
      ...targets.flatMap((t) => [
        check('layout_overflow', t),
        check('blocks_visible', t, Object.keys(issues).length > 0 ? 'failed' : 'passed'),
        check('contrast', t),
        check('captures_complete', t),
      ]),
    ],
    warnings: [],
    elapsedMs: 10,
  }
  const settled = await runner(`/v1/renderer/jobs/${String(job.jobId)}/settle`, {
    body: { leaseToken: job.leaseToken, receipt },
  })
  assert.equal(settled.status, 200, JSON.stringify(settled.json))
  const reply: Body = settled.json
  return { jobId: String(job.jobId), names, settled: reply }
}

const PAGE_TITLE = 'Sandboxed rendering'

async function owner<T>(fn: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: db.ownerUrl })
  await c.connect()
  try {
    return await fn(c)
  } finally {
    await c.end()
  }
}

/** Until the backend `pid` waits for a lock another holds: a barrier on observed state, never a timed wait. */
async function untilBlocked(pid: number) {
  for (let looked = 0; ; looked += 1) {
    const blocked = await owner((c) => c.query(`SELECT cardinality(pg_blocking_pids($1))::int AS n`, [pid]))
    if (Number(blocked.rows[0].n) > 0) return
    assert.ok(looked < 500, `backend ${String(pid)} waiting on a lock`)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

describe('HTML at admission (SDD-01, 0040)', () => {
  it('is refused, and nothing admitted, without a designer or a capture renderer; recorded on the task with both', async () => {
    const without = await world([MD_ROLE])
    const noDesigner = await startResearch(without, {
      question: 'How do hosts confine a browser?',
      outputs: ['markdown', 'html'],
    })
    assert.deepEqual([noDesigner.status, noDesigner.output.code], ['refused', 'not_started:html_unavailable'])
    assert.match(noDesigner.output.reason, /A Markdown report can be asked for instead/)
    const w = await world()
    await owner((c) => c.query(`UPDATE sophia.render_runners SET seen_at=NULL`))
    const noRenderer = await startResearch(w, {
      question: 'How do hosts confine a browser?',
      outputs: ['markdown', 'html'],
    })
    assert.deepEqual([noRenderer.status, noRenderer.output.code], ['refused', 'not_started:html_unavailable'])
    const tasks = await owner((c) =>
      c.query(`SELECT count(*)::int AS n FROM sophia.research_tasks WHERE project_id=$1`, [w.projectId]),
    )
    assert.equal(tasks.rows[0].n, 0, 'nothing was admitted')
    await captureRunnerSeen()
    const ok = await startResearch(w, { question: 'How do hosts confine a browser?', outputs: ['markdown', 'html'] })
    assert.equal(ok.status, 'admitted', JSON.stringify(ok))
    assert.match(ok.output.note, /HTML page is designed after the report is published/)
    const req = await owner((c) =>
      c.query(`SELECT design_request FROM sophia.research_tasks WHERE job_id=$1`, [ok.output.taskId]),
    )
    assert.deepEqual(req.rows[0].design_request.designer, { role: DESIGNER.id, route: DESIGNER.route })
    assert.deepEqual(req.rows[0].design_request.reviewer, { role: REVIEWER.id, route: REVIEWER.route })
  })
})

describe('the design, its review and its publication (SDD-01, 0038–0040)', () => {
  it('designs, gates, reviews, repairs once and publishes the reviewed page as the next version', async () => {
    const w = await world()
    await captureRunnerSeen()
    assert.equal(
      (await startResearch(w, { question: 'How do hosts confine a browser?', outputs: ['markdown', 'html'] })).status,
      'admitted',
    )
    const submission = await published(w)
    assert.equal(submission.html?.state, 'designing', JSON.stringify(submission))
    const designTask = String(submission.html.taskId)

    // The design is dispatched to the designer with its statement; its package is frozen.
    const { command, at } = await sent(w, 'create', DESIGNER.id)
    assert.match(String(command.payload.text), /^HTML design task\./)
    const ctx = await w.runtime('/v1/runtime/design/context', at)
    assert.equal(ctx.status, 200, JSON.stringify(ctx.json))
    const pkg = ctx.json.package.content as ContentPackage
    assert.ok(pkg.blocks.length >= 4, 'paragraphs, items and the limitation are blocks')
    assert.equal(ctx.json.request.title, PAGE_TITLE)

    // Unsafe source is refused and nothing is stored; a plain complete page is stored.
    const unsafe = await w.runtime('/v1/runtime/design/source', {
      ...at,
      callId: 'w0',
      expectedSha256: null,
      files: [{ path: 'index.html', text: '<!doctype html><html><body><script>alert(1)</script></body></html>' }],
    })
    assert.equal(unsafe.json.outcome, 'refused', JSON.stringify(unsafe.json))
    const files = plainPage(pkg, { title: PAGE_TITLE })
    const write = await w.runtime('/v1/runtime/design/source', { ...at, callId: 'w1', expectedSha256: null, files })
    assert.equal(write.status, 200, JSON.stringify(write.json))
    assert.deepEqual([write.json.outcome, write.json.complete, write.json.seq], ['stored', true, 1])

    // A render: compiled by the API and captured; a gate failure refuses the candidate and records nothing.
    const render1 = await w.runtime('/v1/runtime/design/render', {
      ...at,
      callId: 'r1',
      revisionId: write.json.revisionId,
    })
    assert.equal(render1.json.state, 'queued', JSON.stringify(render1.json))
    const sections = (write.json.sections as Array<{ id: string }>).map((s) => s.id)
    const firstBlock = pkg.blocks[0]?.id ?? 'b1'
    await captured(pkg, sections, { issues: { [firstBlock]: ['clipped'] } })
    const refused = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'c0',
      candidate: { revisionId: write.json.revisionId, renderJobId: render1.json.renderJobId },
    })
    assert.equal(refused.json.outcome, 'refused', JSON.stringify(refused.json))
    assert.ok((refused.json.failures as string[]).some((f) => f.includes('blocks_visible')))

    // A clean render passes; the candidate goes to an independent reviewer.
    const render2 = await w.runtime('/v1/runtime/design/render', {
      ...at,
      callId: 'r2',
      revisionId: write.json.revisionId,
    })
    const shots = await captured(pkg, sections)
    const result = await w.runtime('/v1/runtime/design/render-result', { ...at, renderJobId: render2.json.renderJobId })
    assert.equal(result.json.gate?.passed, true, JSON.stringify(result.json))
    const peek = await w.runtime('/v1/runtime/design/capture', {
      ...at,
      renderJobId: render2.json.renderJobId,
      names: [shots.names[0]],
    })
    assert.equal(peek.status, 200, JSON.stringify(peek.json))
    assert.equal(
      Buffer.from(String(peek.json.captures[0].data), 'base64').equals(PNG),
      true,
      'the actual bytes, checked',
    )
    // SDD-01-CX-0019 F3: the designer has not yet seen every overview tile and section of this render.
    const unseen = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'c0b',
      candidate: { revisionId: write.json.revisionId, renderJobId: render2.json.renderJobId },
    })
    assert.equal(unseen.json.outcome, 'refused', JSON.stringify(unseen.json))
    assert.ok((unseen.json.failures as string[]).some((f) => f.startsWith('you have not looked at')))
    await look(w, at, 'design', shots.names, String(render2.json.renderJobId))
    const candidate1 = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'c1',
      candidate: {
        revisionId: write.json.revisionId,
        renderJobId: render2.json.renderJobId,
        summary: 'Mine is great.',
        seen: seenBy(at, 'design'),
      },
    })
    assert.equal(candidate1.json.outcome, 'reviewing', JSON.stringify(candidate1.json))

    // The reviewer sees the candidate, never the author's summary; a pass needs real inspection.
    const review = await sent(w, 'create', REVIEWER.id)
    const rctx = await w.runtime('/v1/runtime/review/context', review.at)
    assert.equal(rctx.status, 200, JSON.stringify(rctx.json))
    assert.equal(
      JSON.stringify(rctx.json).includes('Mine is great.'),
      false,
      'the author’s summary stays with the author',
    )
    const early = await w.runtime('/v1/runtime/review/submit', {
      ...review.at,
      callId: 'v0',
      result: { verdict: 'pass', findings: [] },
    })
    assert.equal(early.json.outcome, 'coverage_incomplete', JSON.stringify(early.json))
    // SDD-01-CX-0019 F1: handed over is not seen; only acknowledged deliveries count.
    for (let i = 0; i < shots.names.length; i += 4) {
      const seen = await w.runtime('/v1/runtime/review/capture', { ...review.at, names: shots.names.slice(i, i + 4) })
      assert.equal(seen.status, 200, JSON.stringify(seen.json))
    }
    const handedOver = await w.runtime('/v1/runtime/review/submit', {
      ...review.at,
      callId: 'v0b',
      result: { verdict: 'pass', findings: [] },
    })
    assert.equal(handedOver.json.outcome, 'coverage_incomplete', JSON.stringify(handedOver.json))
    await inspectAll(w, review.at, shots.names)
    const sectionCapture = shots.names.find((shot) => shot.includes('.section.')) ?? ''
    const revise = await w.runtime('/v1/runtime/review/submit', {
      ...review.at,
      callId: 'v1',
      result: {
        verdict: 'needs_revision',
        // #117: a finding about a section cites a capture of that section, at the target it names.
        findings: [
          {
            severity: 'major',
            issue: 'The summary is buried.',
            fix: 'Lead with it.',
            capture: sectionCapture,
            target: sectionCapture.split('.')[0],
            section: sectionCapture.split('.section.')[1]?.split('.')[0],
          },
        ],
        seen: seenBy(review.at, 'review'),
      },
    })
    assert.equal(revise.json.decision?.outcome, 'revision_requested', JSON.stringify(revise.json))

    // The designer gets the findings as an input, patches inside its scope, renders and submits again.
    const repair = await sent(w, 'input')
    assert.match(String(repair.command.payload.text), /The summary is buried\./)
    const html = files.find((f) => f.path === 'index.html')?.text ?? ''
    const patch = await w.runtime('/v1/runtime/design/patch', {
      ...at,
      callId: 'p1',
      expectedSha256: write.json.sha256,
      edits: [{ path: 'styles.css', find: 'max-width: 42rem;', replace: 'max-width: 40rem;' }],
    })
    assert.deepEqual([patch.json.outcome, patch.json.seq], ['stored', 2], JSON.stringify(patch.json))
    assert.match(String(patch.json.diff), /-body \{ font: 18px\/1\.6 Georgia, serif; margin: 0 auto; max-width: 42rem;/)
    assert.ok(html.length > 0)
    const render3 = await w.runtime('/v1/runtime/design/render', {
      ...at,
      callId: 'r3',
      revisionId: patch.json.revisionId,
    })
    const shots3 = await captured(pkg, sections)
    await look(w, at, 'design', shots3.names, String(render3.json.renderJobId))
    const candidate2 = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'c2',
      candidate: {
        revisionId: patch.json.revisionId,
        renderJobId: render3.json.renderJobId,
        seen: seenBy(at, 'design'),
      },
    })
    assert.deepEqual(
      [candidate2.json.outcome, candidate2.json.round],
      ['reviewing', 2],
      JSON.stringify(candidate2.json),
    )

    const review2 = await sent(w, 'create', REVIEWER.id)
    await inspectAll(w, review2.at, shots3.names)
    const pass = await w.runtime('/v1/runtime/review/submit', {
      ...review2.at,
      callId: 'v2',
      result: { verdict: 'pass', findings: [], seen: seenBy(review2.at, 'review') },
    })
    assert.equal(pass.json.decision?.outcome, 'published', JSON.stringify(pass.json))

    // The reviewed page is v2's HTML rendition; v1's Markdown is unchanged; the design and the goal are done.
    const rows = await owner((c) =>
      c.query(
        `SELECT v.version_number, v.source_hash, r.format, r.review_state, j.state AS job, g.status AS goal
           FROM sophia.design_tasks t JOIN sophia.artifact_versions v ON v.id=t.published_version_id
           JOIN sophia.artifact_renditions r ON r.artifact_version_id=v.id AND r.format='html'
           JOIN sophia.jobs j ON j.id=t.job_id JOIN sophia.work_attempts a ON a.id=j.attempt_id JOIN sophia.goals g ON g.id=a.goal_id
          WHERE t.job_id=$1`,
        [designTask],
      ),
    )
    assert.deepEqual(rows.rows[0], {
      version_number: 2,
      source_hash: submission.sha256,
      format: 'html',
      review_state: 'reviewed',
      job: 'succeeded',
      goal: 'completed',
    })
  })

  it('publishes as self_review_only, labelled, when no reviewer is advertised', async () => {
    const w = await world([MD_ROLE, DESIGNER])
    await captureRunnerSeen()
    assert.equal(
      (await startResearch(w, { question: 'Which hosts confine a browser?', outputs: ['markdown', 'html'] })).status,
      'admitted',
    )
    const submission = await published(w)
    const { at } = await sent(w, 'create', DESIGNER.id)
    const pkg = (await w.runtime('/v1/runtime/design/context', at)).json.package.content as ContentPackage
    const write = await w.runtime('/v1/runtime/design/source', {
      ...at,
      callId: 'w1',
      expectedSha256: null,
      files: plainPage(pkg),
    })
    const render = await w.runtime('/v1/runtime/design/render', {
      ...at,
      callId: 'r1',
      revisionId: write.json.revisionId,
    })
    const shots = await captured(
      pkg,
      (write.json.sections as Array<{ id: string }>).map((s) => s.id),
    )
    const candidate = { revisionId: write.json.revisionId, renderJobId: render.json.renderJobId }
    // SDD-01-CX-0019 F3: with no reviewer, measurements alone publish nothing: the designer must have seen the render.
    const unseen = await w.runtime('/v1/runtime/design/submit', { ...at, callId: 'c0', candidate })
    assert.equal(unseen.json.outcome, 'refused', JSON.stringify(unseen.json))
    assert.equal(
      (
        await owner((c) =>
          c.query(`SELECT count(*)::int AS n FROM sophia.design_candidates WHERE design_job_id=$1`, [
            submission.html.taskId,
          ]),
        )
      ).rows[0].n,
      0,
      'nothing recorded, nothing published',
    )
    await look(w, at, 'design', shots.names, String(render.json.renderJobId))
    const done = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'c1',
      candidate: { ...candidate, seen: seenBy(at, 'design') },
    })
    assert.deepEqual(
      [done.json.outcome, done.json.reviewState, done.json.versionNumber],
      ['published', 'self_review_only', 2],
      JSON.stringify(done.json),
    )
    const r = await owner((c) =>
      c.query(
        `SELECT r.limitations FROM sophia.artifact_renditions r JOIN sophia.artifact_versions v ON v.id=r.artifact_version_id
                WHERE v.id=$1 AND r.format='html'`,
        [done.json.versionId],
      ),
    )
    assert.match(String(r.rows[0].limitations[0]), /not by a separate visual reviewer/)
    assert.ok(submission.versionNumber === 1)
  })
})

// --- the lifecycle after admission (0041) ------------------------------------------------------------------------------

let callN = 0
/** A guide call for the editor E, as the voice guide makes it. */
async function guideCall(w: World, name: string, args: object, guide = 'v1.2') {
  callN += 1
  const res = await call('/v1/media/tool-calls', {
    bearer: MEDIA_TOKEN,
    body: {
      exchangeId: w.exchangeId,
      connectionGeneration: 1,
      callId: `g-${String(callN)}`,
      name,
      args,
      inputEpoch: 1,
      actorId: E,
      guide,
    },
  })
  assert.equal(res.status, 200, JSON.stringify(res.json))
  return res.json as { status: string; output: Body }
}
const control = (w: World, taskId: string, action: string, brief?: string) =>
  guideCall(w, 'control_work', { taskId, action, ...(brief ? { brief } : {}) })

const answered = new Set<string>()
let nativeSeq = 0
/**
 * Dispatch what is due, then answer at `stage` every runtime command of `kind` not answered yet (for one attempt when
 * named), as the runtime does: a create delivered, a Hold's (kind hold) or a Stop's or revocation's (kind stop) native
 * stop checked. Returns the commands.
 */
async function answer(w: World, kind: string, stage: 'delivered' | 'checked', attemptId?: string) {
  await dispatchDue()
  const batch = await w.runtime('/v1/runtime/commands?after=0&waitMs=0')
  const commands = (batch.json.commands as Array<{ command: RuntimeCommand }>)
    .map((q) => q.command)
    .filter((c) => c.kind === kind && !answered.has(c.commandId))
    .filter((c) => attemptId === undefined || c.binding.attemptId === attemptId)
  for (const c of commands) {
    nativeSeq += 1
    const res = await w.runtime('/v1/runtime/receipts', {
      receipts: [
        {
          commandId: c.commandId,
          attemptId: c.binding.attemptId,
          stage,
          nativeSessionId: `sophia-${c.binding.attemptId}`,
          nativeSequence: nativeSeq,
          evidenceRefs: [],
          observedAt: new Date().toISOString(),
          reason: null,
        },
      ],
    })
    assert.equal(res.status, 204, JSON.stringify(res.json))
    answered.add(c.commandId)
  }
  return commands
}

const erase = (projectId: string, sourceId: string) =>
  owner((c) => c.query(`SELECT sophia.mission_erase_source($1, $2)`, [projectId, sourceId]))

/** As the owner: a design task, its job, attempt and goal, and its research task's HTML state. */
async function designRow(taskId: string): Promise<Body> {
  const { rows } = await owner((c) =>
    c.query(
      `SELECT t.state, t.reason, j.state AS job, a.state AS attempt, g.status AS goal, rt.design_state, rt.design_reason,
              (SELECT array_agg(c.state ORDER BY c.round) FROM sophia.design_candidates c WHERE c.design_job_id=t.job_id) AS candidates,
              (SELECT count(*)::int FROM sophia.artifact_versions v WHERE v.artifact_id=t.artifact_id) AS versions
         FROM sophia.design_tasks t JOIN sophia.jobs j ON j.id=t.job_id JOIN sophia.work_attempts a ON a.id=j.attempt_id
         JOIN sophia.goals g ON g.id=a.goal_id JOIN sophia.research_tasks rt ON rt.job_id=t.research_job_id WHERE t.job_id=$1`,
      [taskId],
    ),
  )
  return rows[0]
}

/** As the owner: a review's job and attempt. */
async function reviewRow(attemptId: string): Promise<Body> {
  const { rows } = await owner((c) =>
    c.query(
      `SELECT j.state AS job, a.state AS attempt FROM sophia.jobs j JOIN sophia.work_attempts a ON a.id=j.attempt_id
        WHERE j.attempt_id=$1 AND j.kind='design_review'`,
      [attemptId],
    ),
  )
  return rows[0]
}

/** HTML research admitted and published, with its Design create still queued. */
async function queuedDesign(roles?: (typeof MD_ROLE)[]) {
  const w = await world(roles)
  await captureRunnerSeen()
  const admitted = await startResearch(w, {
    question: 'How do hosts confine a browser?',
    outputs: ['markdown', 'html'],
  })
  assert.equal(admitted.status, 'admitted', JSON.stringify(admitted))
  const submission = await published(w)
  return { w, submission, taskId: String(submission.html.taskId) }
}

/** Dispatch the queued HTML design (delivered unless told otherwise). */
async function designing(roles?: (typeof MD_ROLE)[], opts: { deliver?: boolean } = {}) {
  const { w, submission, taskId } = await queuedDesign(roles)
  const { at } = await sent(w, 'create', DESIGNER.id)
  if (opts.deliver !== false) await answer(w, 'create', 'delivered', at.attemptId)
  return { w, submission, taskId, at }
}

/** The designer writes a plain page and renders it; the runner captures it unless told not to. */
async function drafted(w: World, at: Body, opts: { perSection?: number; capture?: boolean; callId?: string } = {}) {
  const ctx = await w.runtime('/v1/runtime/design/context', at)
  assert.equal(ctx.status, 200, JSON.stringify(ctx.json))
  const pkg = ctx.json.package.content as ContentPackage
  const files = plainPage(pkg, { title: PAGE_TITLE, ...(opts.perSection ? { perSection: opts.perSection } : {}) })
  const write = await w.runtime('/v1/runtime/design/source', {
    ...at,
    callId: opts.callId ?? 'w1',
    expectedSha256: null,
    files,
  })
  assert.equal(write.json.outcome, 'stored', JSON.stringify(write.json))
  const sections = (write.json.sections as Array<{ id: string }>).map((x) => x.id)
  const render = await w.runtime('/v1/runtime/design/render', {
    ...at,
    callId: 'r1',
    revisionId: write.json.revisionId,
  })
  assert.equal(render.status, 200, JSON.stringify(render.json))
  const html = files.find((f) => f.path === 'index.html')?.text ?? ''
  const shots = opts.capture === false ? null : await captured(pkg, sections, { html })
  const stored: Body = write.json
  const queued: Body = render.json
  return { pkg, files, html, write: stored, render: queued, sections, shots }
}

/** An acknowledgement of a delivery: each capture's attachment, its own bytes' hash unless told otherwise. */
const delivery = (at: Body, seen: Body, attachmentId?: (c: Body) => string): Body => ({
  ...at,
  deliveryId: String(seen.deliveryId),
  attachments: (seen.captures as Body[]).map((c) => ({
    name: String(c.name),
    attachmentId: attachmentId?.(c) ?? `sha256:${String(c.sha256)}`,
  })),
})

/** The deliveries each role's model acknowledged, by attempt: what its submissions name (`seen`, #117). */
const acknowledged = new Map<string, string[]>()
const seenBy = (at: Body, role: 'design' | 'review'): string[] => [
  ...(acknowledged.get(`${role} ${String(at.attemptId)}`) ?? []),
]

/** A role's model looks at captures (SDD-01-CX-0019): handed over four at a time, each delivery acknowledged. */
async function look(w: World, at: Body, role: 'design' | 'review', names: string[], renderJobId?: string) {
  for (let i = 0; i < names.length; i += 4) {
    const body = { ...at, ...(renderJobId ? { renderJobId } : {}), names: names.slice(i, i + 4) }
    const seen = await w.runtime(`/v1/runtime/${role}/capture`, body)
    assert.equal(seen.status, 200, JSON.stringify(seen.json))
    const acked = await w.runtime(`/v1/runtime/${role}/delivered`, delivery(at, seen.json))
    assert.equal(acked.status, 200, JSON.stringify(acked.json))
    const key = `${role} ${String(at.attemptId)}`
    acknowledged.set(key, [...(acknowledged.get(key) ?? []), String(seen.json.deliveryId)])
  }
}

/** Submit the drafted page as a candidate, the designer having looked at its render (or at `names` of it). */
async function submitCandidate(w: World, at: Body, d: Body, callId = 'c1', names: string[] = d.shots?.names ?? []) {
  await look(w, at, 'design', names, String(d.render.renderJobId))
  return w.runtime('/v1/runtime/design/submit', {
    ...at,
    callId,
    candidate: { revisionId: d.write.revisionId, renderJobId: d.render.renderJobId, seen: seenBy(at, 'design') },
  })
}

/** The reviewer looks at every capture it must. */
const inspectAll = (w: World, at: Body, names: string[]) => look(w, at, 'review', names)

/** A retry's outcome as its caller sees it: admitted, or the classified error's code and message. */
async function retryOutcome(p: Promise<unknown>) {
  try {
    await p
    return 'admitted'
  } catch (err: unknown) {
    const e = err as { code?: string; message?: string }
    return `${String(e.code)} ${String(e.message)}`
  }
}

/** The designer of `at` gives up on the page: its design ends failed, its content package frozen. */
async function blockedDesign(w: World, at: Body) {
  await drafted(w, at)
  const blocked = await w.runtime('/v1/runtime/design/submit', {
    ...at,
    callId: 'b1',
    blocker: { reason: 'the renderer’s width sweep timed out' },
  })
  assert.equal(blocked.json.outcome, 'blocked', JSON.stringify(blocked.json))
}

/** What each count rose by, from `from` to `to`. */
const added = (from: Body, to: Body) =>
  Object.fromEntries(Object.keys(to).map((k) => [k, Number(to[k]) - Number(from[k])]))

/**
 * Two reports of one project, each on its own artifact, current, and each with a failed create design that predates a
 * fresh owner approval (`approval:shared`): both retries are eligible, under the same approval (the SEC finding).
 */
async function twoFailedReports() {
  const { w, taskId: taskA, at } = await designing()
  await blockedDesign(w, at)
  const admitted = await startResearch(w, {
    question: 'How do hosts confine a renderer?',
    outputs: ['markdown', 'html'],
  })
  assert.equal(admitted.status, 'admitted', JSON.stringify(admitted))
  const taskB = String((await published(w)).html.taskId)
  const { at: atB } = await sent(w, 'create', DESIGNER.id)
  await answer(w, 'create', 'delivered', atB.attemptId)
  await blockedDesign(w, atB)
  const designs = (
    await owner((c) =>
      c.query(`SELECT job_id, artifact_id, base_version_id, state FROM sophia.design_tasks WHERE job_id = ANY($1)`, [
        [taskA, taskB],
      ]),
    )
  ).rows as Array<{ job_id: string; artifact_id: string; base_version_id: string; state: string }>
  const of = (job: string) => designs.find((d) => d.job_id === job) ?? assert.fail(`no design ${job}`)
  assert.deepEqual([of(taskA).state, of(taskB).state], ['failed', 'failed'])
  assert.notEqual(of(taskA).artifact_id, of(taskB).artifact_id, 'two reports, two artifacts')
  const approve = async (ref: string) =>
    (
      (await owner((c) =>
        c.query(
          `SELECT revision::int AS revision FROM sophia.set_research_grant($1, 'enabled', 5, 40, 'web-pilot-v1', $2)`,
          [w.projectId, ref],
        ),
      )) as { rows: Array<{ revision: number }> }
    ).rows[0]?.revision ?? assert.fail('no grant')
  const shared = await approve('approval:shared')
  const counts = async (): Promise<Body> =>
    (
      await owner((c) =>
        c.query(
          `SELECT (SELECT count(*)::int FROM sophia.design_tasks WHERE project_id=$1) AS tasks,
                  (SELECT count(*)::int FROM sophia.jobs WHERE project_id=$1) AS jobs,
                  (SELECT count(*)::int FROM sophia.research_allowances WHERE project_id=$1) AS allowances,
                  (SELECT count(*)::int FROM sophia.goals WHERE project_id=$1) AS goals,
                  (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1) AS outbox`,
          [w.projectId],
        ),
      )
    ).rows[0]
  const retry = (job: string, key: string, grantRevision: number, approvalRef: string) =>
    withActor(pool, E, 'write', (c) =>
      retryFailedDesign(c, w.projectId, job, key, { versionId: of(job).base_version_id, grantRevision, approvalRef }),
    )
  const offered = async (job: string): Promise<Body> =>
    (await withActor(pool, E, 'read', (c) => readNativeTask(c, w.projectId, job))).design?.retry
  return { w, taskA, taskB, shared, approve, counts, retry, offered }
}

describe('a failed design tried again from its frozen package (0081, FND-B-HTML-RETAINED-RECOVERY-01)', () => {
  it('needs a fresh, current, enabled owner approval; admits one attempt on the same package with its own allowance; the failed design stays as it ended', async () => {
    const { w, taskId, at } = await designing()
    const d = await drafted(w, at)
    const blocked = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'b1',
      blocker: { reason: 'the renderer’s width sweep timed out' },
    })
    assert.equal(blocked.json.outcome, 'blocked', JSON.stringify(blocked.json))
    const failedNow = async (): Promise<Body> =>
      (
        await owner((c) =>
          c.query(
            `SELECT t.state, t.reason, t.package_source_id, t.package_sha256, t.allowance_id, t.base_version_id, t.request_key,
                    j.state AS job, j.reason AS job_reason, wa.state AS attempt, g.id AS goal_id, g.status AS goal, g.revision AS goal_revision,
                    al.cap_usd::text AS cap, al.reserved_usd::text AS reserved, al.spent_usd::text AS spent, al.uncertain_usd::text AS uncertain,
                    (SELECT array_agg(c.state ORDER BY c.round) FROM sophia.design_candidates c WHERE c.design_job_id=t.job_id) AS candidates,
                    (SELECT jsonb_agg(s.files ORDER BY s.seq) FROM sophia.design_sources s WHERE s.design_job_id=t.job_id) AS revisions
               FROM sophia.design_tasks t JOIN sophia.jobs j ON j.id=t.job_id JOIN sophia.work_attempts wa ON wa.id=j.attempt_id
               JOIN sophia.goals g ON g.id=wa.goal_id JOIN sophia.research_allowances al ON al.id=t.allowance_id WHERE t.job_id=$1`,
            [taskId],
          ),
        )
      ).rows[0]
    const ended = await failedNow()
    assert.equal(ended.state, 'failed')
    assert.match(String(ended.reason), /^blocked: /)
    assert.ok(ended.package_source_id, 'its content package was frozen')
    const grant = async (): Promise<{ revision: number; approval_ref: string }> => {
      const { rows } = (await owner((c) =>
        c.query(`SELECT revision::int AS revision, approval_ref FROM sophia.research_grants WHERE project_id=$1`, [
          w.projectId,
        ]),
      )) as { rows: Array<{ revision: number; approval_ref: string }> }
      return rows[0] as { revision: number; approval_ref: string }
    }
    const setGrant = (state: string, ref: string) =>
      owner((c) =>
        c.query(`SELECT sophia.set_research_grant($1, $2, 5, 40, 'web-pilot-v1', $3)`, [w.projectId, state, ref]),
      )
    const counts = async (): Promise<Body> =>
      (
        await owner((c) =>
          c.query(
            `SELECT (SELECT count(*)::int FROM sophia.design_tasks WHERE project_id=$1) AS tasks,
                    (SELECT count(*)::int FROM sophia.jobs WHERE project_id=$1 AND kind='design') AS jobs,
                    (SELECT count(*)::int FROM sophia.research_allowances WHERE project_id=$1) AS allowances,
                    (SELECT count(*)::int FROM sophia.goals WHERE project_id=$1) AS goals`,
            [w.projectId],
          ),
        )
      ).rows[0]
    const retry = (
      actor: string,
      key: string,
      body: { versionId: string; grantRevision: number; approvalRef: string },
      job = taskId,
    ) => withActor(pool, actor, 'write', (c) => retryFailedDesign(c, w.projectId, job, key, body))
    const versionId = String(ended.base_version_id)
    const start = await counts()
    // What the editor reads of it (A42): whether it can be tried again, and under which approval.
    const offered = async (job = taskId): Promise<Body> =>
      (await withActor(pool, E, 'read', (c) => readNativeTask(c, w.projectId, job))).design?.retry
    // The approval the project had predates this design: not fresh. A closed gate. Another approval than the current one.
    let g = await grant()
    const named = () => ({ versionId, grantRevision: g.revision, approvalRef: g.approval_ref })
    assert.match(
      await retryOutcome(retry(E, 'k1', named())),
      /^stale_revision Stale spend approval: it predates the last design/,
    )
    assert.deepEqual(await offered(), { approval: 'stale', grantRevision: g.revision, approvalRef: g.approval_ref })
    await setGrant('disabled', 'approval:closed')
    g = await grant()
    assert.match(await retryOutcome(retry(E, 'k1', named())), /^research_gate_closed Research gate closed/)
    assert.deepEqual(await offered(), { approval: 'closed' })
    await setGrant('enabled', 'approval:retry-1')
    g = await grant()
    assert.deepEqual(await offered(), { approval: 'fresh', grantRevision: g.revision, approvalRef: 'approval:retry-1' })
    assert.match(
      await retryOutcome(retry(E, 'k1', { ...named(), grantRevision: g.revision - 1 })),
      /^stale_revision Stale spend approval: the grant named/,
    )
    assert.match(
      await retryOutcome(retry(E, 'k1', { ...named(), approvalRef: 'approval:other' })),
      /^stale_revision Stale spend approval: the grant named/,
    )
    assert.match(await retryOutcome(retry(randomUUID(), 'k1', named())), /^forbidden Not permitted/)
    assert.match(
      await retryOutcome(retry(E, 'k1', { ...named(), versionId: randomUUID() })),
      /^stale_revision Stale report version/,
    )
    assert.deepEqual(await counts(), start, 'a refusal admits nothing')
    // Two retries race under different keys: exactly one new attempt, one refused.
    const raced = await Promise.allSettled([retry(E, 'k-a', named()), retry(E, 'k-b', named())])
    const won = raced.flatMap((r, i) =>
      r.status === 'fulfilled' ? [{ key: i === 0 ? 'k-a' : 'k-b', receipt: r.value }] : [],
    )
    const lost = raced.flatMap((r) => (r.status === 'rejected' ? [(r.reason as Error).message] : []))
    assert.equal(won.length, 1, JSON.stringify(raced))
    assert.equal(lost.length, 1, JSON.stringify(raced))
    assert.match(lost[0] ?? '', /already under way/)
    const { key: wonKey, receipt } = won[0] as { key: string; receipt: Body }
    const one = {
      tasks: start.tasks + 1,
      jobs: start.jobs + 1,
      allowances: start.allowances + 1,
      goals: start.goals + 1,
    }
    assert.deepEqual(await counts(), one)
    assert.equal(await offered(), undefined, 'a later design exists: nothing more to offer on the failed one')
    // The same key: the same retry, nothing more; under another version it conflicts.
    assert.deepEqual(await retry(E, wonKey, named()), receipt)
    assert.match(
      await retryOutcome(retry(E, wonKey, { ...named(), versionId: randomUUID() })),
      /^idempotency_conflict Idempotency key reused/,
    )
    assert.deepEqual(await counts(), one)
    // The new task: the same frozen package, version and Markdown, its own allowance (nothing spent), a new goal, and the
    // failed design's last revision as its first.
    const fresh = (
      await owner((c) =>
        c.query(
          `SELECT t.mode, t.state, t.package_source_id, t.package_sha256, t.base_version_id, t.markdown_sha256, t.allowance_id,
                  al.cap_usd::text AS cap, al.reserved_usd::text AS reserved, al.spent_usd::text AS spent, g.id AS goal_id, g.status AS goal,
                  (SELECT jsonb_agg(s.files ORDER BY s.seq) FROM sophia.design_sources s WHERE s.design_job_id=t.job_id) AS revisions
             FROM sophia.design_tasks t JOIN sophia.jobs j ON j.id=t.job_id JOIN sophia.work_attempts wa ON wa.id=j.attempt_id
             JOIN sophia.goals g ON g.id=wa.goal_id JOIN sophia.research_allowances al ON al.id=t.allowance_id WHERE t.job_id=$1`,
          [receipt.taskId],
        ),
      )
    ).rows[0]
    assert.deepEqual(
      [fresh.mode, fresh.state, fresh.package_source_id, fresh.package_sha256, fresh.base_version_id],
      ['create', 'designing', ended.package_source_id, ended.package_sha256, ended.base_version_id],
    )
    assert.equal(receipt.packageSha256, ended.package_sha256)
    assert.notEqual(fresh.allowance_id, ended.allowance_id, 'a new allowance, never the consumed one')
    assert.deepEqual([fresh.cap, fresh.reserved, fresh.spent], ['5.000000', '0.000000', '0.000000'])
    assert.notEqual(fresh.goal_id, ended.goal_id, 'a new goal: the failed design’s goal is not reopened')
    assert.deepEqual(
      fresh.revisions,
      [(ended.revisions as Body[]).at(-1)],
      'the failed design’s last revision, as the first',
    )
    // The failed design, its goal, attempt, candidates, reason and allowance stay exactly as they ended.
    assert.deepEqual(await failedNow(), ended)
    // The designer is sent the new attempt; its context is the frozen package; its model calls reserve against the new
    // allowance, and a closed gate refuses ended any call.
    const { at: next } = await sent(w, 'create', DESIGNER.id)
    assert.notEqual(next.attemptId, at.attemptId)
    await answer(w, 'create', 'delivered', next.attemptId)
    const ctx = await w.runtime('/v1/runtime/design/context', next)
    assert.equal(ctx.status, 200, JSON.stringify(ctx.json))
    assert.deepEqual(ctx.json.package.content, d.pkg, 'the same frozen content package')
    const model = { ...next, kind: 'model', provider: 'openai', amountUsd: 0.01 }
    const reserved = await w.runtime('/v1/runtime/design/reserve', { ...model, callId: 'm1' })
    assert.equal(reserved.json.state, 'reserved', JSON.stringify(reserved.json))
    const charged = (
      await owner((c) =>
        c.query(`SELECT allowance_id FROM sophia.research_reservations WHERE id=$1`, [
          String(reserved.json.reservationId),
        ]),
      )
    ).rows[0]
    assert.equal(charged.allowance_id, fresh.allowance_id)
    await setGrant('disabled', 'approval:closed-2')
    const refused = await w.runtime('/v1/runtime/design/reserve', { ...model, callId: 'm2' })
    assert.notEqual(refused.status, 200)
    assert.match(JSON.stringify(refused.json), /gate closed|unavailable/i)
    // The retry under way blocks another; the running retry has not failed, so it cannot be tried again.
    await setGrant('enabled', 'approval:retry-2')
    g = await grant()
    assert.match(
      await retryOutcome(retry(E, 'k-c', named())),
      /^invalid_state A design of this page is already under way/,
    )
    assert.match(
      await retryOutcome(retry(E, 'k-d', named(), String(receipt.taskId))),
      /^invalid_state This design has not failed/,
    )
    assert.deepEqual(await failedNow(), ended)
  })
  it('refuses a retry whose editor is demoted or removed while it waits for the project: nothing admitted (R2 exchange 1)', async () => {
    const { w, taskId, at } = await designing()
    await drafted(w, at)
    const blocked = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'b1',
      blocker: { reason: 'the renderer’s width sweep timed out' },
    })
    assert.equal(blocked.json.outcome, 'blocked', JSON.stringify(blocked.json))
    await owner((c) =>
      c.query(`SELECT sophia.set_research_grant($1, 'enabled', 5, 40, 'web-pilot-v1', 'approval:race')`, [w.projectId]),
    )
    const { rows } = (await owner((c) =>
      c.query(
        `SELECT g.revision::int AS revision, g.approval_ref, t.base_version_id FROM sophia.research_grants g, sophia.design_tasks t
          WHERE g.project_id=$1 AND t.job_id=$2`,
        [w.projectId, taskId],
      ),
    )) as { rows: Array<{ revision: number; approval_ref: string; base_version_id: string }> }
    const named = rows[0] as { revision: number; approval_ref: string; base_version_id: string }
    const body = { versionId: named.base_version_id, grantRevision: named.revision, approvalRef: named.approval_ref }
    const counts = async (): Promise<Body> =>
      (
        await owner((c) =>
          c.query(
            `SELECT (SELECT count(*)::int FROM sophia.design_tasks WHERE project_id=$1) AS tasks,
                    (SELECT count(*)::int FROM sophia.jobs WHERE project_id=$1) AS jobs,
                    (SELECT count(*)::int FROM sophia.research_allowances WHERE project_id=$1) AS allowances,
                    (SELECT count(*)::int FROM sophia.goals WHERE project_id=$1) AS goals,
                    (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1) AS outbox`,
            [w.projectId],
          ),
        )
      ).rows[0]
    const start = await counts()
    // The admin's change, in a transaction held open: it takes the project's row first (0056, 0058).
    const asAdmin = async (sql: string, params: unknown[]) => {
      const c = await pool.connect()
      await c.query('BEGIN')
      await c.query(`SELECT set_config('sophia.actor_id', $1, true)`, [A])
      await c.query(sql, params)
      return c
    }
    const waiting = async () =>
      Number(
        (
          await owner((c) =>
            c.query(
              `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%retry_failed_design%'`,
            ),
          )
        ).rows[0].n,
      )
    const changes: Array<[string, string, unknown[], string | null]> = [
      [
        'demoted to viewer',
        `SELECT sophia.change_member_role($1, $2, 'viewer')`,
        [w.projectId, E],
        `SELECT sophia.change_member_role($1, $2, 'editor')`,
      ],
      ['removed', `SELECT sophia.remove_member($1, $2, $3)`, [w.projectId, E, randomUUID()], null],
    ]
    for (const [label, sql, params, restore] of changes) {
      const held = await asAdmin(sql, params)
      const pending = retryOutcome(
        withActor(pool, E, 'write', (c) => retryFailedDesign(c, w.projectId, taskId, `race-${label}`, body)),
      )
      for (let i = 0; i < 200 && (await waiting()) === 0; i += 1)
        await new Promise((resolve) => setTimeout(resolve, 25))
      assert.equal(await waiting(), 1, `${label}: the retry waits for the project`)
      await held.query('COMMIT')
      held.release()
      assert.match(await pending, /^forbidden Not permitted/, label)
      assert.deepEqual(await counts(), start, `${label}: no goal, job, allowance or outbox row`)
      if (restore) {
        const back = await asAdmin(restore, [w.projectId, E])
        await back.query('COMMIT')
        back.release()
      }
    }
    // The route (A42): unauthenticated, then a stale approval, then the admin's retry and its replay, as the API answers.
    const path = `/api/v1/projects/${w.projectId}/native-tasks/${taskId}/html-retry`
    const http = async (key: string, payload: object) =>
      call(path, { bearer: await token(A), headers: { 'idempotency-key': key }, body: payload })
    assert.equal((await call(path, { headers: { 'idempotency-key': 'h0' }, body })).status, 401)
    const stale = await http('h1', { ...body, grantRevision: body.grantRevision + 1 })
    assert.deepEqual([stale.status, stale.json.code], [409, 'stale_revision'], JSON.stringify(stale.json))
    assert.deepEqual(await counts(), start, 'refusals over HTTP admit nothing')
    const admitted = await http('h2', body)
    assert.equal(admitted.status, 202, JSON.stringify(admitted.json))
    assert.equal(admitted.json.state, 'designing')
    assert.equal((await http('h2', body)).json.taskId, admitted.json.taskId, 'the same key, the same retry')
  })
  it('an approval is consumed by the retry it admitted, even one whose transaction began before the owner approved (R2 exchange 2)', async () => {
    const { w, taskId, at } = await designing()
    await drafted(w, at)
    const blocked = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'b1',
      blocker: { reason: 'the renderer’s width sweep timed out' },
    })
    assert.equal(blocked.json.outcome, 'blocked', JSON.stringify(blocked.json))
    const versionId = String(
      (await owner((c) => c.query(`SELECT base_version_id FROM sophia.design_tasks WHERE job_id=$1`, [taskId]))).rows[0]
        .base_version_id,
    )
    const counts = async (): Promise<Body> =>
      (
        await owner((c) =>
          c.query(
            `SELECT (SELECT count(*)::int FROM sophia.design_tasks WHERE project_id=$1) AS tasks,
                    (SELECT count(*)::int FROM sophia.jobs WHERE project_id=$1) AS jobs,
                    (SELECT count(*)::int FROM sophia.research_allowances WHERE project_id=$1) AS allowances,
                    (SELECT count(*)::int FROM sophia.goals WHERE project_id=$1) AS goals,
                    (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1) AS outbox`,
            [w.projectId],
          ),
        )
      ).rows[0]
    const request = (key: string, grantRevision: number, approvalRef: string) => ({
      versionId,
      grantRevision,
      approvalRef,
      key,
    })
    const asEditor = (job: string, r: ReturnType<typeof request>) =>
      withActor(pool, E, 'write', (c) =>
        retryFailedDesign(c, w.projectId, job, r.key, {
          versionId,
          grantRevision: r.grantRevision,
          approvalRef: r.approvalRef,
        }),
      )
    // 1. The retry's transaction begins first.
    const retrying = await pool.connect()
    await retrying.query('BEGIN')
    await retrying.query(`SELECT set_config('sophia.actor_id', $1, true)`, [E])
    // 2. The owner approves afterwards, holding the grant's row until it commits.
    const approving = new pg.Client({ connectionString: db.ownerUrl })
    await approving.connect()
    await approving.query('BEGIN')
    const approved = (
      (await approving.query(
        `SELECT revision::int AS revision FROM sophia.set_research_grant($1, 'enabled', 5, 40, 'web-pilot-v1', 'approval:delayed')`,
        [w.projectId],
      )) as { rows: Array<{ revision: number }> }
    ).rows[0] as { revision: number }
    // 3. The retry names that approval, waits for it, and is admitted once it commits.
    const d1 = request('d1', approved.revision, 'approval:delayed')
    const first = retrying.query(`SELECT sophia.retry_failed_design($1, $2, $3) AS receipt`, [
      w.projectId,
      taskId,
      JSON.stringify({ requestKey: d1.key, versionId, grantRevision: d1.grantRevision, approvalRef: d1.approvalRef }),
    ])
    const waiting = async () =>
      Number(
        (
          await owner((c) =>
            c.query(
              `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%retry_failed_design%'`,
            ),
          )
        ).rows[0].n,
      )
    for (let i = 0; i < 200 && (await waiting()) === 0; i += 1) await new Promise((resolve) => setTimeout(resolve, 25))
    assert.equal(await waiting(), 1, 'the retry waits for the owner’s approval')
    await approving.query('COMMIT')
    await approving.end()
    const admitted: Body = ((await first) as { rows: Array<{ receipt: Body }> }).rows[0]?.receipt
    await retrying.query('COMMIT')
    retrying.release()
    assert.equal(admitted.state, 'designing', JSON.stringify(admitted))
    // 4. That retry ends failed through its designer's own blocker.
    const { at: next } = await sent(w, 'create', DESIGNER.id)
    await answer(w, 'create', 'delivered', next.attemptId)
    const again = await w.runtime('/v1/runtime/design/submit', {
      ...next,
      callId: 'b2',
      blocker: { reason: 'blocked again' },
    })
    assert.equal(again.json.outcome, 'blocked', JSON.stringify(again.json))
    const settled = await counts()
    // 5. Another key, the latest failed design, the SAME approval: refused, and nothing admitted.
    assert.match(
      await retryOutcome(asEditor(String(admitted.taskId), request('d2', approved.revision, 'approval:delayed'))),
      /^stale_revision Stale spend approval: it predates the last design/,
    )
    assert.deepEqual(await counts(), settled, 'no goal, job, allowance or outbox row')
    // 6. The same key is the same retry.
    assert.equal((await asEditor(taskId, d1)).taskId, admitted.taskId)
    assert.deepEqual(await counts(), settled)
    // 7. A fresh approval admits the next retry, from a new allowance.
    const fresh = (
      (await owner((c) =>
        c.query(
          `SELECT revision::int AS revision FROM sophia.set_research_grant($1, 'enabled', 5, 40, 'web-pilot-v1', 'approval:next')`,
          [w.projectId],
        ),
      )) as { rows: Array<{ revision: number }> }
    ).rows[0] as { revision: number }
    const next2 = await asEditor(String(admitted.taskId), request('d3', fresh.revision, 'approval:next'))
    assert.equal(next2.state, 'designing')
    assert.notEqual(next2.allowanceId, admitted.allowanceId)
  })

  it('one owner approval admits one retry in the whole project, not one per report: the other report needs a new one (PR480 SEC)', async () => {
    const { taskA, taskB, shared, approve, counts, retry, offered } = await twoFailedReports()
    assert.deepEqual(await offered(taskB), { approval: 'fresh', grantRevision: shared, approvalRef: 'approval:shared' })
    const start = await counts()
    const first = await retry(taskA, 'a1', shared, 'approval:shared')
    assert.equal(first.state, 'designing')
    const once = await counts()
    assert.deepEqual(
      [once.tasks, once.allowances, once.goals],
      [Number(start.tasks) + 1, Number(start.allowances) + 1, Number(start.goals) + 1],
    )
    // The other report, another key, the SAME approval: refused, and nothing admitted.
    assert.match(
      await retryOutcome(retry(taskB, 'b1', shared, 'approval:shared')),
      /^stale_revision Stale spend approval: a retry has used it/,
    )
    assert.deepEqual(await counts(), once, 'no goal, job, allowance or outbox row')
    assert.deepEqual(await offered(taskB), { approval: 'stale', grantRevision: shared, approvalRef: 'approval:shared' })
    // The winner's key is the same retry, and admits nothing more.
    assert.equal((await retry(taskA, 'a1', shared, 'approval:shared')).taskId, first.taskId)
    assert.deepEqual(await counts(), once)
    // A new owner approval admits the other report's retry, from its own new allowance.
    const second = await approve('approval:second')
    assert.deepEqual(await offered(taskB), { approval: 'fresh', grantRevision: second, approvalRef: 'approval:second' })
    const other = await retry(taskB, 'b2', second, 'approval:second')
    assert.equal(other.state, 'designing')
    assert.notEqual(other.allowanceId, first.allowanceId)
  })

  it('two retries of two reports racing under one approval: one is admitted, the other refused with nothing admitted (PR480 SEC)', async () => {
    const { w, taskA, taskB, shared, approve, counts, retry } = await twoFailedReports()
    const start = await counts()
    // Both arrive while the project's row is held, so both wait for the same lock and decide one after the other.
    const holder = new pg.Client({ connectionString: db.ownerUrl })
    await holder.connect()
    await holder.query('BEGIN')
    await holder.query('SELECT 1 FROM sophia.projects WHERE id=$1 FOR UPDATE', [w.projectId])
    const racing = [
      retryOutcome(retry(taskA, 'ra', shared, 'approval:shared')),
      retryOutcome(retry(taskB, 'rb', shared, 'approval:shared')),
    ]
    const waiting = async () =>
      Number(
        (
          await owner((c) =>
            c.query(
              `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE '%retry_failed_design%'`,
            ),
          )
        ).rows[0].n,
      )
    for (let i = 0; i < 200 && (await waiting()) < 2; i += 1) await new Promise((resolve) => setTimeout(resolve, 25))
    assert.equal(await waiting(), 2, 'both retries wait for the project')
    await holder.query('COMMIT')
    await holder.end()
    const outcomes = await Promise.all(racing)
    assert.equal(outcomes.filter((o) => o === 'admitted').length, 1, JSON.stringify(outcomes))
    assert.match(
      outcomes.find((o) => o !== 'admitted') ?? '',
      /^stale_revision Stale spend approval: a retry has used it/,
    )
    const raced = await counts()
    const [winner, loser] = outcomes[0] === 'admitted' ? [taskA, taskB] : [taskB, taskA]
    const replayed = await retry(winner, winner === taskA ? 'ra' : 'rb', shared, 'approval:shared')
    assert.equal(replayed.state, 'designing')
    assert.deepEqual(await counts(), raced, 'the winner replayed admits nothing more')
    // The race added exactly one admission's rows: what the loser's own retry adds once the owner approves again.
    const second = await approve('approval:after-race')
    const mid = await counts()
    assert.equal((await retry(loser, 'rl', second, 'approval:after-race')).state, 'designing')
    const end = await counts()
    assert.deepEqual(
      added(start, raced),
      added(mid, end),
      'one admission: its design, job, allowance, goal and outbox rows',
    )
    assert.deepEqual([added(start, raced).tasks, added(start, raced).allowances, added(start, raced).goals], [1, 1, 1])
  })

  it('offers no retry where 0081 refuses one: a newer version, a designed page, a package not intact, a design under way, sixteen designs (P3s on #480)', async () => {
    const { w, taskB, shared, counts, retry, offered } = await twoFailedReports()
    const fresh = { approval: 'fresh', grantRevision: shared, approvalRef: 'approval:shared' }
    assert.deepEqual(await offered(taskB), fresh, 'the ordinary case: offered')
    const b = (
      await owner((c) =>
        c.query(
          `SELECT t.artifact_id, t.base_version_id, t.package_source_id, v.source_id
             FROM sophia.design_tasks t JOIN sophia.artifact_versions v ON v.project_id=t.project_id AND v.id=t.base_version_id
            WHERE t.job_id=$1`,
          [taskB],
        ),
      )
    ).rows[0]
    // Where the service can't bring the records to a state here, it is written as they would hold it, its foreign keys
    // aside (replica mode skips their triggers, never the table's checks); each state is then undone. On each, the read
    // offers nothing and 0081 refuses with its own reason, admitting nothing.
    const fabricate = (sql: string, params: unknown[]) =>
      owner(async (c) => {
        await c.query('BEGIN')
        await c.query('SET LOCAL session_replication_role = replica')
        await c.query(sql, params)
        await c.query('COMMIT')
      })
    const refused = async (key: string, reason: RegExp) => {
      assert.equal(await offered(taskB), undefined, `no retry offered: ${String(reason)}`)
      const was = await counts()
      assert.match(await retryOutcome(retry(taskB, key, shared, 'approval:shared')), reason)
      assert.deepEqual(await counts(), was, `${String(reason)}: nothing admitted`)
    }
    // Copies of the failed design, older than it (so none is a later design), in the state given.
    const designs = (state: string, copies: number) =>
      fabricate(
        `INSERT INTO sophia.design_tasks(project_id,job_id,research_job_id,root_job_id,allowance_id,actor_id,artifact_id,
           base_version_id,markdown_sha256,mode,language,targets,role,route,package_source_id,package_sha256,state,reason,created_at)
         SELECT project_id,gen_random_uuid(),research_job_id,root_job_id,allowance_id,actor_id,artifact_id,base_version_id,
                markdown_sha256,mode,language,targets,role,route,package_source_id,package_sha256,$2::text,
                CASE WHEN $2::text='failed' THEN reason END,created_at-make_interval(mins => n)
           FROM sophia.design_tasks, generate_series(1,$3::int) n WHERE project_id=$1 AND job_id=$4`,
        [w.projectId, state, copies, taskB],
      )
    // A newer stable version of the same report (0081:84): its next version, the report's stable one, the failed
    // design's superseded, as an amendment leaves them (every key and check holds: no replica mode).
    const newer = await owner(async (c) => {
      await c.query('BEGIN')
      const { rows } = await c.query(
        `WITH v AS (INSERT INTO sophia.artifact_versions(project_id,artifact_id,parent_id,source_id,source_hash,goal_id,
                      goal_revision,authority_epoch,state,version_number)
                    SELECT project_id,artifact_id,id,source_id,source_hash,goal_id,goal_revision,authority_epoch,'stable',
                           version_number+1
                      FROM sophia.artifact_versions WHERE project_id=$1 AND id=$2 RETURNING id)
         UPDATE sophia.artifacts a SET stable_version_id=v.id FROM v WHERE a.project_id=$1 AND a.id=$3 RETURNING v.id`,
        [w.projectId, b.base_version_id, b.artifact_id],
      )
      await c.query(`UPDATE sophia.artifact_versions SET state='superseded' WHERE project_id=$1 AND id=$2`, [
        w.projectId,
        b.base_version_id,
      ])
      await c.query('COMMIT')
      return String(rows[0]?.id ?? assert.fail('no version 2 of the report'))
    })
    await refused('n1', /Stale report version: a newer version of this report exists/)
    await fabricate(
      `WITH back AS (UPDATE sophia.artifacts SET stable_version_id=$2 WHERE project_id=$1 AND id=$3 RETURNING id),
            kept AS (UPDATE sophia.artifact_versions SET state='stable' WHERE project_id=$1 AND id=$2 RETURNING id)
       DELETE FROM sophia.artifact_versions WHERE project_id=$1 AND id=$4`,
      [w.projectId, b.base_version_id, b.artifact_id, newer],
    )
    assert.deepEqual(await offered(taskB), fresh)
    // The version already has a designed page (0081:86).
    await fabricate(
      `INSERT INTO sophia.artifact_renditions(project_id,artifact_version_id,format,source_id,review_state,candidate_id)
       VALUES($1,$2,'html',$3,'reviewed',gen_random_uuid())`,
      [w.projectId, b.base_version_id, b.source_id],
    )
    await refused('n2', /This version already has a designed page/)
    await fabricate(
      `DELETE FROM sophia.artifact_renditions WHERE project_id=$1 AND artifact_version_id=$2 AND format='html'`,
      [w.projectId, b.base_version_id],
    )
    assert.deepEqual(await offered(taskB), fresh)
    // The frozen package's stored text no longer matches its hash (0081:93).
    await fabricate(`UPDATE sophia.source_texts SET body=body||' ' WHERE project_id=$1 AND source_id=$2`, [
      w.projectId,
      b.package_source_id,
    ])
    await refused('n3', /The frozen content package of this design is not intact/)
    await fabricate(`UPDATE sophia.source_texts SET body=left(body,-1) WHERE project_id=$1 AND source_id=$2`, [
      w.projectId,
      b.package_source_id,
    ])
    assert.deepEqual(await offered(taskB), fresh)
    // A design of the version under way, older than the failed one (0081:96).
    await designs('designing', 1)
    await refused('n4', /A design of this page is already under way/)
    await fabricate(
      `DELETE FROM sophia.design_tasks WHERE project_id=$1 AND base_version_id=$2 AND state='designing'`,
      [w.projectId, b.base_version_id],
    )
    assert.deepEqual(await offered(taskB), fresh)
    // Sixteen designs of the report (0081:100): fifteen still offer a retry, sixteen do not.
    await designs('failed', 14)
    assert.deepEqual(await offered(taskB), fresh, 'fifteen designs: offered')
    await designs('failed', 1)
    await refused('n5', /Design edit limit reached/)
  })
})

describe('SDD-01-RF-0003: a withdrawn source stops design and review (0041)', () => {
  it('revokes the running design and its review in the erasing transaction; nothing reads, reserves, writes, renders, reviews or publishes; incurred usage settles', async () => {
    const { w, submission, taskId, at } = await designing()
    const reserved = await w.runtime('/v1/runtime/design/reserve', {
      ...at,
      callId: 'm1',
      kind: 'model',
      provider: 'openai',
      amountUsd: 0.01,
    })
    assert.equal(reserved.json.state, 'reserved', JSON.stringify(reserved.json))
    const d = await drafted(w, at)
    const shots = d.shots?.names ?? []
    assert.equal((await submitCandidate(w, at, d)).json.outcome, 'reviewing')
    const review = await sent(w, 'create', REVIEWER.id)
    await answer(w, 'create', 'delivered', review.at.attemptId)
    assert.equal((await w.runtime('/v1/runtime/review/context', review.at)).status, 200)

    // Each role was handed a capture whose delivery it had not acknowledged yet (SDD-01-CX-0019).
    const designPending = await w.runtime('/v1/runtime/design/capture', {
      ...at,
      renderJobId: d.render.renderJobId,
      names: [shots[0]],
    })
    const reviewPending = await w.runtime('/v1/runtime/review/capture', { ...review.at, names: [shots[0]] })
    assert.deepEqual([designPending.status, reviewPending.status], [200, 200])

    // CX-0003's reproduction: a cited research source is erased after the design froze its package.
    await erase(w.projectId, submission.citedSourceId)

    const row = await designRow(taskId)
    assert.deepEqual([row.state, row.job, row.attempt, row.design_state], ['failed', 'failed', 'revoked', 'failed'])
    assert.match(row.reason, /^revoked: a source the report drew on was withdrawn/)
    assert.match(row.design_reason, /^The HTML was not published: revoked/)
    assert.deepEqual(row.candidates, ['failed'])
    assert.deepEqual(await reviewRow(review.at.attemptId), { job: 'failed', attempt: 'revoked' })

    // Every fenced operation of either role is refused, and a render's result is not read.
    const refusals: Array<[string, object]> = [
      ['/v1/runtime/design/context', at],
      ['/v1/runtime/design/reserve', { ...at, callId: 'm2', kind: 'model', provider: 'openai', amountUsd: 0.01 }],
      ['/v1/runtime/design/record', { ...at, callId: 'k1', entries: [{ kind: 'note', body: 'x' }] }],
      ['/v1/runtime/design/source', { ...at, callId: 'w9', expectedSha256: d.write.sha256, files: d.files }],
      ['/v1/runtime/design/render', { ...at, callId: 'r9', revisionId: d.write.revisionId }],
      ['/v1/runtime/design/render-result', { ...at, renderJobId: d.render.renderJobId }],
      ['/v1/runtime/design/capture', { ...at, renderJobId: d.render.renderJobId, names: [shots[0]] }],
      [
        '/v1/runtime/design/submit',
        { ...at, callId: 'c9', candidate: { revisionId: d.write.revisionId, renderJobId: d.render.renderJobId } },
      ],
      [
        '/v1/runtime/design/reserve',
        { ...review.at, callId: 'm3', kind: 'model', provider: 'openai', amountUsd: 0.01 },
      ],
      ['/v1/runtime/review/context', review.at],
      ['/v1/runtime/review/capture', { ...review.at, names: [shots[0]] }],
      ['/v1/runtime/review/submit', { ...review.at, callId: 'v9', result: { verdict: 'pass', findings: [] } }],
      ['/v1/runtime/design/delivered', delivery(at, designPending.json)],
      ['/v1/runtime/review/delivered', delivery(review.at, reviewPending.json)],
    ]
    for (const [path, body] of refusals) {
      const res = await w.runtime(path, body)
      assert.equal(res.status, 409, `${path}: ${JSON.stringify(res.json)}`)
      assert.match(String(res.json.message), /a source it drew on was withdrawn/, path)
    }
    const unacknowledged = await owner((c) =>
      c.query(`SELECT state FROM sophia.design_capture_deliveries WHERE id = ANY($1::uuid[]) ORDER BY state`, [
        [designPending.json.deliveryId, reviewPending.json.deliveryId],
      ]),
    )
    assert.deepEqual(
      unacknowledged.rows.map((r: Body) => String(r.state)),
      ['issued', 'issued'],
      'nothing counts as seen',
    )

    // What was already incurred settles: settle is never fenced.
    const settled = await w.runtime('/v1/runtime/design/settle', {
      ...at,
      reservationId: reserved.json.reservationId,
      outcome: 'settled',
      costUsd: 0.004,
    })
    assert.deepEqual([settled.status, settled.json.state], [200, 'settled'], JSON.stringify(settled.json))

    // A restarted runtime is told both sessions are stopped, never to load them; then it reports ready again.
    const hello = await w.runtime('/v1/runtime/hello', {
      bundle: 'test',
      protocolVersion: 1,
      dshVersion: 'x',
      roles: [MD_ROLE, DESIGNER, REVIEWER],
    })
    const states = Object.fromEntries((hello.json.bindings as Body[]).map((b) => [b.attemptId, b.state]))
    assert.deepEqual(
      [states[at.attemptId], states[review.at.attemptId]],
      ['stopped', 'stopped'],
      JSON.stringify(hello.json.bindings),
    )
    assert.equal((await w.runtime('/v1/runtime/ready', { state: 'ready', reason: null, unrecovered: [] })).status, 204)

    // Both sessions are stopped through native stops; once checked, nothing is under way and nothing was published.
    const stops = await answer(w, 'stop', 'checked')
    assert.deepEqual(
      stops.map((c) => c.binding.attemptId).toSorted(),
      [at.attemptId, review.at.attemptId].toSorted(),
      'a native stop for the designer and for the reviewer',
    )
    const settledRow = await designRow(taskId)
    assert.deepEqual([settledRow.goal, settledRow.versions], ['completed', 1], 'the report keeps its one version')
  })

  it('revokes a design that has not started, and one on a held goal; Resume never restarts it and the goal completes', async () => {
    // Not started: its create is superseded and never sent.
    const fresh = await designing(undefined, { deliver: false })
    await erase(fresh.w.projectId, fresh.submission.citedSourceId)
    assert.deepEqual(
      [(await designRow(fresh.taskId)).state, (await designRow(fresh.taskId)).attempt],
      ['failed', 'revoked'],
    )
    const { rows } = await owner((c) =>
      c.query(
        `SELECT o.state FROM sophia.outbox o JOIN sophia.execution_bindings b ON b.id=o.binding_id WHERE b.attempt_id=$1 AND o.destination='native.create'`,
        [fresh.at.attemptId],
      ),
    )
    assert.ok(
      rows.every((r: Body) => r.state !== 'pending'),
      JSON.stringify(rows),
    )

    // Held: the Hold settles, the source goes, the Resume completes the goal with nothing to resume.
    const { w, submission, taskId, at } = await designing()
    assert.equal((await control(w, taskId, 'hold')).status, 'ok')
    await answer(w, 'hold', 'checked')
    assert.equal((await designRow(taskId)).goal, 'held')
    await erase(w.projectId, submission.citedSourceId)
    assert.deepEqual([(await designRow(taskId)).state, (await designRow(taskId)).attempt], ['failed', 'revoked'])
    assert.equal((await control(w, taskId, 'resume')).status, 'ok')
    await dispatchDue()
    const batch = await w.runtime('/v1/runtime/commands?after=0&waitMs=0')
    const resumed = (batch.json.commands as Array<{ command: RuntimeCommand }>).filter(
      (q) => q.command.kind === 'resume' && q.command.binding.attemptId === at.attemptId,
    )
    assert.equal(resumed.length, 0, 'the revoked session is never resumed')
    assert.equal((await designRow(taskId)).goal, 'completed')
  })
})

describe('Hold, Resume and Stop of a design (B-20, 0041)', () => {
  it('a render under way during a Hold waits; a late operation is refused; after Resume the render and the review finish and publish', async () => {
    const { w, taskId, at } = await designing()
    const d = await drafted(w, at, { capture: false })
    const job = await claimCapture()
    assert.equal((await control(w, taskId, 'hold')).status, 'ok')
    // The render settles while held: queued again for after Resume, not settled.
    const held = await settleCapture(job, d.pkg, d.sections, { html: d.html })
    assert.deepEqual([held.settled.state, held.settled.reason], ['pending', 'held: queued again for after Resume'])
    const late = await w.runtime('/v1/runtime/design/render', { ...at, callId: 'r2', revisionId: d.write.revisionId })
    assert.equal(late.status, 409, JSON.stringify(late.json))
    await answer(w, 'hold', 'checked')
    assert.equal((await designRow(taskId)).goal, 'held')
    assert.equal((await captureRunnerSeen()).json.job ?? null, null, 'a held goal’s render is not handed out')

    assert.equal((await control(w, taskId, 'resume')).status, 'ok')
    await answer(w, 'resume', 'delivered')
    const shots = await captured(d.pkg, d.sections, { html: d.html })
    assert.equal((await submitCandidate(w, at, d, 'c1', shots.names)).json.outcome, 'reviewing')

    // A Hold during the review: the reviewer's verdict is refused until Resume, then publishes.
    const review = await sent(w, 'create', REVIEWER.id)
    await answer(w, 'create', 'delivered', review.at.attemptId)
    await inspectAll(w, review.at, shots.names)
    assert.equal((await control(w, taskId, 'hold')).status, 'ok')
    const verdict = {
      ...review.at,
      callId: 'v1',
      result: { verdict: 'pass', findings: [], seen: seenBy(review.at, 'review') },
    }
    const refused = await w.runtime('/v1/runtime/review/submit', verdict)
    assert.equal(refused.status, 409, JSON.stringify(refused.json))
    await answer(w, 'hold', 'checked')
    assert.equal((await control(w, taskId, 'resume')).status, 'ok')
    await answer(w, 'resume', 'delivered')
    const pass = await w.runtime('/v1/runtime/review/submit', verdict)
    assert.equal(pass.json.decision?.outcome, 'published', JSON.stringify(pass.json))
    assert.deepEqual([(await designRow(taskId)).state, (await designRow(taskId)).versions], ['published', 2])
  })

  it('a Stop during the review: the late verdict is refused, nothing is published, the report stays done', async () => {
    const { w, taskId, at } = await designing()
    const d = await drafted(w, at)
    assert.equal((await submitCandidate(w, at, d)).json.outcome, 'reviewing')
    const review = await sent(w, 'create', REVIEWER.id)
    await answer(w, 'create', 'delivered', review.at.attemptId)
    await inspectAll(w, review.at, d.shots?.names ?? [])
    assert.equal((await control(w, taskId, 'stop')).status, 'ok')
    await answer(w, 'stop', 'checked')
    const late = await w.runtime('/v1/runtime/review/submit', {
      ...review.at,
      callId: 'v1',
      result: { verdict: 'pass', findings: [] },
    })
    assert.equal(late.status, 409, JSON.stringify(late.json))
    const row = await designRow(taskId)
    assert.deepEqual([row.state, row.job, row.versions, row.goal], ['cancelled', 'cancelled', 1, 'completed'])
    assert.deepEqual(row.candidates, ['failed'])
  })

  it('Resume starts a review that was admitted but never started before the Hold', async () => {
    const { w, taskId, at } = await designing()
    const d = await drafted(w, at)
    assert.equal((await submitCandidate(w, at, d)).json.outcome, 'reviewing')
    // Held before the review's create is sent: its binding settles with no session to fence.
    assert.equal((await control(w, taskId, 'hold')).status, 'ok')
    await answer(w, 'hold', 'checked')
    assert.equal((await designRow(taskId)).goal, 'held')
    const held = await w.runtime('/v1/runtime/commands?after=0&waitMs=0')
    const reviewCreates = (b: Body) =>
      (b.json.commands as Array<{ command: RuntimeCommand }>).filter(
        (q) => q.command.kind === 'create' && q.command.payload.role === REVIEWER.id,
      )
    assert.equal(reviewCreates(held).length, 0)
    assert.equal((await control(w, taskId, 'resume')).status, 'ok')
    await dispatchDue()
    const resumed = await w.runtime('/v1/runtime/commands?after=0&waitMs=0')
    assert.equal(reviewCreates(resumed).length, 1, 'the review is queued at Resume and sent')
  })
})

describe('capture upload handler database deadlines', () => {
  for (const [name, invocation] of [
    ['renderer_capture_slot', 2],
    ['claim_object_write', 1],
    ['renderer_record_capture', 1],
  ] as const) {
    it(`bounds real PNG ${name} SQL through the HTTP deadline`, async () => {
      const { w, at } = await designing()
      await drafted(w, at, { capture: false })
      const job = await claimCapture()
      const upload = () =>
        runner(`/v1/renderer/jobs/${String(job.jobId)}/captures/deadline.png`, {
          method: 'PUT',
          raw: PNG,
          type: 'image/png',
          headers: { 'x-sophia-render-lease': job.leaseToken },
        })
      await owner((c) => probeUploadDeadline(c, name, invocation, upload))
    })
  }
})

describe('a capture render queued again after its lease ran out (0045)', () => {
  it('charges one copy per lease/name across replay, concurrency, API recreation and an uncertain PUT', async () => {
    const root = await mkdtemp(join(realpathSync(tmpdir()), 'sophia-capture-replay-'))
    // Synthetic mount declaration for an owned local fixture; actual Linux volume fit is a deployment check.
    captureBackup = diskByteBackup(root, `1 0 8:1 / ${root} rw - ext4 /dev/test rw`)
    captureBackupCalls = 0
    let recreated: FastifyInstance | undefined
    const originalBase = base
    try {
      const { w, at } = await designing()
      await drafted(w, at, { capture: false })
      const job = await claimCapture()
      const name = 'desktop.overview.png'
      const path = `/v1/renderer/jobs/${String(job.jobId)}/captures/${name}`
      const upload = (lease: string, raw = PNG) =>
        runner(path, { method: 'PUT', raw, type: 'image/png', headers: { 'x-sophia-render-lease': lease } })
      const first = await Promise.all([upload(String(job.leaseToken)), upload(String(job.leaseToken))])
      assert.deepEqual(
        first.map((r) => r.status).toSorted((a, b) => a - b),
        [200, 409],
        JSON.stringify(first),
      )
      const recorded = first.find((r) => r.status === 200)?.json
      assert.ok(recorded?.sourceId)
      assert.equal((await upload(String(job.leaseToken))).status, 409)
      assert.equal((await upload(String(job.leaseToken), Buffer.concat([PNG, Buffer.from('changed')]))).status, 409)
      recreated = buildApp({
        pool,
        verifyActor: createActorVerifier({ issuer: ISSUER, audience: 'authenticated', secret: SECRET }),
        byteStore: store,
      })
      await recreated.listen({ port: 0, host: '127.0.0.1' })
      base = `http://127.0.0.1:${String((recreated.server.address() as AddressInfo).port)}`
      assert.equal((await upload(String(job.leaseToken))).status, 409, 'durable claim survives API recreation')
      await owner((c) =>
        c.query(`UPDATE sophia.jobs SET lease_until=now()-interval '1 second' WHERE project_id=$1 AND id=$2`, [
          w.projectId,
          job.jobId,
        ]),
      )
      const again = await claimCapture()
      assert.equal(again.jobId, job.jobId)
      assert.notEqual(again.leaseToken, job.leaseToken)
      const renewed = await upload(String(again.leaseToken))
      assert.equal(renewed.status, 200, JSON.stringify(renewed.json))
      assert.notEqual(renewed.json.sourceId, recorded.sourceId, 'a renewed lease records its own capture')
      uncertainCapturePut = true
      const uncertainPath = `/v1/renderer/jobs/${String(job.jobId)}/captures/phone.overview.png`
      const uncertain = () =>
        runner(uncertainPath, {
          method: 'PUT',
          raw: PNG,
          type: 'image/png',
          headers: { 'x-sophia-render-lease': again.leaseToken },
        })
      assert.equal((await uncertain()).status, 503)
      uncertainCapturePut = false
      assert.equal((await uncertain()).status, 409, 'uncertain write remains claimed before another backup or PUT')
      assert.equal(captureBackupCalls, 3, 'every replay was refused before invoking the backup')
      const journal = new DatabaseSync(join(root, 'budget/reservations.sqlite'), { readOnly: true })
      try {
        assert.deepEqual(
          { ...journal.prepare('SELECT count(*) AS count, sum(bytes) AS bytes FROM reservations').get() },
          {
            count: 3,
            bytes: 3 * PNG.byteLength,
          },
        )
      } finally {
        journal.close()
      }
      const claims = await owner((c) =>
        c.query('SELECT count(*)::int AS count FROM sophia.object_writes WHERE storage_key LIKE $1', [
          `${w.projectId}/%`,
        ]),
      )
      assert.equal(claims.rows[0]?.count, 3, 'replay minted no extra write claims')
    } finally {
      base = originalBase
      uncertainCapturePut = false
      captureBackup = undefined
      await recreated?.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('starts with none of the lost lease’s captures: the next run’s own captures settle, a stray name gone', async () => {
    const { w, at } = await designing()
    const d = await drafted(w, at, { capture: false })
    const job = await claimCapture()
    // The first lease records a capture under a name the next run does not produce, then its lease runs out.
    const stray = `${String((job.targets as string[])[0])}.overview.9.png`
    const lease = { 'x-sophia-render-lease': job.leaseToken }
    const put = await runner(`/v1/renderer/jobs/${String(job.jobId)}/captures/${stray}`, {
      method: 'PUT',
      raw: PNG,
      type: 'image/png',
      headers: lease,
    })
    assert.equal(put.status, 200, JSON.stringify(put.json))
    await owner((c) =>
      c.query(`UPDATE sophia.jobs SET lease_until=now()-interval '1 second' WHERE project_id=$1 AND id=$2`, [
        w.projectId,
        job.jobId,
      ]),
    )
    const again = await claimCapture()
    assert.equal(again.jobId, job.jobId)
    assert.notEqual(again.leaseToken, job.leaseToken)
    const shots = await settleCapture(again, d.pkg, d.sections, { html: d.html })
    assert.equal(shots.settled.state, 'succeeded', JSON.stringify(shots.settled))
    assert.equal(shots.names.includes(stray), false)
  })

  it('also forgets a capture its lost lease recorded while the sweep waited for the job (Codex’s re-review of 6e9e2a9b)', async () => {
    const { w, at } = await designing()
    const d = await drafted(w, at, { capture: false })
    const job = await claimCapture()
    const jobId = String(job.jobId)
    const expired = await owner((c) =>
      c.query(`UPDATE sophia.jobs SET lease_until=now()-interval '1 second' WHERE project_id=$1 AND id=$2`, [
        w.projectId,
        jobId,
      ]),
    )
    assert.equal(expired.rowCount, 1)
    // The lost lease's recording, still under way: renderer_record_capture holds the job's row (render_leased) and has
    // added its capture, uncommitted, as the sweep starts; the sweep waits for the row, then the recording commits.
    const recording = new pg.Client({ connectionString: db.ownerUrl })
    const sweeping = new pg.Client({ connectionString: db.ownerUrl })
    await Promise.all([recording.connect(), sweeping.connect()])
    try {
      await recording.query('BEGIN')
      const name = `${String((job.targets as string[])[0])}.overview.9.png`
      const recorded = await recording.query(`SELECT sophia.renderer_record_capture($1,$2,$3,$4,$5,$6,$7) AS r`, [
        createHash('sha256').update(RUNNER).digest(),
        jobId,
        job.leaseToken,
        name,
        randomUUID(),
        sha(PNG),
        PNG.byteLength,
      ])
      assert.equal(recorded.rows[0].r.name, name)
      const pid = Number((await sweeping.query('SELECT pg_backend_pid() AS pid')).rows[0].pid)
      const swept = sweeping.query('SELECT sophia.render_sweep()')
      await untilBlocked(pid)
      await recording.query('COMMIT')
      await swept
    } finally {
      await Promise.all([recording.end(), sweeping.end()])
    }
    const left = await owner((c) =>
      c.query(
        `SELECT j.state, (SELECT count(*)::int FROM sophia.render_job_outputs o WHERE o.project_id=j.project_id
           AND o.job_id=j.id) AS captures FROM sophia.jobs j WHERE j.project_id=$1 AND j.id=$2`,
        [w.projectId, jobId],
      ),
    )
    assert.deepEqual(
      left.rows[0],
      { state: 'pending', captures: 0 },
      'queued again with none of its lost lease’s captures',
    )
    const again = await claimCapture()
    assert.equal(again.jobId, job.jobId)
    const shots = await settleCapture(again, d.pkg, d.sections, { html: d.html })
    assert.equal(shots.settled.state, 'succeeded', JSON.stringify(shots.settled))
  })

  it('takes no render job’s row it need not change: a transaction holding one (as a Stop’s trigger does) never makes it wait', async () => {
    const { w, at } = await designing()
    await drafted(w, at, { capture: false })
    const job = await claimCapture()
    const jobId = String(job.jobId)
    await owner((c) =>
      c.query(`UPDATE sophia.jobs SET lease_until=now()-interval '1 second' WHERE project_id=$1 AND id=$2`, [
        w.projectId,
        jobId,
      ]),
    )
    // A Stop's deferred trigger (research_rendition_stopped, 0032) locks a rendition's render job row before its job.
    // The same lock is held here over a capture job's row, whose lost lease recorded no output (a capture's never
    // does): the sweep has nothing there to change, so it never waits for it. This shows the sweep's footprint, not the
    // Stop itself.
    const stopping = new pg.Client({ connectionString: db.ownerUrl })
    await stopping.connect()
    try {
      await stopping.query('BEGIN')
      await stopping.query(`SELECT 1 FROM sophia.render_jobs WHERE project_id=$1 AND job_id=$2 FOR UPDATE`, [
        w.projectId,
        jobId,
      ])
      await owner(async (c) => {
        await c.query(`SET lock_timeout='5s'`)
        await c.query('SELECT sophia.render_sweep()')
      })
    } finally {
      await stopping.query('ROLLBACK').catch(() => undefined)
      await stopping.end()
    }
    const left = await owner((c) =>
      c.query(`SELECT state FROM sophia.jobs WHERE project_id=$1 AND id=$2`, [w.projectId, jobId]),
    )
    assert.equal(left.rows[0].state, 'pending', 'queued again without waiting for the render job’s row')
  })
})

describe('a steer reaches the running designer (B-15)', () => {
  it('is the speaker’s contribution, delivered to the design’s own session, which can still act on it', async () => {
    const { w, taskId, at } = await designing()
    const d = await drafted(w, at, { capture: false })
    const brief = 'Lead with the conclusion, then the summary.'
    const steer = await control(w, taskId, 'steer', brief)
    assert.equal(steer.status, 'ok', JSON.stringify(steer))
    const delivered = await answer(w, 'steer', 'delivered', at.attemptId)
    assert.equal(delivered.length, 1, 'the steer reached the designer’s session')
    assert.equal(delivered[0]?.payload.text, brief)
    // A scripted patch after it: the design's operations stay authorized under the steer (no native designer runs).
    const patch = await w.runtime('/v1/runtime/design/patch', {
      ...at,
      callId: 'p1',
      expectedSha256: d.write.sha256,
      edits: [{ path: 'styles.css', find: 'max-width: 42rem;', replace: 'max-width: 40rem;' }],
    })
    assert.deepEqual([patch.status, patch.json.outcome, patch.json.seq], [200, 'stored', 2], JSON.stringify(patch.json))
    const said = await owner((c) =>
      c.query(
        `SELECT count(*)::int AS n FROM sophia.contributions c JOIN sophia.source_texts t ON t.source_id=c.source_id
          WHERE c.project_id=$1 AND c.actor_id=$2 AND t.body=$3`,
        [w.projectId, E, brief],
      ),
    )
    assert.equal(said.rows[0].n, 1, 'kept as the speaker’s own contribution')
  })
})

describe('a scoped edit of a published page (B-16..B-18, 0041)', () => {
  /** A report whose page was designed in three sections and published (no reviewer, so self_review_only). */
  async function publishedPage() {
    const { w, submission, taskId, at } = await designing([MD_ROLE, DESIGNER])
    const d = await drafted(w, at, { perSection: 2 })
    const done = await submitCandidate(w, at, d)
    assert.deepEqual([done.json.outcome, done.json.versionNumber], ['published', 2], JSON.stringify(done.json))
    return { w, submission, designTask: taskId, d, versionId: String(done.json.versionId) }
  }

  const edit = async (w: World, key: string, body: object, actor = E) =>
    call(`/api/v1/projects/${w.projectId}/html-edits`, {
      bearer: await token(actor),
      body,
      headers: { 'idempotency-key': key },
    })

  it('its version names the design that made it, and a reader’s strict client reads the versions and the snapshot (A44)', async () => {
    const { w, submission, designTask, versionId } = await publishedPage()
    const bearer = await token(E)
    // The report pane's read, as Studio parses it (listArtifactVersions): the whole list, the design's version first.
    const versions = await call(`/api/v1/artifacts/${String(submission.artifactId)}/versions`, { bearer })
    assert.equal(versions.status, 200, JSON.stringify(versions.json))
    const list = parseArtifactVersionList(versions.json)
    assert.equal(list[0]?.id, versionId)
    assert.deepEqual(list[0]?.trigger, { kind: 'design', taskId: designTask })
    assert.equal(list[1]?.trigger?.kind, 'research', 'the research version beside it still reads')
    // The project's snapshot carries each report's current version, now the design's, read as Studio reads it; a
    // snapshot carries no version notes, the trigger among them (artifacts.ts notesOf), so it never depended on A44.
    const snapshot = await call(`/api/v1/projects/${w.projectId}/snapshot`, { bearer })
    assert.equal(snapshot.status, 200, JSON.stringify(snapshot.json))
    const current = parseSnapshot(snapshot.json).artifacts.find((a) => a.artifactId === submission.artifactId)
    assert.deepEqual([current?.id, current?.trigger], [versionId, undefined])
  })

  it('is refused, with nothing admitted, for a stale version, a section the page lacks, or a viewer’s request', async () => {
    const { w, submission, d, versionId } = await publishedPage()
    const stale = await edit(w, 'e-0', {
      versionId: submission.versionId,
      sections: ['s1'],
      instruction: 'Tighten it.',
    })
    assert.deepEqual([stale.status, stale.json.code], [409, 'stale_revision'], JSON.stringify(stale.json))
    const missing = await edit(w, 'e-1', { versionId, sections: ['nope'], instruction: 'Tighten it.' })
    assert.equal(missing.status, 422, JSON.stringify(missing.json))
    assert.match(missing.json.message, /The page has no section nope/)
    const tasks = await owner((c) =>
      c.query(
        `SELECT count(*)::int AS n FROM sophia.design_tasks WHERE artifact_id=(SELECT artifact_id FROM sophia.artifact_versions WHERE id=$1)`,
        [versionId],
      ),
    )
    assert.equal(tasks.rows[0].n, 1, 'only the first design')
    assert.ok(d.sections.includes('s2'))
  })

  it('is asked for by voice with guide v1.3, from the sections project_status lists; v1.2 does not declare it', async () => {
    const { w, submission } = await publishedPage()
    const researchTask = String(submission.taskId)
    // The bridge checks the API's surface for its version before it connects: v1.3 is v1.2's eight and the edit.
    const surface = await call('/v1/media/tool-surface?guide=v1.3', { bearer: MEDIA_TOKEN })
    const names = surface.json.names as string[]
    assert.deepEqual(names.slice(-3), ['start_research', 'render_research', 'revise_html_page'])
    assert.equal(names.length, 9)
    const status = await guideCall(w, 'project_status', {}, 'v1.3')
    const row = (status.output.work as Body[]).find((x) => x.taskId === researchTask)
    assert.deepEqual(
      [row?.htmlPage?.versionNumber, row?.htmlPage?.sections, row?.htmlPage?.reviewState],
      [2, ['s1', 's2', 's3', 'sources'], 'self_review_only'],
      JSON.stringify(row),
    )
    assert.deepEqual(status.output.operations.revise_html_page, { available: true, reason: null })
    const args = { taskId: researchTask, sections: ['s2'], instruction: 'Turn the second section into a short list.' }
    const older = await guideCall(w, 'revise_html_page', args, 'v1.2')
    assert.deepEqual([older.status, older.output.code], ['refused', 'not_started:not_declared'])
    const asked = await guideCall(w, 'revise_html_page', args, 'v1.3')
    assert.equal(asked.status, 'admitted', JSON.stringify(asked))
    assert.match(asked.output.note, /^Admitted, not revised yet: only s2 can change\./)
    const { command } = await sent(w, 'create', DESIGNER.id)
    assert.match(String(command.payload.text), /Turn the second section into a short list\./)
    const busy = await guideCall(w, 'revise_html_page', { ...args, sections: ['s1'] }, 'v1.3')
    assert.equal(busy.status, 'refused', JSON.stringify(busy))
  })

  it('is revoked when its author withdraws the message that asked for it, which the preview lists (0068, A36)', async () => {
    const { w, versionId } = await publishedPage()
    const instruction = 'Make the first section a short list.'
    const asked = await edit(w, 'e-withdrawn', { versionId, sections: ['s1'], instruction })
    assert.equal(asked.status, 202, JSON.stringify(asked.json))
    const taskId = String(asked.json.taskId)
    const said = await owner((c) =>
      c.query<{ id: string }>(
        `SELECT c.id FROM sophia.contributions c JOIN sophia.source_texts t ON t.source_id=c.source_id
          WHERE c.project_id=$1 AND c.actor_id=$2 AND t.body=$3`,
        [w.projectId, E, instruction],
      ),
    )
    const message = `/api/v1/projects/${w.projectId}/contributions/${String(said.rows[0]?.id)}`
    const preview = await call(`${message}/preview?action=withdraw`, { bearer: await token(E) })
    assert.equal(preview.status, 200, JSON.stringify(preview.json))
    assert.deepEqual([preview.json.erases, preview.json.reach], [true, [{ taskId, kind: 'design', restarts: false }]])
    const out = await call(`${message}/withdrawal`, {
      bearer: await token(E),
      body: {
        expectedRevision: preview.json.revision,
        reach: preview.json.reach,
        previewToken: preview.json.previewToken,
      },
      headers: { 'idempotency-key': randomUUID() },
    })
    assert.equal(out.status, 200, JSON.stringify(out.json))
    const row = await designRow(taskId)
    assert.deepEqual([row.state, row.job, row.attempt], ['failed', 'failed', 'revoked'])
    assert.match(row.reason, /^revoked: a source the report drew on was withdrawn/)
    // The published page it would have edited is as it was.
    assert.equal(row.versions, 2)
  })

  it('revises only the named section: protected sections, the shell and the stylesheet are refused; a stale base conflicts; the published page is next version', async () => {
    const { w, d, versionId } = await publishedPage()
    const asked = await edit(w, 'e-1', {
      versionId,
      sections: ['s2'],
      instruction: 'Make the second section a short list.',
    })
    assert.equal(asked.status, 202, JSON.stringify(asked.json))
    assert.deepEqual(
      [asked.json.state, asked.json.sections, asked.json.shell, asked.json.styles],
      ['designing', ['s2'], false, false],
    )
    const again = await edit(w, 'e-1', {
      versionId,
      sections: ['s2'],
      instruction: 'Make the second section a short list.',
    })
    assert.equal(again.json.taskId, asked.json.taskId, 'the same key is the same edit')
    const other = await edit(w, 'e-2', { versionId, sections: ['s1'], instruction: 'Something else.' })
    assert.equal(other.status, 409, 'one design of a page at a time')

    // The edit is dispatched with the person's words and its scope; it starts from the published page.
    const { command, at } = await sent(w, 'create', DESIGNER.id)
    assert.match(String(command.payload.text), /^HTML edit task\./)
    assert.match(String(command.payload.text), /Make the second section a short list\./)
    assert.match(String(command.payload.text), /Change only the sections s2\./)
    await answer(w, 'create', 'delivered', at.attemptId)
    const ctx = await w.runtime('/v1/runtime/design/context', at)
    assert.equal(ctx.status, 200, JSON.stringify(ctx.json))
    assert.deepEqual(
      [ctx.json.mode, ctx.json.scope.sections, ctx.json.request.instruction],
      ['edit', ['s2'], 'Make the second section a short list.'],
    )
    assert.deepEqual(
      [ctx.json.revision.seq, ctx.json.revision.sha256],
      [1, d.write.sha256],
      'revision 1 is the published page',
    )

    // The gate refuses a candidate that changes nothing.
    const unchanged = await w.runtime('/v1/runtime/design/render', {
      ...at,
      callId: 'r0',
      revisionId: ctx.json.revision.revisionId,
    })
    await captured(d.pkg, d.sections, { html: d.html })
    const same = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'c0',
      candidate: { revisionId: ctx.json.revision.revisionId, renderJobId: unchanged.json.renderJobId },
    })
    assert.equal(same.json.outcome, 'refused', JSON.stringify(same.json))
    assert.ok(
      (same.json.failures as string[]).some((f) => f.startsWith('the source is unchanged from the published page')),
    )

    // B-17: a protected section, the stylesheet or a whole rewrite is refused, and nothing is stored.
    const s1 = /<section id="s1"[\s\S]*?<\/section>/.exec(d.html)?.[0] ?? ''
    const s2 = /<section id="s2"[\s\S]*?<\/section>/.exec(d.html)?.[0] ?? ''
    const protectedEdit = await w.runtime('/v1/runtime/design/patch', {
      ...at,
      callId: 'p1',
      expectedSha256: d.write.sha256,
      edits: [
        {
          path: 'index.html',
          find: s1,
          replace: s1.replace('<section id="s1" data-section="s1">', '<section id="s1" data-section="s1" class="x">'),
        },
      ],
    })
    assert.equal(protectedEdit.json.outcome, 'refused', JSON.stringify(protectedEdit.json))
    assert.ok((protectedEdit.json.findings as Array<{ code: string }>).some((f) => f.code === 'scope_section_changed'))
    const restyle = await w.runtime('/v1/runtime/design/patch', {
      ...at,
      callId: 'p2',
      expectedSha256: d.write.sha256,
      edits: [{ path: 'styles.css', find: 'max-width: 42rem;', replace: 'max-width: 30rem;' }],
    })
    assert.ok(
      (restyle.json.findings as Array<{ code: string }>).some((f) => f.code === 'scope_styles_changed'),
      JSON.stringify(restyle.json),
    )
    const rewrite = await w.runtime('/v1/runtime/design/source', {
      ...at,
      callId: 'w2',
      expectedSha256: d.write.sha256,
      files: d.files.map((f) =>
        f.path === 'index.html' ? { ...f, text: f.text.replace(s1, s1.replace('<p ', '<p class="lead" ')) } : f,
      ),
    })
    assert.equal(rewrite.json.outcome, 'refused', 'a whole write is held to the scope too')

    // An in-scope patch is stored; B-18: a patch against the old base afterwards conflicts.
    const inScope = await w.runtime('/v1/runtime/design/patch', {
      ...at,
      callId: 'p3',
      expectedSha256: d.write.sha256,
      edits: [
        {
          path: 'index.html',
          find: s2,
          replace: s2.replace(
            '<section id="s2" data-section="s2">',
            '<section id="s2" data-section="s2" class="list">',
          ),
        },
      ],
    })
    assert.deepEqual([inScope.json.outcome, inScope.json.seq], ['stored', 2], JSON.stringify(inScope.json))
    const staleBase = await w.runtime('/v1/runtime/design/patch', {
      ...at,
      callId: 'p4',
      expectedSha256: d.write.sha256,
      edits: [{ path: 'index.html', find: '<main>', replace: '<main class="m">' }],
    })
    assert.deepEqual([staleBase.status, staleBase.json.code], [409, 'stale_revision'], JSON.stringify(staleBase.json))

    // The gate: a protected section that renders differently is refused; reflow is not.
    const firstS1Block = [...blockSections(d.html)].find(([, sec]) => sec === 's1')?.[0] ?? ''
    const changed = await w.runtime('/v1/runtime/design/render', {
      ...at,
      callId: 'r1',
      revisionId: inScope.json.revisionId,
    })
    await captured(d.pkg, d.sections, { html: d.html, grow: { [firstS1Block]: 12 } })
    const refused = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'c1',
      candidate: { revisionId: inScope.json.revisionId, renderJobId: changed.json.renderJobId },
    })
    assert.equal(refused.json.outcome, 'refused', JSON.stringify(refused.json))
    assert.ok(
      (refused.json.failures as string[]).some((f) => f.startsWith('protected section s1 changed at')),
      JSON.stringify(refused.json),
    )
    const reflowed = await w.runtime('/v1/runtime/design/render', {
      ...at,
      callId: 'r2',
      revisionId: inScope.json.revisionId,
    })
    const reflowShots = await captured(d.pkg, d.sections, { html: d.html, shift: 40 })
    await look(w, at, 'design', reflowShots.names, String(reflowed.json.renderJobId))
    const done = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'c2',
      candidate: {
        revisionId: inScope.json.revisionId,
        renderJobId: reflowed.json.renderJobId,
        seen: seenBy(at, 'design'),
      },
    })
    assert.deepEqual(
      [done.json.outcome, done.json.reviewState, done.json.versionNumber],
      ['published', 'self_review_only', 3],
      JSON.stringify(done.json),
    )

    const v3 = await owner((c) =>
      c.query(`SELECT change_note, trigger FROM sophia.artifact_versions WHERE id=$1`, [done.json.versionId]),
    )
    assert.match(v3.rows[0].change_note, /^Revises the designed HTML page \(s2\)/)
    assert.deepEqual([v3.rows[0].trigger.mode, v3.rows[0].trigger.sections], ['edit', ['s2']])
    // The research task's HTML state is the first design's; the edit is a design task of its own.
    const progress = await withActor(pool, E, 'read', (c) => readNativeTask(c, w.projectId, String(asked.json.taskId)))
    assert.deepEqual(
      [progress.design?.mode, progress.design?.scope?.sections, progress.design?.state],
      ['edit', ['s2'], 'published'],
    )
  })

  it('a replayed key with another scope or instruction is a conflict, never the earlier receipt (SDD-01-CX-0019 F5)', async () => {
    const { w, versionId } = await publishedPage()
    const body = { versionId, sections: ['s2'], instruction: 'Make the second section a short list.' }
    const first = await edit(w, 'e-1', body)
    assert.equal(first.status, 202, JSON.stringify(first.json))
    for (const changed of [
      { ...body, shell: true },
      { ...body, styles: true },
      { ...body, sections: ['s2', 's3'] },
      { ...body, instruction: 'Something else.' },
    ]) {
      const replay = await edit(w, 'e-1', changed)
      assert.equal(replay.status, 409, `${JSON.stringify(changed)}: ${JSON.stringify(replay.json)}`)
      assert.equal(replay.json.taskId, undefined, "never the earlier request's receipt")
    }
    const same = await edit(w, 'e-1', { ...body, shell: false, styles: false })
    assert.equal(same.json.taskId, first.json.taskId, 'the same request, its defaults spelled out, is the same edit')
  })
})

const failuresOf = (res: Body) => (res.json.failures ?? []) as string[]

describe('SDD-01-CX-0019: a capture counts as seen only once it reached the model (0043)', () => {
  const deliveryState = async (id: unknown) =>
    String(
      (await owner((c) => c.query(`SELECT state FROM sophia.design_capture_deliveries WHERE id=$1`, [id]))).rows[0]
        ?.state,
    )

  it('counts exactly the delivery’s captures, each as its own bytes, once; a replay counts nothing twice (F1)', async () => {
    const { w, at } = await designing()
    const d = await drafted(w, at)
    const names = (d.shots?.names ?? []).slice(0, 2)
    const seen = await w.runtime('/v1/runtime/design/capture', { ...at, renderJobId: d.render.renderJobId, names })
    assert.equal(seen.status, 200, JSON.stringify(seen.json))
    assert.match(String(seen.json.deliveryId), /^[0-9a-f-]{36}$/)
    const ack = (body: object) => w.runtime('/v1/runtime/design/delivered', body)
    const good = delivery(at, seen.json)
    const [one, two] = good.attachments
    const refused = [
      delivery(at, seen.json, () => `sha256:${'f'.repeat(64)}`),
      { ...good, attachments: [one] },
      { ...good, attachments: [one, one] },
      { ...good, attachments: [one, { name: d.shots?.names[2], attachmentId: two?.attachmentId }] },
      { ...good, deliveryId: randomUUID() },
    ]
    for (const body of refused) {
      const res = await ack(body)
      assert.equal(res.status, 422, `${JSON.stringify(body.attachments)}: ${JSON.stringify(res.json)}`)
    }
    assert.equal(await deliveryState(seen.json.deliveryId), 'issued', 'nothing counted yet')
    const first = await ack(good)
    assert.deepEqual([first.status, first.json.state, first.json.captures], [200, 'delivered', names.toSorted()])
    const replay = await ack(good)
    assert.deepEqual(replay.json, first.json, 'a replay answers the same')
    assert.equal((await ack(refused[0] ?? good)).status, 422, 'other attachments are refused after it too')
    const rows = await owner((c) =>
      c.query(
        `SELECT count(*)::int AS n, min(attachments::text) AS a FROM sophia.design_capture_deliveries WHERE id=$1`,
        [seen.json.deliveryId],
      ),
    )
    assert.equal(rows.rows[0].n, 1)
    assert.match(String(rows.rows[0].a), new RegExp(`sha256:${String(one?.attachmentId).slice(7)}`))
  })

  it('issues nothing for bytes that do not match their record; a Hold or a Stop refuses the acknowledgement (F1)', async () => {
    const { w, taskId, at } = await designing()
    const d = await drafted(w, at)
    const [first, second] = d.shots?.names ?? []
    const located = await owner((c) =>
      c.query(
        `SELECT so.storage_key FROM sophia.render_job_outputs o JOIN sophia.source_objects so ON so.project_id=o.project_id AND so.id=o.source_id
          WHERE o.job_id=$1 AND o.name=$2`,
        [d.render.renderJobId, first],
      ),
    )
    const path = String(located.rows[0].storage_key).replace(/^objects\//, '')
    const original = bytes.objects.get(path)
    bytes.objects.set(path, Buffer.from('not the capture'))
    const broken = await w.runtime('/v1/runtime/design/capture', {
      ...at,
      renderJobId: d.render.renderJobId,
      names: [first],
    })
    assert.equal(broken.status, 503, JSON.stringify(broken.json))
    const issued = await owner((c) =>
      c.query(`SELECT count(*)::int AS n FROM sophia.design_capture_deliveries WHERE render_job_id=$1`, [
        d.render.renderJobId,
      ]),
    )
    assert.equal(issued.rows[0].n, 0, 'no delivery is issued for bytes that do not match')
    if (original) bytes.objects.set(path, original)

    const pending = await w.runtime('/v1/runtime/design/capture', {
      ...at,
      renderJobId: d.render.renderJobId,
      names: [second],
    })
    assert.equal(pending.status, 200, JSON.stringify(pending.json))
    assert.equal((await control(w, taskId, 'hold')).status, 'ok')
    const underHold = await w.runtime('/v1/runtime/design/delivered', delivery(at, pending.json))
    assert.equal(underHold.status, 409, JSON.stringify(underHold.json))
    await answer(w, 'hold', 'checked')
    assert.equal((await control(w, taskId, 'resume')).status, 'ok')
    await answer(w, 'resume', 'delivered')
    assert.equal(await deliveryState(pending.json.deliveryId), 'issued', 'the Hold counted nothing')

    const again = await w.runtime('/v1/runtime/design/capture', {
      ...at,
      renderJobId: d.render.renderJobId,
      names: [second],
    })
    assert.equal(again.status, 200, JSON.stringify(again.json))
    assert.equal((await control(w, taskId, 'stop')).status, 'ok')
    const afterStop = await w.runtime('/v1/runtime/design/delivered', delivery(at, again.json))
    assert.equal(afterStop.status, 409, JSON.stringify(afterStop.json))
    assert.equal(await deliveryState(again.json.deliveryId), 'issued', 'the Stop counted nothing')
  })

  it('binds a delivery to its job and render: an earlier render’s captures do not count; the reviewer cannot use the designer’s (F1, F3)', async () => {
    const { w, at } = await designing()
    const d = await drafted(w, at)
    await look(w, at, 'design', d.shots?.names ?? [], String(d.render.renderJobId))
    const render2 = await w.runtime('/v1/runtime/design/render', {
      ...at,
      callId: 'r2',
      revisionId: d.write.revisionId,
    })
    assert.equal(render2.status, 200, JSON.stringify(render2.json))
    const shots2 = await captured(d.pkg, d.sections, { html: d.html })
    const unseen = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'c1',
      candidate: { revisionId: d.write.revisionId, renderJobId: render2.json.renderJobId },
    })
    assert.equal(unseen.json.outcome, 'refused', JSON.stringify(unseen.json))
    assert.ok(
      failuresOf(unseen).some((f) => f.startsWith('you have not looked at')),
      JSON.stringify(unseen.json),
    )
    const designerDelivery = await w.runtime('/v1/runtime/design/capture', {
      ...at,
      renderJobId: render2.json.renderJobId,
      names: [shots2.names[0]],
    })
    assert.equal(designerDelivery.status, 200, JSON.stringify(designerDelivery.json))
    const submitted = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'c2',
      candidate: { revisionId: d.write.revisionId, renderJobId: d.render.renderJobId, seen: seenBy(at, 'design') },
    })
    assert.equal(submitted.json.outcome, 'reviewing', 'the render it did see is submitted')
    const review = await sent(w, 'create', REVIEWER.id)
    await answer(w, 'create', 'delivered', review.at.attemptId)
    const foreign = await w.runtime('/v1/runtime/review/delivered', delivery(review.at, designerDelivery.json))
    assert.equal(foreign.status, 422, JSON.stringify(foreign.json))
    const otherRender = await w.runtime('/v1/runtime/review/capture', {
      ...review.at,
      renderJobId: render2.json.renderJobId,
      names: [shots2.names[0]],
    })
    assert.equal(otherRender.status, 422, 'a reviewer is handed only its candidate’s render')
    assert.equal(await deliveryState(designerDelivery.json.deliveryId), 'issued')
  })

  it('needs every overview tile at every target, from the designer and the reviewer (F3, F4)', async () => {
    const { w, at } = await designing()
    const d = await drafted(w, at, { capture: false })
    const shots = await captured(d.pkg, d.sections, { html: d.html, overviewTiles: 2 })
    const tile2 = shots.names.filter((name) => name.endsWith('.overview.2.png'))
    assert.equal(tile2.length, 2, JSON.stringify(shots.names))
    const rest = shots.names.filter((name) => !tile2.includes(name))
    const candidate = { revisionId: d.write.revisionId, renderJobId: d.render.renderJobId }
    await look(w, at, 'design', rest, String(d.render.renderJobId))
    const refused = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'c1',
      candidate: { ...candidate, seen: seenBy(at, 'design') },
    })
    assert.equal(refused.json.outcome, 'refused', JSON.stringify(refused.json))
    const said = failuresOf(refused).find((f) => f.startsWith('you have not looked at')) ?? ''
    for (const name of tile2) assert.ok(said.includes(name), said)
    await look(w, at, 'design', tile2, String(d.render.renderJobId))
    assert.equal(
      (
        await w.runtime('/v1/runtime/design/submit', {
          ...at,
          callId: 'c2',
          candidate: { ...candidate, seen: seenBy(at, 'design') },
        })
      ).json.outcome,
      'reviewing',
    )

    const review = await sent(w, 'create', REVIEWER.id)
    await answer(w, 'create', 'delivered', review.at.attemptId)
    await inspectAll(w, review.at, rest)
    const verdict = (callId: string) => ({
      ...review.at,
      callId,
      result: { verdict: 'pass', findings: [], seen: seenBy(review.at, 'review') },
    })
    const early = await w.runtime('/v1/runtime/review/submit', verdict('v1'))
    assert.equal(early.json.outcome, 'coverage_incomplete', JSON.stringify(early.json))
    assert.deepEqual((early.json.missing as string[]).toSorted(), tile2.toSorted())
    await inspectAll(w, review.at, tile2)
    const pass = await w.runtime('/v1/runtime/review/submit', verdict('v2'))
    assert.equal(pass.json.decision?.outcome, 'published', JSON.stringify(pass.json))
  })

  it('needs every tile of each section at one target, from the designer and the reviewer (#117)', async () => {
    const { w, at } = await designing()
    const d = await drafted(w, at, { capture: false })
    const shots = await captured(d.pkg, d.sections, { html: d.html, sectionTiles: 2 })
    const tile = (target: string, index: number) =>
      shots.names.filter((name) => name.startsWith(`${target}.section.`) && name.endsWith(`.${String(index)}.png`))
    const overview = shots.names.filter((name) => name.includes('.overview.'))
    assert.equal(tile('w390-light', 2).length, d.sections.length, JSON.stringify(shots.names))
    const candidate = { revisionId: d.write.revisionId, renderJobId: d.render.renderJobId }
    const submit = (callId: string) =>
      w.runtime('/v1/runtime/design/submit', { ...at, callId, candidate: { ...candidate, seen: seenBy(at, 'design') } })
    // The first tile of each section at both targets, the second at neither: each section is missing.
    await look(
      w,
      at,
      'design',
      [...overview, ...tile('w390-light', 1), ...tile('w1280-light', 1)],
      String(d.render.renderJobId),
    )
    const refused = await submit('c1')
    assert.equal(refused.json.outcome, 'refused', JSON.stringify(refused.json))
    const said = failuresOf(refused).find((f) => f.startsWith('you have not looked at')) ?? ''
    for (const s of d.sections) assert.ok(said.includes(`section ${s} (every tile`), said)
    // Every tile at one target is the whole section.
    await look(w, at, 'design', tile('w1280-light', 2), String(d.render.renderJobId))
    assert.equal((await submit('c2')).json.outcome, 'reviewing')

    const review = await sent(w, 'create', REVIEWER.id)
    await answer(w, 'create', 'delivered', review.at.attemptId)
    const verdict = (callId: string) => ({
      ...review.at,
      callId,
      result: { verdict: 'pass', findings: [], seen: seenBy(review.at, 'review') },
    })
    // One tile at one target and the other at the other: no target shows a section whole.
    await inspectAll(w, review.at, [...overview, ...tile('w390-light', 1), ...tile('w1280-light', 2)])
    const early = await w.runtime('/v1/runtime/review/submit', verdict('v1'))
    assert.equal(early.json.outcome, 'coverage_incomplete', JSON.stringify(early.json))
    assert.deepEqual(
      (early.json.missing as string[]).toSorted(),
      d.sections.map((s) => `section ${s} (every tile, at one target)`).toSorted(),
    )
    await inspectAll(w, review.at, tile('w390-light', 2))
    const pass = await w.runtime('/v1/runtime/review/submit', verdict('v2'))
    assert.equal(pass.json.decision?.outcome, 'published', JSON.stringify(pass.json))
  })

  it('needs every margin capture at one target, from the designer and the reviewer (#117)', async () => {
    const { w, at } = await designing()
    const d = await drafted(w, at, { capture: false })
    const shots = await captured(d.pkg, d.sections, { html: d.html, margins: 2 })
    const margins = (target: string) => shots.names.filter((name) => name.startsWith(`${target}.margin.`))
    const rest = shots.names.filter((name) => !name.includes('.margin.'))
    assert.equal(margins('w390-light').length, 2, JSON.stringify(shots.names))
    const candidate = { revisionId: d.write.revisionId, renderJobId: d.render.renderJobId }
    const submit = (callId: string) =>
      w.runtime('/v1/runtime/design/submit', { ...at, callId, candidate: { ...candidate, seen: seenBy(at, 'design') } })
    const missing = 'the margins outside the sections (every margin capture, at one target)'
    await look(w, at, 'design', rest, String(d.render.renderJobId))
    const refused = await submit('c1')
    assert.equal(refused.json.outcome, 'refused', JSON.stringify(refused.json))
    assert.ok((failuresOf(refused).find((f) => f.startsWith('you have not looked at')) ?? '').includes(missing))
    await look(w, at, 'design', margins('w1280-light'), String(d.render.renderJobId))
    assert.equal((await submit('c2')).json.outcome, 'reviewing')

    const review = await sent(w, 'create', REVIEWER.id)
    await answer(w, 'create', 'delivered', review.at.attemptId)
    const verdict = (callId: string) => ({
      ...review.at,
      callId,
      result: { verdict: 'pass', findings: [], seen: seenBy(review.at, 'review') },
    })
    // One margin at one target and the other at the other: no target shows the margins whole.
    await inspectAll(w, review.at, [...rest, margins('w390-light')[0] ?? '', margins('w1280-light')[1] ?? ''])
    const early = await w.runtime('/v1/runtime/review/submit', verdict('v1'))
    assert.equal(early.json.outcome, 'coverage_incomplete', JSON.stringify(early.json))
    assert.deepEqual(early.json.missing, [missing])
    await inspectAll(w, review.at, [margins('w390-light')[1] ?? ''])
    const pass = await w.runtime('/v1/runtime/review/submit', verdict('v2'))
    assert.equal(pass.json.decision?.outcome, 'published', JSON.stringify(pass.json))
  })

  it('counts a delivery only for the submission that names it: acknowledged but unnamed, unacknowledged, malformed or another role’s count nothing (#117)', async () => {
    const { w, at } = await designing()
    const d = await drafted(w, at)
    const names = d.shots?.names ?? []
    await look(w, at, 'design', names, String(d.render.renderJobId))
    const candidate = { revisionId: d.write.revisionId, renderJobId: d.render.renderJobId }
    const submit = (callId: string, seen?: unknown) =>
      w.runtime('/v1/runtime/design/submit', {
        ...at,
        callId,
        candidate: seen === undefined ? candidate : { ...candidate, seen },
      })
    // Every capture acknowledged, then the runtime stops before its submit: a submission that names none counts none.
    for (const [callId, seen] of [
      ['c-omitted', undefined],
      ['c-empty', []],
    ] as const) {
      const res = await submit(callId, seen)
      assert.equal(res.json.outcome, 'refused', JSON.stringify(res.json))
      assert.ok(
        failuresOf(res).some((f) => f.startsWith('you have not looked at')),
        JSON.stringify(res.json),
      )
    }
    // A delivery issued but never acknowledged, or one of another role, counts nothing even when named.
    const issued = await w.runtime('/v1/runtime/design/capture', {
      ...at,
      renderJobId: d.render.renderJobId,
      names: names.slice(0, 1),
    })
    assert.equal(issued.status, 200, JSON.stringify(issued.json))
    const unacknowledged = await submit('c-issued', [String(issued.json.deliveryId)])
    assert.equal(unacknowledged.json.outcome, 'refused', JSON.stringify(unacknowledged.json))
    assert.equal((await submit('c-malformed', ['not-a-delivery'])).status, 422)
    const named = await submit('c-named', seenBy(at, 'design'))
    assert.equal(named.json.outcome, 'reviewing', JSON.stringify(named.json))

    const review = await sent(w, 'create', REVIEWER.id)
    await answer(w, 'create', 'delivered', review.at.attemptId)
    const pass = (callId: string, seen: string[]) =>
      w.runtime('/v1/runtime/review/submit', {
        ...review.at,
        callId,
        result: { verdict: 'pass', findings: [], seen },
      })
    const borrowed = await pass('v-borrowed', seenBy(at, 'design'))
    assert.equal(borrowed.json.outcome, 'coverage_incomplete', 'the designer’s deliveries are not the reviewer’s')
    await inspectAll(w, review.at, names)
    const unnamed = await pass('v-unnamed', [])
    assert.equal(unnamed.json.outcome, 'coverage_incomplete', 'acknowledged but unnamed: nothing counts')
    // A request for revision rests on inspected captures too: named, and cited by each serious finding, of the target
    // and the section the finding names (#117).
    const revise = (callId: string, seen: string[], capture?: string, scope: Record<string, string> = {}) =>
      w.runtime('/v1/runtime/review/submit', {
        ...review.at,
        callId,
        result: {
          verdict: 'needs_revision',
          findings: [{ severity: 'major', issue: 'The summary is buried.', ...(capture ? { capture } : {}), ...scope }],
          seen,
        },
      })
    const overviewShot = names.find((shot) => shot.includes('.overview.')) ?? ''
    const sectionShot = names.find((shot) => shot.includes('.section.')) ?? ''
    const [shotTarget = ''] = overviewShot.split('.')
    const shotSection = sectionShot.split('.section.')[1]?.split('.')[0] ?? ''
    const otherTarget = names.map((shot) => shot.split('.')[0]).find((t) => t !== shotTarget) ?? 'w1280-light'
    for (const [callId, seen, capture, scope] of [
      ['r-unseen', [], names[0], {}],
      ['r-uncited', seenBy(review.at, 'review'), undefined, {}],
      ['r-elsewhere', seenBy(review.at, 'review'), 'w390-light.overview.9.png', {}],
      ['r-other-target', seenBy(review.at, 'review'), overviewShot, { target: otherTarget }],
      ['r-section-overview', seenBy(review.at, 'review'), overviewShot, { section: shotSection }],
      ['r-other-section', seenBy(review.at, 'review'), sectionShot, { section: `${shotSection}-other` }],
    ] as const) {
      const res = await revise(callId, [...seen], capture, scope)
      assert.equal(res.json.outcome, 'coverage_incomplete', `${callId}: ${JSON.stringify(res.json)}`)
    }
    const passed = await pass('v-named', seenBy(review.at, 'review'))
    assert.equal(passed.json.decision?.outcome, 'published', JSON.stringify(passed.json))
  })
})

// Last: it takes a function of 0043 away for a moment.
describe('readiness (0043)', () => {
  it('fails while a capture cannot be issued or delivered', async () => {
    const dbOwner = new pg.Client({ connectionString: db.ownerUrl })
    await dbOwner.connect()
    const ready = async (): Promise<unknown[]> => {
      const res = await call('/ready')
      return [res.status, res.json as unknown]
    }
    assert.deepEqual(await ready(), [200, { ready: true }])
    try {
      for (const fn of ['runtime_capture_issue', 'runtime_capture_delivered']) {
        await dbOwner.query(`ALTER FUNCTION sophia.${fn}(bytea,text,text,jsonb,text) RENAME TO away`)
        try {
          assert.deepEqual(await ready(), [503, { ready: false, reason: 'schema' }], `a schema without ${fn}`)
        } finally {
          await dbOwner.query(`ALTER FUNCTION sophia.away(bytea,text,text,jsonb,text) RENAME TO ${fn}`)
        }
      }
    } finally {
      await dbOwner.end()
    }
    assert.deepEqual(await ready(), [200, { ready: true }])
  })
})

const setDesignTestGrant = (c: pg.Client, w: World, state: 'enabled' | 'disabled') =>
  c.query(`SELECT sophia.set_research_grant($1, $2, 5, 40, 'web-pilot-v1', 'approval:design-funding-test')`, [
    w.projectId,
    state,
  ])

describe('funding of a queued native Design create (0148)', () => {
  const queue = async (w: World, taskId: string) =>
    (
      await owner((c) =>
        c.query<{ state: string; reason: string | null; sent: boolean }>(
          `SELECT o.state, o.outcome_reason AS reason,
              EXISTS(SELECT 1 FROM sophia.runtime_commands rc WHERE (rc.project_id,rc.outbox_id)=(o.project_id,o.id)) AS sent
         FROM sophia.outbox o JOIN sophia.jobs j ON (j.project_id,j.command_id)=(o.project_id,o.command_id)
         WHERE j.project_id=$1 AND j.id=$2 AND o.destination='native.create' ORDER BY o.authority_epoch`,
          [w.projectId, taskId],
        ),
      )
    ).rows

  const fundingRevision = async (w: World, taskId: string) => {
    const {
      rows: [design],
    } = await owner((c) =>
      c.query<{ revision: number | null }>(
        `SELECT research_grant_revision AS revision FROM sophia.design_tasks WHERE (project_id,job_id)=($1,$2)`,
        [w.projectId, taskId],
      ),
    )
    assert.ok(design, 'the registered design exists')
    return design.revision
  }

  const expectDenied = async (w: World, taskId: string, reason: string) => {
    const latest = (await queue(w, taskId)).at(-1)
    assert.deepEqual(latest, { state: 'denied', sent: false, reason })
    const row = await designRow(taskId)
    assert.deepEqual([row.state, row.goal, row.versions], ['failed', 'completed', 1])
    assert.equal(row.design_reason, `The HTML was not published: ${reason}`)
  }

  it('rechecks the grant after waiting for a concurrent disable and records a terminal denial', async () => {
    const { w, taskId } = await queuedDesign()
    assert.equal(await fundingRevision(w, taskId), 1)
    assert.deepEqual(await queue(w, taskId), [{ state: 'pending', sent: false, reason: null }])
    const dispatcher = new pg.Pool({ connectionString: db.workerUrl, max: 1 })
    try {
      const {
        rows: [backend],
      } = await dispatcher.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
      assert.ok(backend, 'the dispatcher reports its PostgreSQL backend PID')
      await owner(async (c) => {
        await c.query('BEGIN')
        await setDesignTestGrant(c, w, 'disabled')
        const dispatching = dispatchOnce(dispatcher, { workerId: 'design-funding-test-worker', batchSize: 50 })
        try {
          await untilBlocked(backend.pid)
        } finally {
          await c.query('COMMIT')
          await dispatching
        }
      })
    } finally {
      await dispatcher.end()
    }
    await expectDenied(w, taskId, 'design funding: the project grant is unavailable')
    await owner((c) => setDesignTestGrant(c, w, 'enabled'))
    await dispatchDue()
    await expectDenied(w, taskId, 'design funding: the project grant is unavailable')
  })

  it('refuses insertion through the old SQL caller and lets the checked worker settle the same lease', async () => {
    const { w, taskId } = await queuedDesign()
    await owner((c) => setDesignTestGrant(c, w, 'disabled'))
    const claims = await claimRuntimeOutbox(worker, 'design-funding-old-worker', 50)
    const row = claims.find((claim) => claim.project_id === w.projectId && claim.destination === 'native.create')
    assert.ok(row?.lease_token)
    const ids = [w.projectId, row.id, row.lease_token] as const
    await assert.rejects(worker.query(`SELECT sophia.dispatch_runtime_outbox($1,$2,$3)`, [...ids]), { code: 'P1480' })
    assert.deepEqual(await queue(w, taskId), [{ state: 'dispatching', sent: false, reason: null }])
    await assert.rejects(pool.query(`SELECT sophia.dispatch_runtime_outbox_checked($1,$2,$3)`, [...ids]), {
      code: '42501',
    })
    assert.deepEqual(await dispatchRuntimeOutbox(worker, ...ids), {
      result: 'denied',
      reason: 'design funding: the project grant is unavailable',
    })
    await expectDenied(w, taskId, 'design funding: the project grant is unavailable')
  })

  it('keeps the original funding revision when a Hold and Resume requeue a design after grant renewal', async () => {
    const { w, taskId } = await queuedDesign()
    // Set up a shared goal already active for other work while this designer still has a pending create.
    await owner((c) =>
      c.query(
        `UPDATE sophia.goals g SET status='running' FROM sophia.jobs j JOIN sophia.work_attempts a
       ON (a.project_id,a.id)=(j.project_id,j.attempt_id)
       WHERE (g.project_id,g.id)=(a.project_id,a.goal_id) AND (j.project_id,j.id)=($1,$2)`,
        [w.projectId, taskId],
      ),
    )
    const hold = await control(w, taskId, 'hold')
    assert.equal(hold.status, 'ok', JSON.stringify(hold))
    await answer(w, 'hold', 'checked')
    assert.equal((await designRow(taskId)).goal, 'held')
    await owner(async (c) => {
      await setDesignTestGrant(c, w, 'disabled')
      await setDesignTestGrant(c, w, 'enabled')
    })
    assert.equal((await control(w, taskId, 'resume')).status, 'ok')
    assert.equal(await fundingRevision(w, taskId), 1)
    await dispatchDue()
    assert.equal((await queue(w, taskId)).length, 2, 'Resume requeued the same design under a new delivery')
    await expectDenied(w, taskId, 'design funding: the project grant changed since admission')
  })

  it('preserves an unpinned legacy create at revision 1 and refuses one whose original revision is unknown', async () => {
    const unchanged = await queuedDesign()
    const updated = await queuedDesign()
    await owner(async (c) => {
      // A pre-0148 row has no stamp. Reproduce that row shape without bypassing the worker or API.
      await c.query(`UPDATE sophia.design_tasks SET research_grant_revision=NULL WHERE job_id=ANY($1::uuid[])`, [
        [unchanged.taskId, updated.taskId],
      ])
      await setDesignTestGrant(c, updated.w, 'disabled')
      await setDesignTestGrant(c, updated.w, 'enabled')
    })
    const { at } = await sent(unchanged.w, 'create', DESIGNER.id)
    assert.ok(at.attemptId)
    assert.equal(await fundingRevision(unchanged.w, unchanged.taskId), null, 'delivery does not backfill the stamp')
    await expectDenied(updated.w, updated.taskId, 'design funding: the original project grant revision is unknown')
  })
})

describe('a design’s model-call accounting answers a resend as recorded (Davide on #107)', () => {
  it('a reservation sent again under its callId is the same one, counted once; a settlement sent again is the same', async () => {
    const { w, at } = await designing()
    // The bridge sends a reservation whose reply was lost again, unchanged: the same callId.
    const reserve = { ...at, callId: 'llm-resent', kind: 'model', provider: 'openai', amountUsd: 0.01 }
    const first = await w.runtime('/v1/runtime/design/reserve', reserve)
    const again = await w.runtime('/v1/runtime/design/reserve', reserve)
    assert.deepEqual([first.status, again.status], [200, 200], JSON.stringify([first.json, again.json]))
    assert.equal(again.json.reservationId, first.json.reservationId, 'the reservation it made')
    const rows = async () =>
      owner(async (c) => {
        const r = await c.query<{ state: string; settled: number | null }>(
          `SELECT state, settled_usd::float8 AS settled FROM sophia.research_reservations WHERE reservation_key=$1`,
          [`${at.nativeSessionId}:llm-resent`],
        )
        return r.rows.map((x) => [x.state, x.settled])
      })
    assert.deepEqual(await rows(), [['reserved', null]], 'counted once')
    // And a settlement whose reply was lost: the same reservationId and outcome, recorded once.
    const settle = { ...at, reservationId: first.json.reservationId, outcome: 'settled', costUsd: 0.004 }
    const settled = await w.runtime('/v1/runtime/design/settle', settle)
    const resent = await w.runtime('/v1/runtime/design/settle', settle)
    assert.deepEqual(
      [settled.status, resent.status, resent.json.state, resent.json.settledUsd],
      [200, 200, 'settled', settled.json.settledUsd],
      JSON.stringify([settled.json, resent.json]),
    )
    const other = await w.runtime('/v1/runtime/design/settle', { ...settle, costUsd: 0.005 })
    assert.notEqual(other.status, 200, 'another cost for a settled call is refused')
    assert.deepEqual(await rows(), [['settled', 0.004]], 'settled once, at its first cost')
  })
})

describe('a published HTML page offered for source review, each source once (FND-B-HTML-RENDITION-01, 0083)', () => {
  const COMPANY = 'design-review-company'
  /** Source review enrolled for the project: both grants, as for the pilot (the integration registered once). */
  async function enroll(projectId: string) {
    await owner(async (c) => {
      const known = await c.query(`SELECT 1 FROM sophia.coordination_integrations WHERE paperclip_company_id=$1`, [
        COMPANY,
      ])
      if (known.rowCount === 0)
        await c.query(`SELECT sophia.register_coordination_integration($1, $2, 'design review test')`, [
          COMPANY,
          createHash('sha256').update(`design-review-${randomUUID()}`).digest(),
        ])
      await c.query(`SELECT sophia.set_coordination_grant($1, 'enabled', 2, $2, 'pc-design-review', 'approval:test')`, [
        projectId,
        COMPANY,
      ])
    })
  }

  /** What a design's publication recorded (0040): the versions' sources, the page's source, the citation, a goal. */
  async function recorded(projectId: string, artifactId: string, versionId: string, cited: string) {
    return owner(async (c) => {
      const versions = await c.query<{ version_number: number; source_id: string }>(
        `SELECT version_number, source_id FROM sophia.artifact_versions WHERE project_id=$1 AND artifact_id=$2
          ORDER BY version_number`,
        [projectId, artifactId],
      )
      const source = `SELECT s.id, s.sha256, s.mime, s.byte_length::int AS bytes FROM sophia.source_objects s`
      const page = await c.query<{ id: string; sha256: string; mime: string; bytes: number }>(
        `${source} JOIN sophia.artifact_renditions r ON r.project_id=s.project_id AND r.source_id=s.id
          WHERE r.project_id=$1 AND r.artifact_version_id=$2 AND r.format='html'`,
        [projectId, versionId],
      )
      const citation = await c.query<{ id: string; sha256: string; mime: string; bytes: number }>(
        `${source} WHERE s.project_id=$1 AND s.id=$2`,
        [projectId, cited],
      )
      const goal = await c.query<{ id: string; revision: number }>(
        `SELECT id, revision::int AS revision FROM sophia.goals WHERE project_id=$1 AND title='Admit and replay a command'`,
        [projectId],
      )
      return {
        versions: versions.rows.map((v) => [v.version_number, v.source_id]),
        page: page.rows[0] ?? assert.fail('the published page'),
        citation: citation.rows[0] ?? assert.fail('the cited source'),
        goal: goal.rows[0] ?? assert.fail('a goal to review against'),
      }
    })
  }

  it('offers the page by its own source, the text versions 1 and 2 keep once, and freezes exactly what is chosen', async () => {
    const { w, submission, at } = await designing([MD_ROLE, DESIGNER])
    const d = await drafted(w, at, { perSection: 2 })
    const done = await submitCandidate(w, at, d)
    assert.deepEqual([done.json.outcome, done.json.versionNumber], ['published', 2], JSON.stringify(done.json))
    await enroll(w.projectId)
    const cited = String(submission.citedSourceId)
    const { versions, page, citation, goal } = await recorded(
      w.projectId,
      String(submission.artifactId),
      String(done.json.versionId),
      cited,
    )
    // The publication's own shape: version 2 keeps version 1's Markdown source; the page is a source of its own.
    const markdown = String(versions[0]?.[1])
    assert.deepEqual(versions, [
      [1, markdown],
      [2, markdown],
    ])
    assert.notEqual(page.id, markdown)

    const bearer = await token(E)
    const offered = async () => {
      const res = await call(`/api/v1/projects/${w.projectId}/plans/source-review`, { bearer })
      assert.equal(res.status, 200, JSON.stringify(res.json))
      // Read as the Studio reads it (reviewAvailability), so the offer is the strict client's contract.
      return parseSourceReviewAvailability(res.json)
    }
    const offer = await offered()
    const search = { sourceId: cited, label: 'Search results', mime: citation.mime, byteLength: citation.bytes }
    assert.deepEqual(
      offer.sources.map(({ createdAt: _at, ...rest }) => rest),
      [
        {
          sourceId: page.id,
          label: `${PAGE_TITLE} · version 2 · HTML page`,
          mime: page.mime,
          byteLength: page.bytes,
          supporting: [search],
        },
        {
          sourceId: markdown,
          label: `${PAGE_TITLE} · versions 1, 2`,
          mime: 'text/markdown; charset=utf-8',
          byteLength: offer.sources.find((s) => s.sourceId === markdown)?.byteLength ?? -1,
          supporting: [search],
        },
      ],
      'the page by its own source, its version’s recorded citation beside it, and the text both versions keep, once',
    )
    assert.equal(page.mime, 'text/html; charset=utf-8')

    // The page and the source it cites, chosen explicitly: the plan freezes those two sources, never the Markdown.
    const key = randomUUID()
    const body = { goalId: goal.id, goalRevision: goal.revision, sourceIds: [page.id, cited], allowanceUsd: 0.5 }
    const propose = (k: string, b: object) =>
      call(`/api/v1/projects/${w.projectId}/plans/source-review`, {
        bearer,
        body: b,
        headers: { 'idempotency-key': k },
      })
    const proposed = await propose(key, body)
    assert.equal(proposed.status, 201, JSON.stringify(proposed.json))
    const frozen = await owner(async (c) => {
      const m = await c.query<{ body: string }>(
        `SELECT body FROM sophia.source_texts WHERE project_id=$1 AND source_id=$2`,
        [w.projectId, proposed.json.manifestSourceId],
      )
      const plan = await c.query<{ source_ids: string[] }>(
        `SELECT source_ids::text[] AS source_ids FROM sophia.work_plans WHERE project_id=$1 AND id=$2`,
        [w.projectId, proposed.json.planId],
      )
      const items = await c.query(`SELECT 1 FROM sophia.work_items WHERE project_id=$1`, [w.projectId])
      return {
        sources: JSON.parse(m.rows[0]?.body ?? '{}').sources,
        planned: plan.rows[0]?.source_ids,
        started: items.rowCount,
      }
    })
    assert.deepEqual(frozen.sources, [
      { ref: 'S1', sourceId: page.id, sha256: page.sha256, mime: page.mime, byteLength: page.bytes },
      { ref: 'S2', sourceId: cited, sha256: citation.sha256, mime: citation.mime, byteLength: citation.bytes },
    ])
    assert.deepEqual(frozen.planned, [page.id, cited])
    assert.equal(frozen.started, 0, 'proposing starts nothing')
    // A reply lost: the same key and request is answered as recorded; the same key with another request is refused.
    const again = await propose(key, body)
    assert.deepEqual([again.status, again.json.planId], [201, proposed.json.planId], JSON.stringify(again.json))
    const other = await propose(key, { ...body, sourceIds: [markdown, cited] })
    assert.equal(other.status, 409, JSON.stringify(other.json))

    // The source the report cites, forgotten since: its text and its page draw on it, so neither is offered or admitted.
    await owner((c) =>
      c.query(
        `UPDATE sophia.source_objects SET eligible=false, state='deleted', eligibility_revision=eligibility_revision+1
          WHERE project_id=$1 AND id=$2`,
        [w.projectId, cited],
      ),
    )
    assert.deepEqual((await offered()).sources, [])
    const late = await propose(randomUUID(), { ...body, sourceIds: [page.id] })
    assert.equal(late.status, 403, JSON.stringify(late.json))
  })
})

// The approved producer identities are synthetic runtime advertisements in this suite. Native API, PostgreSQL,
// command dispatch, compiler, delivery protocol and publication are all the ordinary product paths.
const STATIC_RESEARCH = {
  ...MD_ROLE,
  presetDigest: 'sha256:176822469ce68829c75e9bc94cbb05911965b5ccfa33f1b80d856ec30cbff14c',
}
const STATIC_DESIGNER = {
  ...DESIGNER,
  id: 'sophia-static-design-v1',
  presetDigest: 'sha256:b641633f6c6bb4a59a4d53b5f8c69626ebf0425887cde04aef320d9e73daa1f2',
}
const STATIC_REVIEWER = {
  ...REVIEWER,
  id: 'sophia-static-review-v1',
  presetDigest: 'sha256:cf841af06087d0c658730e9a2729087182e9bd539062ca2acfa0cf7d0dc82de0',
}
const B1_BRIEF =
  'Help a fictional fleet decide who acts first. A assigns immediately. B1 waits for vessel acknowledgement.'

const B2_BRIEF =
  'Revise B1 so only the chief engineer supplies the vessel explanation. Shore assignment waits for a non-blank explanation.'

const B1_SUMMARY = 'Any vessel team member may acknowledge and release shore assignment.'
const B2_SUMMARY = 'Only the chief engineer may explain; shore assignment waits.'

const member = async (path: string, body?: unknown, key: string = randomUUID(), actor: string = A) =>
  call(path, {
    bearer: await token(actor),
    ...(body === undefined ? {} : { body, headers: { 'idempotency-key': key } }),
  })
const nativePath = (w: World) => `/api/v1/projects/${w.projectId}/native-static-designs`

async function acceptStaticBrief(w: World, statement: string, supportingEntryIds?: string[]) {
  const path = `/api/v1/projects/${w.projectId}/mission`
  const proposed = await member(`${path}/proposals`, {
    kind: 'mission',
    statement,
    ...(supportingEntryIds ? { supportingEntryIds } : {}),
  })
  assert.equal(proposed.status, 202, proposed.text)
  const write = proposed.json as MissionReceipt
  const accepted = await member(`${path}/proposals/${String(write.decisionId)}/decision`, {
    decision: 'accept',
    expectedRevision: write.decisionRevision,
  })
  assert.equal(accepted.status, 202, accepted.text)
  const { mission } = parseMissionContext((await member(path)).json)
  assert.ok(mission)
  return mission
}

async function nativeStaticFixture() {
  const w = await world([STATIC_RESEARCH, STATIC_DESIGNER, STATIC_REVIEWER], true)
  await owner((c) =>
    c.query(
      `INSERT INTO sophia.native_static_design_grants(project_id,actor_id,resource_id,resource_revision,runtime_id,runtime_unit_id,
       native_grant_revision,native_approval_ref,payer_ref,payer_revision,payer_label,provider_budget_ref,egress_policy_digest,egress_revision,
       runtime_install_ref,producer_bundle_digest,funding_evidence_ref,enforcement_mode,enforcement_evidence_ref,currency,cap_usd,expires_at)
      SELECT g.project_id,$3,r.resource_id,e.revision,r.id,r.runtime_unit_id,g.revision,g.approval_ref,
       'fixture:payer',1,'Fixture native payer','fixture:hard-meter','sha256:'||repeat('5',64),1,
       'fixture:install:'||$4,'sha256:9747664825e8927db0210d3b27f9208d800cf311d3791f1657a3e32ce4d5848e',
       'fixture:payer:'||$4,'hard_spend_limit','fixture:cap:'||$4,'USD',1,now()+interval '10 minutes'
      FROM sophia.research_grants g JOIN sophia.runtime_instances r ON (r.project_id,r.id)=(g.project_id,$2)
       JOIN sophia.executor_resources e ON (e.project_id,e.id)=(r.project_id,r.resource_id) WHERE g.project_id=$1`,
      [w.projectId, w.runtimeId, A, randomUUID()],
    ),
  )
  await captureRunnerSeen()
  return w
}

async function produceStaticResearch(w: World, sourceId: string, amended = false) {
  const { at } = await sent(w, 'create', STATIC_RESEARCH.id)
  const ctx = await w.runtime('/v1/runtime/research/context', at)
  assert.equal(ctx.status, 200, ctx.text)
  const workflow = amended
    ? 'Only the chief engineer can submit the explanation. Shore assignment requires nonblank text.'
    : 'A vessel team member can acknowledge the finding before shore assignment.'
  const text = `# Fictional Finch\n\n## Shore first\n\nDirection A assigns immediately [${sourceId}].\n\n## Vessel response\n\n${workflow} [${sourceId}].\n`
  const draft = await w.runtime('/v1/runtime/research/draft', {
    ...at,
    callId: 'native-draft',
    expectedSha256: ctx.json.draft?.sha256 ?? null,
    text,
  })
  assert.equal(draft.status, 200, draft.text)
  const result = {
    draftSha256: draft.json.sha256,
    title: 'Fictional Finch',
    summary: amended ? B2_SUMMARY : B1_SUMMARY,
    resultSummary: 'The report compares the two fictional workflows.',
    limitations: ['These are fictional static scenes.'],
    citations: [sourceId],
    ...(amended ? { changeNote: 'Revised Vessel response', retainedNote: 'Kept Shore first' } : {}),
  }
  let done = await w.runtime('/v1/runtime/research/submit', { ...at, callId: 'native-submit', result })
  if (done.json.outcome === 'notes_rejected')
    done = await w.runtime('/v1/runtime/research/submit', { ...at, callId: 'native-submit-facts', result })
  assert.equal(done.status, 200, done.text)
  assert.equal(done.json.outcome, 'published', done.text)
  return { artifactId: String(done.json.artifactId) }
}

async function pendingStaticReview() {
  const w = await nativeStaticFixture()
  const brief = await acceptStaticBrief(w, B1_BRIEF)
  const path = nativePath(w)
  const quote = parseNativeStaticDesignPreflight((await member(`${path}/preflight`)).json)
  assert.equal(quote.state, 'ready')
  const command = {
    briefRevision: brief.revision,
    decisionId: brief.decisionId,
    grantId: quote.resource.grantId,
    termsId: quote.termsId,
  }
  const start = await member(path, command, 'review-denial')
  assert.equal(start.status, 202, start.text)
  const receipt = parseNativeStaticDesignReceipt(start.json)
  const research = await produceStaticResearch(w, brief.sourceId)
  const { at: design } = await sent(w, 'create', STATIC_DESIGNER.id)
  const reserved = await w.runtime('/v1/runtime/design/reserve', {
    ...design,
    callId: 'maker-work',
    kind: 'model',
    provider: 'openai-research',
    amountUsd: 0.01,
  })
  assert.equal(reserved.status, 200, reserved.text)
  const settled = await w.runtime('/v1/runtime/design/settle', {
    ...design,
    reservationId: reserved.json.reservationId,
    outcome: 'settled',
    costUsd: 0.01,
  })
  assert.equal(settled.status, 200, settled.text)
  const d = await drafted(w, design)
  const queued = await submitCandidate(w, design, d)
  assert.equal(queued.status, 200, queued.text)
  assert.equal(queued.json.outcome, 'reviewing', queued.text)
  assert.ok(d.shots)
  return { w, path, start, receipt, research, captures: d.shots.names }
}

async function nativeReviewState(w: World) {
  const { rows } = await owner((c) =>
    c.query(
      `SELECT d.state AS design, c.state AS candidate, r.verdict, r.closed_by_call AS "reviewCall", j.state AS "reviewJob",
          r.job_id AS "reviewId", r.summary, o.state AS delivery, g.status AS goal, a.spent_usd AS spent,
          EXISTS(SELECT 1 FROM sophia.runtime_commands cmd WHERE (cmd.project_id,cmd.outbox_id)=(o.project_id,o.id)) AS sent
       FROM sophia.design_tasks d JOIN sophia.design_candidates c ON (c.project_id,c.design_job_id)=(d.project_id,d.job_id)
       JOIN sophia.design_reviews r ON (r.project_id,r.candidate_id)=(c.project_id,c.id)
       JOIN sophia.jobs j ON (j.project_id,j.id)=(r.project_id,r.job_id)
       JOIN sophia.outbox o ON (o.project_id,o.command_id)=(j.project_id,j.command_id) AND o.destination='native.create'
       JOIN sophia.goals g ON (g.project_id,g.id)=(o.project_id,o.goal_id)
       JOIN sophia.research_allowances a ON (a.project_id,a.id)=(d.project_id,d.allowance_id)
       WHERE d.project_id=$1`,
      [w.projectId],
    ),
  )
  const row = rows[0] as Record<string, unknown> | undefined
  assert.ok(row)
  return row
}

async function exerciseStaticReviewUpgrade(migration: string) {
  const legacy = await designing()
  const original = await drafted(legacy.w, legacy.at)
  const legacyCandidate = await submitCandidate(legacy.w, legacy.at, original)
  assert.equal(legacyCandidate.json.outcome, 'reviewing', legacyCandidate.text)
  await owner((c) =>
    c.query("UPDATE sophia.runtime_instances SET state='revoked',revoked_at=now() WHERE project_id=$1", [
      legacy.w.projectId,
    ]),
  )
  await dispatchDue()
  const legacyBefore = await nativeReviewState(legacy.w)

  const stopped = await pendingStaticReview()
  await owner((c) =>
    c.query('UPDATE sophia.native_static_design_grants SET egress_revoked_at=now() WHERE id=$1', [
      stopped.receipt.resource.grantId,
    ]),
  )
  await dispatchDue()
  const stoppedBefore = await nativeReviewState(stopped.w)
  const live = await pendingStaticReview()
  const liveBefore = await nativeReviewState(live.w)

  await owner(async (c) => c.query(await readFile(migration, 'utf8')))
  const recovered = await nativeReviewState(stopped.w)
  const liveAfter = await nativeReviewState(live.w)
  const legacyAfter = await nativeReviewState(legacy.w)
  const replay = await owner((c) =>
    c.query<{ applied: boolean }>('SELECT sophia.close_denied_native_static_review($1,$2) AS applied', [
      stopped.w.projectId,
      stoppedBefore.reviewId,
    ]),
  )
  const receiptAfter = await member(`${stopped.path}/${stopped.receipt.id}`)
  const { at } = await sent(live.w, 'create', STATIC_REVIEWER.id)
  await inspectAll(live.w, at, live.captures)
  const continued = await live.w.runtime('/v1/runtime/review/submit', {
    ...at,
    callId: 'upgrade-live-review',
    result: { verdict: 'pass', findings: [], seen: seenBy(at, 'review') },
  })
  return {
    before: stoppedBefore,
    recovered,
    liveBefore,
    liveAfter,
    legacyBefore,
    legacyAfter,
    replay: replay.rows[0]?.applied,
    keptReceipt: receiptAfter.text === stopped.start.text,
    continued: continued.json.decision?.outcome as string | undefined,
  }
}

describe('M3 denied independent review launch', () => {
  it('repairs an already denied 0152 review during upgrade without touching live or legacy reviews', () => {
    const evidence = reviewUpgrade
    assert.deepEqual(
      [
        evidence.before.design,
        evidence.before.candidate,
        evidence.before.reviewJob,
        evidence.before.delivery,
        evidence.before.sent,
      ],
      ['reviewing', 'reviewing', 'cancelled', 'denied', false],
    )
    assert.deepEqual(
      [
        evidence.recovered.design,
        evidence.recovered.candidate,
        evidence.recovered.reviewJob,
        evidence.recovered.verdict,
        evidence.recovered.sent,
      ],
      ['failed', 'failed', 'cancelled', 'blocked', false],
    )
    assert.equal(evidence.recovered.spent, evidence.before.spent)
    assert.equal(evidence.replay, false)
    assert.equal(evidence.keptReceipt, true)
    assert.equal(evidence.liveBefore.reviewJob, 'pending')
    assert.deepEqual(evidence.liveAfter, evidence.liveBefore)
    assert.equal(evidence.continued, 'published')
    assert.equal(evidence.legacyBefore.reviewJob, 'cancelled')
    assert.equal(evidence.legacyBefore.design, 'reviewing')
    assert.deepEqual(evidence.legacyAfter, evidence.legacyBefore)
  })

  it('still publishes when the qualified independent reviewer actually inspects and passes the candidate', async () => {
    const { w, captures } = await pendingStaticReview()
    const { at } = await sent(w, 'create', STATIC_REVIEWER.id)
    await inspectAll(w, at, captures)
    const accepted = await w.runtime('/v1/runtime/review/submit', {
      ...at,
      callId: 'native-review-passed',
      result: { verdict: 'pass', findings: [], seen: seenBy(at, 'review') },
    })
    assert.equal(accepted.status, 200, accepted.text)
    assert.equal(accepted.json.decision?.outcome, 'published', accepted.text)
  })

  const reasons = ['egress', 'new Brief', 'runtime rotation'] as const
  for (const reason of reasons)
    it(`settles the parent and candidate after ${reason} denies the review create`, async () => {
      const { w, path, start, receipt, research } = await pendingStaticReview()
      if (reason === 'egress') {
        await owner((c) =>
          c.query('UPDATE sophia.native_static_design_grants SET egress_revoked_at=now() WHERE id=$1', [
            receipt.resource.grantId,
          ]),
        )
      } else if (reason === 'new Brief') {
        await acceptStaticBrief(w, 'A different accepted Brief changes the fictional workflow.')
      } else {
        await registerRuntime(db.ownerUrl, { projectId: w.projectId, admin: A })
        const claims = await claimRuntimeOutbox(worker, 'native-review-rotated-instance', 50)
        const claim = claims.find((row) => row.project_id === w.projectId && row.destination === 'native.create')
        assert.ok(claim?.lease_token)
        await assert.rejects(dispatchRuntimeOutbox(worker, w.projectId, claim.id, randomUUID()), {
          code: 'invalid_state',
        })
        assert.deepEqual(await dispatchRuntimeOutbox(worker, w.projectId, claim.id, claim.lease_token), {
          result: 'denied',
          reason: 'the admitted native reviewer runtime changed',
        })
      }
      await dispatchDue()
      await dispatchDue()
      const { reviewId: _reviewId, ...row } = await nativeReviewState(w)
      assert.match(String(row.summary), /independent review was not started/i, JSON.stringify(row))
      assert.deepEqual(
        { ...row, summary: undefined },
        {
          design: 'failed',
          candidate: 'failed',
          verdict: 'blocked',
          reviewCall: null,
          reviewJob: 'cancelled',
          delivery: 'denied',
          goal: 'completed',
          spent: '0.010000',
          sent: false,
          summary: undefined,
        },
      )
      const versions = await member(`/api/v1/artifacts/${research.artifactId}/versions`)
      assert.equal(versions.status, 200, versions.text)
      const retained = parseArtifactVersionList(versions.json)
      assert.equal(retained.length, 1)
      assert.equal(
        (retained[0]?.renditions ?? []).some((x) => x.format === 'html'),
        false,
      )
      assert.equal((await member(`${path}/${receipt.id}`)).text, start.text)
    })
})

async function queueStaticCandidate(w: World) {
  const { at: design } = await sent(w, 'create', STATIC_DESIGNER.id)
  const d = await drafted(w, design, { perSection: 2 })
  const candidate = await submitCandidate(w, design, d)
  assert.equal(candidate.status, 200, candidate.text)
  assert.equal(candidate.json.outcome, 'reviewing', candidate.text)
  return d
}

async function inspectStaticCandidate(w: World, d: Awaited<ReturnType<typeof queueStaticCandidate>>) {
  const { at: review } = await sent(w, 'create', STATIC_REVIEWER.id)
  assert.ok(d.shots)
  await inspectAll(w, review, d.shots.names)
  return review
}

const passStaticReview = (w: World, review: Awaited<ReturnType<typeof inspectStaticCandidate>>) =>
  w.runtime('/v1/runtime/review/submit', {
    ...review,
    callId: 'pass-static-revision',
    result: { verdict: 'pass', findings: [], seen: seenBy(review, 'review') },
  })

async function independentlyReviewStaticDesign(w: World) {
  const d = await queueStaticCandidate(w)
  const review = await inspectStaticCandidate(w, d)
  const pass = await passStaticReview(w, review)
  assert.equal(pass.status, 200, pass.text)
  assert.equal(pass.json.decision?.outcome, 'published', pass.text)
  return { versionId: String(pass.json.decision.versionId), sections: d.sections }
}

async function listedReport(artifactId: string) {
  const response = await member('/api/v1/knowledge/reports?project=all')
  assert.equal(response.status, 200, response.text)
  const report = parseReportList(response.json).reports.find((entry) => entry.artifactId === artifactId)
  assert.ok(report)
  return report
}

const editStaticReportSummary = async (artifactId: string, expectedRevision: number, summary: string) =>
  call(`/api/v1/artifacts/${artifactId}/summary`, {
    method: 'PATCH',
    bearer: await token(E),
    body: { expectedRevision, summary },
  })

async function waitForReportRoutineLock(routine: string) {
  for (let looked = 0; ; looked += 1) {
    const { rows } = await owner((c) =>
      c.query<{ waiting: boolean }>(
        `SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
       AND wait_event_type='Lock' AND query LIKE $1) AS waiting`,
        [`SELECT sophia.${routine}(%`],
      ),
    )
    if (rows[0]?.waiting) return
    assert.ok(looked < 500, `${routine} waiting for its artifact lock`)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

async function finishStaticReviewAlongsideEdit(
  w: World,
  r: Awaited<ReturnType<typeof inspectStaticCandidate>>,
  priorReport: Awaited<ReturnType<typeof listedReport>>,
  summary: string,
) {
  return owner(async (holder) => {
    await holder.query('BEGIN')
    await holder.query('SELECT 1 FROM sophia.artifacts WHERE (project_id,id)=($1,$2) FOR UPDATE', [
      w.projectId,
      priorReport.artifactId,
    ])
    const edit = editStaticReportSummary(priorReport.artifactId, priorReport.summaryRevision, summary)
    let publish: ReturnType<typeof passStaticReview> | undefined
    try {
      await waitForReportRoutineLock('edit_report_summary')
      publish = passStaticReview(w, r)
      await waitForReportRoutineLock('runtime_review_submit')
    } finally {
      await holder.query('COMMIT')
      await Promise.allSettled([edit, publish])
    }
    assert.ok(publish)
    return { edited: await edit, published: await publish }
  })
}

async function versionHistory(artifactId: string) {
  const versions = await member(`/api/v1/artifacts/${artifactId}/versions`)
  assert.equal(versions.status, 200, versions.text)
  return parseArtifactVersionList(versions.json)
}

async function publishedNativeB1(w: World) {
  const brief = await acceptStaticBrief(w, B1_BRIEF)
  const path = nativePath(w)
  const preflight = parseNativeStaticDesignPreflight((await member(`${path}/preflight`)).json)
  assert.equal(preflight.state, 'ready')
  const admitted = await member(path, {
    briefRevision: brief.revision,
    decisionId: brief.decisionId,
    grantId: preflight.resource.grantId,
    termsId: preflight.termsId,
  })
  assert.equal(admitted.status, 202, admitted.text)
  const receipt = parseNativeStaticDesignReceipt(admitted.json)
  const { artifactId } = await produceStaticResearch(w, brief.sourceId)
  const reviewed = await independentlyReviewStaticDesign(w)
  const artifact = (await versionHistory(artifactId)).find((candidate) => candidate.id === reviewed.versionId)
  const html = artifact?.renditions?.find((rendition) => rendition.format === 'html')
  const sectionId = reviewed.sections.find((id) => id === 's2')
  assert.ok(artifact && sectionId && html)
  const target: NativeStaticDesignFeedbackAddress = {
    artifactId,
    versionId: artifact.id,
    sourceDigest: receipt.sourceDigest,
    sourceSha256: artifact.sourceHash,
    renditionSourceId: html.sourceId,
    renditionSha256: html.sha256,
    sectionId,
  }
  return { receipt, target, root: `${path}/${receipt.id}` }
}

async function quotedNativeB2(
  w: World,
  b1: Awaited<ReturnType<typeof publishedNativeB1>>,
  feedbackId: string,
  supporting?: string[],
) {
  const brief = await acceptStaticBrief(w, B2_BRIEF, supporting)
  const quoteBody = { feedbackId, briefRevision: brief.revision, decisionId: brief.decisionId }
  const available = await member(`${b1.root}/revision-preflight`, quoteBody)
  assert.equal(available.status, 200, available.text)
  const quote = parseNativeStaticDesignRevisionPreflight(available.json)
  assert.equal(quote.state, 'ready')
  return { brief, quote, request: { ...quoteBody, grantId: quote.resource.grantId, termsId: quote.termsId } }
}

describe('M3 same-artifact native B2 revision', () => {
  it('keeps checked B1 and its addressed feedback while staging the amendment, then publishes reviewed B2 on the same lineage', async () => {
    const w = await nativeStaticFixture()
    const b1 = await publishedNativeB1(w)
    const b1Report = await listedReport(b1.target.artifactId)
    assert.equal(b1Report.summary, B1_SUMMARY)
    assert.equal(b1Report.summaryAuthorId, null)
    assert.equal(b1Report.currentVersionId, b1.target.versionId)
    const oldHtml = await member(`/api/v1/sources/${b1.target.renditionSourceId}/content`)
    assert.equal(oldHtml.status, 200, oldHtml.text)
    const feedbackBody = {
      target: b1.target,
      text: 'Change only the vessel response and the downstream handover condition.',
    }
    const bad = await member(`${b1.root}/feedback`, { ...feedbackBody, target: { ...b1.target, sectionId: 'unknown' } })
    assert.equal(bad.status, 409, bad.text)
    const spoof = await member(`${b1.root}/feedback`, {
      ...feedbackBody,
      target: { ...b1.target, renditionSha256: '0'.repeat(64) },
    })
    assert.equal(spoof.status, 409, spoof.text)
    assert.equal((await member(`${b1.root}/feedback`, feedbackBody, randomUUID(), E)).status, 422)
    const kept = await member(`${b1.root}/feedback`, feedbackBody, 'keep-b1')
    assert.equal(kept.status, 202, kept.text)
    assert.equal((await member(`${b1.root}/feedback`, feedbackBody, 'keep-b1')).text, kept.text)
    const feedback = parseNativeStaticDesignFeedback(kept.json)
    assert.equal(feedback.target.versionId, b1.target.versionId)
    const { brief, quote, request } = await quotedNativeB2(w, b1, feedback.id)
    assert.deepEqual(quote.target, feedback.target)
    const stale = await member(`${b1.root}/revisions`, { ...request, termsId: 'a'.repeat(64) })
    assert.deepEqual([stale.status, stale.json.code], [409, 'native_design_terms_changed'])
    const [first, repeated] = await Promise.all([
      member(`${b1.root}/revisions`, request, 'revise-b2'),
      member(`${b1.root}/revisions`, request, 'revise-b2'),
    ])
    assert.equal(first.status, 202, first.text)
    assert.equal(repeated.text, first.text)
    const revision = parseNativeStaticDesignRevisionReceipt(first.json)
    assert.notEqual(revision.taskId, b1.receipt.taskId)
    assert.deepEqual(revision.target, feedback.target)
    assert.deepEqual(revision.resource, quote.resource)
    assert.deepEqual(revision.brief, quote.brief)
    const allocation = await owner((c) =>
      c.query<{ count: number }>(
        `SELECT count(DISTINCT allowance_id)::int AS count FROM sophia.native_static_design_requests WHERE project_id=$1`,
        [w.projectId],
      ),
    )
    assert.equal(allocation.rows[0]?.count, 2)
    const staged = await produceStaticResearch(w, brief.sourceId, true)
    assert.equal(staged.artifactId, b1.target.artifactId)
    assert.deepEqual(await listedReport(b1.target.artifactId), b1Report)
    assert.equal((await versionHistory(b1.target.artifactId))[0]?.id, b1.target.versionId)
    const b2 = await independentlyReviewStaticDesign(w)
    const [current, original] = await versionHistory(b1.target.artifactId)
    assert.ok(current && original)
    assert.equal(current.id, b2.versionId)
    const b2Report = await listedReport(b1.target.artifactId)
    assert.equal(b2Report.currentVersionId, b2.versionId)
    assert.equal(b2Report.summary, B2_SUMMARY)
    assert.equal(b2Report.summaryAuthorId, null)
    assert.equal(b2Report.summaryRevision, b1Report.summaryRevision + 1)
    assert.ok(Date.parse(String(b2Report.summaryUpdatedAt)) >= Date.parse(String(b1Report.summaryUpdatedAt)))
    assert.equal(current.parentId, b1.target.versionId)
    assert.equal(current.versionNumber, (original.versionNumber ?? 0) + 1)
    assert.notEqual(current.sourceHash, b1.target.sourceSha256)
    const b2Html = current.renditions?.find((rendition) => rendition.format === 'html')
    assert.equal(b2Html?.reviewState, 'reviewed')
    const revisedHtml = await member(`/api/v1/sources/${b2Html.sourceId}/content`)
    assert.equal(revisedHtml.status, 200, revisedHtml.text)
    assert.match(revisedHtml.text, /Only the chief engineer can submit the explanation/)
    assert.match(revisedHtml.text, /Shore assignment requires nonblank text/)
    const { rows: proof } = await owner((c) =>
      c.query<{ cited: boolean; approved: boolean; frozen: string }>(
        `SELECT EXISTS(SELECT 1 FROM sophia.source_dependencies s WHERE (s.project_id,s.derived_source_id,s.source_id)=($1,$2,$3)) AS cited,
         r.grant_id=$4 AND r.runtime_id=$5 AND r.cap_usd=$6 AS approved,r.frozen_sources::text AS frozen
       FROM sophia.native_static_design_requests r WHERE (r.project_id,r.id)=($1,$7)`,
        [
          w.projectId,
          current.sourceId,
          brief.sourceId,
          quote.resource.grantId,
          w.runtimeId,
          quote.resource.capUsd,
          revision.id,
        ],
      ),
    )
    const joined = proof[0]
    assert.ok(joined?.cited && joined.approved)
    assert.deepEqual(JSON.parse(joined.frozen), [{ sourceId: brief.sourceId, sha256: brief.sha256 }])
    assert.equal(sha(joined.frozen), revision.sourceDigest)
    assert.equal(original.id, b1.target.versionId)
    assert.equal((await member(`/api/v1/sources/${b1.target.renditionSourceId}/content`)).text, oldHtml.text)
    assert.equal(
      original.renditions?.find((rendition) => rendition.format === 'html')?.sha256,
      b1.target.renditionSha256,
    )
    assert.equal((await member(`${b1.root}/revisions/${revision.id}`)).text, first.text)
    assert.equal((await member(`${b1.root}/revisions`, request, 'revise-b2')).text, first.text)
    assert.deepEqual(parseNativeStaticDesignFeedbackList((await member(`${b1.root}/feedback`)).json), [feedback])
    const retainedFeedback = await member(`${b1.root}/feedback`, {
      ...feedbackBody,
      text: 'This feedback remains on B1.',
    })
    assert.equal(retainedFeedback.status, 202, retainedFeedback.text)
    assert.equal(parseNativeStaticDesignFeedback(retainedFeedback.json).target.versionId, b1.target.versionId)
    assert.equal((await member(`${b1.root}/revisions`, request)).status, 409)
  })

  it('commits newly withdrawn Brief evidence without re-admitting the revision or moving B1', async () => {
    const w = await nativeStaticFixture()
    const b1 = await publishedNativeB1(w)
    const kept = await member(`${b1.root}/feedback`, { target: b1.target, text: 'Please change the vessel handover.' })
    const feedback = parseNativeStaticDesignFeedback(kept.json)
    const mission = `/api/v1/projects/${w.projectId}/mission`
    const note = await member(`${mission}/entries`, {
      kind: 'blocker',
      epistemic: 'reported',
      text: 'Fictional support for a chief engineer explanation.',
    })
    assert.equal(note.status, 202, note.text)
    const { entryId } = note.json as MissionReceipt
    assert.ok(entryId)
    const { request } = await quotedNativeB2(w, b1, feedback.id, [entryId])
    const first = await member(`${b1.root}/revisions`, request, 'before-correction')
    assert.equal(first.status, 202, first.text)
    const revision = parseNativeStaticDesignRevisionReceipt(first.json)
    const withdrawal = `${mission}/entries/${entryId}/withdrawal`
    const preview = await member(withdrawal)
    assert.equal(preview.status, 200, preview.text)
    const shown = preview.json as MissionWithdrawalPreview
    const gone = await member(withdrawal, {
      previewToken: shown.previewToken,
      expectedAffected: {
        entryIds: shown.entries.map(({ id }) => id),
        decisions: shown.decisions.map((decision) => ({ id: decision.id, revision: decision.revision })),
      },
    })
    assert.equal(gone.status, 202, gone.text)
    const fresh = await member(`${b1.root}/revisions`, request)
    assert.deepEqual([fresh.status, fresh.json.code], [409, 'native_design_terms_changed'])
    await dispatchDue()
    const events = await owner((c) =>
      c.query(
        `SELECT o.state, EXISTS(SELECT 1 FROM sophia.runtime_commands d WHERE (d.project_id,d.outbox_id)=(o.project_id,o.id)) AS sent
       FROM sophia.outbox o JOIN sophia.jobs j ON (j.project_id,j.command_id)=(o.project_id,o.command_id)
       WHERE (j.project_id,j.id)=($1,$2)`,
        [w.projectId, revision.taskId],
      ),
    )
    assert.ok(events.rows.length === 1 && events.rows[0]?.sent === false, JSON.stringify(events.rows))
    const jobs = await owner((c) =>
      c.query<{ count: number }>(`SELECT count(*)::int AS count FROM sophia.research_tasks WHERE project_id=$1`, [
        w.projectId,
      ]),
    )
    assert.equal(jobs.rows[0]?.count, 2)
    assert.equal((await versionHistory(b1.target.artifactId))[0]?.id, b1.target.versionId)
    assert.equal((await member(`${b1.root}/revisions/${revision.id}`)).status, 422)
    assert.deepEqual(parseNativeStaticDesignFeedbackList((await member(`${b1.root}/feedback`)).json), [feedback])
  })

  it('keeps B1 stable if the B2 designer blocks after the new source was staged', async () => {
    const w = await nativeStaticFixture()
    const b1 = await publishedNativeB1(w)
    const kept = await member(`${b1.root}/feedback`, { target: b1.target, text: 'Change the vessel response first.' })
    const feedback = parseNativeStaticDesignFeedback(kept.json)
    const { brief, request } = await quotedNativeB2(w, b1, feedback.id)
    const start = await member(`${b1.root}/revisions`, request, 'blocked-b2')
    assert.equal(start.status, 202, start.text)
    await produceStaticResearch(w, brief.sourceId, true)
    const { at } = await sent(w, 'create', STATIC_DESIGNER.id)
    const blocked = await w.runtime('/v1/runtime/design/submit', {
      ...at,
      callId: 'blocked-b2',
      blocker: { reason: 'The synthetic capture was unavailable.' },
    })
    assert.equal(blocked.status, 200, blocked.text)
    assert.equal(blocked.json.outcome, 'blocked', blocked.text)
    assert.equal((await versionHistory(b1.target.artifactId))[0]?.id, b1.target.versionId)
    assert.equal((await member(`${b1.root}/revisions`, request, 'blocked-b2')).text, start.text)
    assert.deepEqual(parseNativeStaticDesignFeedbackList((await member(`${b1.root}/feedback`)).json), [feedback])
  })

  it('settles an admitted B2 review refused before launch while the checked B1 and feedback stay available', async () => {
    const w = await nativeStaticFixture()
    const b1 = await publishedNativeB1(w)
    const b1Report = await listedReport(b1.target.artifactId)
    const kept = await member(`${b1.root}/feedback`, {
      target: b1.target,
      text: 'Update the vessel evidence required for handover.',
    })
    assert.equal(kept.status, 202, kept.text)
    const feedback = parseNativeStaticDesignFeedback(kept.json)
    const { brief, request } = await quotedNativeB2(w, b1, feedback.id)
    const accepted = await member(`${b1.root}/revisions`, request, 'review-b2-stopped')
    assert.equal(accepted.status, 202, accepted.text)
    const revision = parseNativeStaticDesignRevisionReceipt(accepted.json)
    await produceStaticResearch(w, brief.sourceId, true)
    await queueStaticCandidate(w)
    await owner((c) =>
      c.query('UPDATE sophia.native_static_design_grants SET egress_revoked_at=now() WHERE id=$1', [
        revision.resource.grantId,
      ]),
    )
    await dispatchDue()
    const { rows } = await owner((c) =>
      c.query(
        `SELECT d.state AS design,c.state AS candidate,r.verdict,o.state AS delivery,
         EXISTS(SELECT 1 FROM sophia.runtime_commands cmd WHERE (cmd.project_id,cmd.outbox_id)=(o.project_id,o.id)) AS sent
       FROM sophia.design_tasks d JOIN sophia.design_reviews r ON (r.project_id,r.design_job_id)=(d.project_id,d.job_id)
       JOIN sophia.design_candidates c ON (c.project_id,c.id)=(r.project_id,r.candidate_id)
       JOIN sophia.jobs j ON (j.project_id,j.id)=(r.project_id,r.job_id)
       JOIN sophia.outbox o ON (o.project_id,o.command_id)=(j.project_id,j.command_id) AND o.destination='native.create'
       WHERE (d.project_id,d.research_job_id)=($1,$2)`,
        [w.projectId, revision.taskId],
      ),
    )
    assert.deepEqual(rows, [
      { design: 'failed', candidate: 'failed', verdict: 'blocked', delivery: 'denied', sent: false },
    ])
    assert.equal((await versionHistory(b1.target.artifactId))[0]?.id, b1.target.versionId)
    assert.deepEqual(await listedReport(b1.target.artifactId), b1Report)
    assert.equal((await member(`${b1.root}/revisions/${revision.id}`)).text, accepted.text)
    assert.deepEqual(parseNativeStaticDesignFeedbackList((await member(`${b1.root}/feedback`)).json), [feedback])
  })

  for (const timing of ['before staging', 'during publication'] as const) {
    it(`keeps a member-authored description saved ${timing} through successful B2 review`, async () => {
      const w = await nativeStaticFixture()
      const b1 = await publishedNativeB1(w)
      const report = await listedReport(b1.target.artifactId)
      const text = timing === 'before staging' ? B1_SUMMARY : 'Member note: see the chief engineer handover.'
      const beforeStage =
        timing === 'before staging'
          ? await editStaticReportSummary(report.artifactId, report.summaryRevision, text)
          : undefined
      const kept = await member(`${b1.root}/feedback`, { target: b1.target, text: 'Check the vessel condition.' })
      const feedback = parseNativeStaticDesignFeedback(kept.json)
      const { brief, request } = await quotedNativeB2(w, b1, feedback.id)
      const admitted = await member(`${b1.root}/revisions`, request)
      assert.equal(admitted.status, 202, admitted.text)
      await produceStaticResearch(w, brief.sourceId, true)
      const stagedReport = await listedReport(report.artifactId)
      const review = await inspectStaticCandidate(w, await queueStaticCandidate(w))
      const { edited, published: reviewResult } = beforeStage
        ? { edited: beforeStage, published: await passStaticReview(w, review) }
        : await finishStaticReviewAlongsideEdit(w, review, stagedReport, text)
      assert.equal(edited.status, 200, edited.text)
      assert.equal(reviewResult.status, 200, reviewResult.text)
      assert.equal(reviewResult.json.decision?.outcome, 'published', reviewResult.text)
      const handEdit = parseReportSummary(edited.json)
      if (beforeStage) assert.equal(stagedReport.summaryAuthorId, E)
      const current = await listedReport(report.artifactId)
      assert.equal(current.currentVersionId, reviewResult.json.decision.versionId)
      assert.equal(current.summary, text)
      assert.equal(current.summaryAuthorId, E)
      assert.equal(current.summaryRevision, handEdit.summaryRevision)
      assert.equal(Date.parse(current.summaryUpdatedAt ?? ''), Date.parse(handEdit.summaryUpdatedAt ?? ''))
      assert.deepEqual(parseNativeStaticDesignFeedbackList((await member(`${b1.root}/feedback`)).json), [feedback])
    })
  }

  it('keeps B1 report-list metadata and feedback after the independent B2 reviewer blocks publication', async () => {
    const w = await nativeStaticFixture()
    const b1 = await publishedNativeB1(w)
    const report = await listedReport(b1.target.artifactId)
    const kept = await member(`${b1.root}/feedback`, { target: b1.target, text: 'Check the proposed workflow.' })
    const feedback = parseNativeStaticDesignFeedback(kept.json)
    const { brief, request } = await quotedNativeB2(w, b1, feedback.id)
    const admitted = await member(`${b1.root}/revisions`, request)
    assert.equal(admitted.status, 202, admitted.text)
    await produceStaticResearch(w, brief.sourceId, true)
    const review = await inspectStaticCandidate(w, await queueStaticCandidate(w))
    const rejected = await w.runtime('/v1/runtime/review/submit', {
      ...review,
      callId: 'blocked-b2-review',
      blocker: { reason: 'Cannot verify the proposed handover evidence.' },
    })
    assert.equal(rejected.status, 200, rejected.text)
    assert.equal(rejected.json.verdict, 'blocked', rejected.text)
    assert.equal(rejected.json.decision?.outcome, 'ignored', rejected.text)
    assert.deepEqual(await listedReport(report.artifactId), report)
    assert.deepEqual(parseNativeStaticDesignFeedbackList((await member(`${b1.root}/feedback`)).json), [feedback])
  })
})
