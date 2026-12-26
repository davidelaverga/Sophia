import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { createServer, request as forwardHttp } from 'node:http'
import { createServer as createPreviewServer } from 'node:https'
import { join } from 'node:path'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { after, before, describe, it, type TestContext } from 'node:test'
import type { StreamChunk } from '@deepseek-ai/dsh-llm'
import type { FastifyInstance } from 'fastify'
import { SignJWT } from 'jose'
import {
  parseManagedExploreFeedback,
  parseManagedExploreFeedbackPreviewPermit,
  parseSnapshot,
} from '@sophia/contracts/validate'
import type pg from 'pg'
import type {
  ConversationMessageSent,
  ConversationStarted,
  InteractiveWorkQuestion,
  ManagedExploreApproval,
  ManagedExploreApprovalRequest,
  FounderBuildExport,
  FounderBuildTransferFileRole,
  FounderBuildTransferReceipt,
  FounderBuildTransferReturn,
  FounderBuildTransferStatus,
  ManagedExplorePrecisionDraft,
  ManagedExplorePrecisionQuestionPreflight,
  ManagedExplorePrecisionQuestionPreflightRequest,
  ManagedExplorePrecisionReceipt,
  ManagedExplorePrecisionSelection,
  ManagedExplorePrecisionSourcePackage,
  ManagedExplorePreviewPermit,
  ManagedExploreSourcePackageContent,
  NativeInteractiveExploreSession,
  NativeInteractiveExploreSourcePackage,
  NativeInteractiveProgress,
  NativeInteractiveResultReceipt,
  NativeInteractiveResultRequest,
  NativeInteractiveRevisionResultRequest,
  NativeInteractiveRevisionResultReceipt,
  NativeInteractiveRevisionExploreSourcePackage,
  Snapshot,
  MissionContext,
  MissionReceipt,
  MissionWithdrawalPreview,
  NativeInteractiveContextReply,
  NativeInteractivePreflight,
  NativeInteractiveReceipt,
  NativeInteractiveRevisionPreflight,
  NativeInteractiveRevisionPreflightRequest,
  NativeInteractiveRevisionQuote,
  NativeInteractiveRevisionReceipt,
  NativeInteractiveRevisionStartRequest,
  NativeInteractiveSettlementRequest,
  NativeInteractiveStart,
  ResearchReservation,
  ResearchReserveRequest,
  ResearchSettlement,
  ResearchSourcePage,
  RuntimeCommand,
} from '@sophia/contracts'
import { canonicalJson } from '@sophia/coordination'
import {
  admitResearchTask,
  claimRuntimeOutbox,
  contributionWrite,
  createPool,
  dispatchRuntimeOutbox,
  markManagedExplorePreviewServed,
  withActor,
} from '@sophia/persistence'
import { createTestDatabase, registerRuntime, seedProject, type TestDatabase } from '@sophia/test-support'
import { dispatchOnce } from '@sophia/worker'
import type { NativeSourcedExploreResultRequest } from '../../../packages/persistence/src/native-interactive.ts'
import type { SourcedExplorePair } from '../../../packages/persistence/src/sourced-explore-pair.ts'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'
import { exerciseFullVerifier } from './fixtures/finch-explore-source/founder-full-verifier-checks.ts'
import {
  createVerifierCheckout,
  prepareVerifierGitFixture,
} from './fixtures/finch-explore-source/full-verifier-checkout.ts'
import { createVerifierServing } from './fixtures/finch-explore-source/full-verifier-serving.ts'
import { managedExplorePreviewReader } from './routes/managed-explore.ts'
import { createPrototypePreviewContentHandler, previewRequestHeaders } from './routes/prototype-preview-content.ts'
import { composePersonalLlm } from './companion-dsh.ts'
import { withStockServer } from './stock-server.testing.ts'
import {
  validateNativeInteractiveContextReply,
  validateRuntimeCommand,
} from '../../../packages/dsh-bundle/src/runtime-wire.generated.ts'

interface InteractiveMeteringModule {
  meterInteractiveCall: (call: {
    attemptId: string
    nativeSessionId: string
    provider: string
    amountUsd: number
    signal: AbortSignal
    transport: {
      interactiveReserve(body: ResearchReserveRequest): Promise<ResearchReservation>
      interactiveSettle(body: NativeInteractiveSettlementRequest): Promise<ResearchSettlement>
    }
    next(): AsyncIterable<StreamChunk>
    refuse(reason: string): AsyncIterable<StreamChunk>
    reportUncertainFailure(reservationId: string): void
  }) => AsyncIterable<StreamChunk>
}

interface BundleTransportModule {
  TransportError: new (message: string, status: number) => Error
}

const admin = randomUUID()
const author = randomUUID()
const unrelated = randomUUID()
const issuer = 'https://synthetic-finch.invalid/auth/v1'
const secret = 'fixture-native-interactive-signing-secret'
const studioOrigin = 'https://finch-studio.invalid'
const previewOrigin = 'https://finch-content.invalid'
const sha = (value: string) => createHash('sha256').update(value, 'utf8').digest('hex')
const digest = (value: string) => 'sha256:' + sha(value)
const role = 'sophia-native-interactive-v1'
const route = 'native-interactive-v1'
const provider = 'fixture-interactive-local'
const model = 'fixture-no-egress'
const bundle = '@sophia/dsh-bundle@0.1.0'
const dshVersion = '0.2.0-rc.2'
const closure = sha('synthetic installation')
const preset = digest('synthetic identity-only preset')
const egress = digest('synthetic model only')
const sandbox = digest('fixture isolated cwd')
const routeDigest = digest(
  JSON.stringify(['sophia.native-interactive-route.v1', route, provider, model, null, 1024, 1, 0, 0, 2]),
)
const toolDigest = digest('sophia.native-interactive-inputs.v1\ninteractive_read_input')
const resultToolDigest = digest(
  'sophia.native-interactive-inputs.v1\ninteractive_read_input\ninteractive_submit_finch_b1',
)
const installationFingerprint = (tools: string) =>
  digest(
    [
      'sophia.native-interactive-profile.v1',
      preset,
      closure,
      routeDigest,
      tools,
      egress,
      sandbox,
      provider,
      model,
    ].join('\n'),
  )
const fingerprint = installationFingerprint(toolDigest)
const childRole = 'sophia-native-interactive-revision-v1'
const childRoute = 'native-interactive-revision-v1'
const childTools = digest(
  'sophia.native-interactive-revision-inputs.v1\ninteractive_read_input\ninteractive_submit_finch_b2',
)
const childRouteDigest = digest(
  JSON.stringify(['sophia.native-interactive-route.v1', childRoute, provider, model, null, 1024, 1, 0, 0, 2]),
)
const childFingerprint = digest(
  [
    'sophia.native-interactive-revision-profile.v1',
    preset,
    closure,
    childRouteDigest,
    childTools,
    egress,
    sandbox,
    provider,
    model,
  ].join('\n'),
)

let db: TestDatabase
let owner: pg.Pool
let worker: pg.Pool
let pool: pg.Pool
let app: FastifyInstance
let paused: FastifyInstance
let childAdmission: FastifyInstance
let baseUrl: string

function signedActor(actor: string) {
  return new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setSubject(actor)
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(secret))
}

async function request(
  url: string,
  opts: { actor?: string; payload?: object; key?: string; server?: FastifyInstance; accept?: string } = {},
) {
  const jwt = await signedActor(opts.actor ?? author)
  return (opts.server ?? app).inject({
    method: opts.payload ? 'POST' : 'GET',
    url,
    headers: {
      authorization: `Bearer ${jwt}`,
      'idempotency-key': opts.key ?? randomUUID(),
      ...(opts.accept ? { accept: opts.accept } : {}),
    },
    ...(opts.payload ? { payload: opts.payload } : {}),
  })
}

async function mutation(path: string, payload: object) {
  const res = await request(path, { actor: admin, payload })
  assert.equal(res.statusCode, 202, res.body)
  return res.json<MissionReceipt>()
}

async function accepted(mission: string, statement: string, supportingEntryIds: string[] = []) {
  const proposal = await mutation(`${mission}/proposals`, { kind: 'mission', statement, supportingEntryIds })
  assert.ok(proposal.decisionId && proposal.decisionRevision)
  const decision = await mutation(`${mission}/proposals/${proposal.decisionId}/decision`, {
    decision: 'accept',
    expectedRevision: proposal.decisionRevision,
  })
  assert.ok(decision.decisionRevision)
  const current = await request(mission)
  assert.equal(current.statusCode, 200, current.body)
  const value = current.json<MissionContext>().mission
  assert.ok(value)
  return {
    missionRevision: value.revision,
    decisionRevision: decision.decisionRevision,
    decisionId: value.decisionId,
    sourceId: value.sourceId,
    sha256: value.sha256,
  }
}

async function runtimeFixture(
  projectId: string,
  ownerUrl = db.ownerUrl,
  server?: FastifyInstance,
  runtimeUnitId?: string,
) {
  const runtime = await registerRuntime(ownerUrl, { projectId, admin, ...(runtimeUnitId ? { runtimeUnitId } : {}) })
  let lease = ''
  const call = (path: string, payload?: object) =>
    (server ?? app).inject({
      method: payload ? 'POST' : 'GET',
      url: `/v1/runtime/${path}`,
      headers: {
        authorization: `Bearer ${runtime.token}`,
        'x-sophia-runtime-unit': runtime.runtimeUnitId,
        'x-sophia-bridge-instance': lease,
        'x-sophia-bridge-protocol': '1',
      },
      ...(payload ? { payload } : {}),
    })
  async function hello(presetDigest = fingerprint, roleId = role, routeId = route) {
    lease = randomUUID()
    const res = await call('hello', {
      roles: [{ id: roleId, route: routeId, presetDigest }],
      bundle,
      protocolVersion: 1,
      dshVersion,
    })
    assert.equal(res.statusCode, 200, res.body)
    const ready = await call('ready', { state: 'ready', reason: null, unrecovered: [] })
    assert.equal(ready.statusCode, 204, ready.body)
  }
  const resultTransport = async (target = baseUrl) => {
    const dist = new URL('../../../packages/dsh-bundle/dist/transport.js', import.meta.url)
    const { ServiceTransport } = (await import(dist.href)) as {
      ServiceTransport: new (options: {
        baseUrl: string
        token: string
        runtimeUnitId: string
        bridgeInstanceId: string
      }) => {
        interactiveResult: (request: NativeInteractiveResultRequest) => Promise<NativeInteractiveResultReceipt>
        interactiveRevisionResult: (
          request: NativeInteractiveRevisionResultRequest,
        ) => Promise<NativeInteractiveRevisionResultReceipt>
      }
    }
    return new ServiceTransport({
      baseUrl: target,
      token: runtime.token,
      runtimeUnitId: runtime.runtimeUnitId,
      bridgeInstanceId: lease,
    })
  }
  return { ...runtime, call, hello, resultTransport, bridge: () => lease }
}

async function qualify(projectId: string, runtimeId: string, budgetId: string, cap = '0.400000', tools = toolDigest) {
  const id = randomUUID()
  const { rowCount } = await owner.query(
    `INSERT INTO sophia.native_interactive_grants(id,project_id,budget_id,actor_id,resource_id,resource_revision,
      runtime_id,runtime_unit_id,project_grant_revision,project_approval_ref,payer_label,cap_usd,provider,model,
      bundle,dsh_version,executor_digest,preset_digest,route_digest,sandbox_digest,egress_digest,tool_digest,
      install_evidence_ref,egress_evidence_ref,expires_at)
     SELECT $1,r.project_id,$2,$3,e.id,e.revision,r.id,r.runtime_unit_id,g.revision,g.approval_ref,'Synthetic Finch payer',
      $4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$16,'fixture:install:'||($1::uuid)::text,'fixture:egress:'||($1::uuid)::text,now()+interval '10 minutes'
     FROM sophia.runtime_instances r JOIN sophia.executor_resources e ON (e.project_id,e.id)=(r.project_id,r.resource_id)
     JOIN sophia.research_grants g ON g.project_id=r.project_id
     WHERE (r.project_id,r.id)=($14,$15)`,
    [
      id,
      budgetId,
      author,
      cap,
      provider,
      model,
      bundle,
      dshVersion,
      closure,
      preset,
      tools === childTools ? childRouteDigest : routeDigest,
      sandbox,
      egress,
      projectId,
      runtimeId,
      tools,
    ],
  )
  assert.equal(rowCount, 1)
  return id
}

async function fixture(extraBrief = '') {
  const { projectId } = await seedProject(db.ownerUrl, { admin, editors: [author] })
  const { projectId: otherProject } = await seedProject(db.ownerUrl, { admin, editors: [author] })
  const project = `/api/v1/projects/${projectId}`
  const mission = `${project}/mission`
  const path = `${project}/native-interactive-runs`
  const noteText = 'Fictional Finch evidence. The vessel acknowledges the event before the shore handoff. È già pronto.'
  const note = await mutation(`${mission}/entries`, { kind: 'blocker', epistemic: 'reported', text: noteText })
  assert.ok(note.entryId && note.sourceId)
  const brief = await accepted(
    mission,
    'Finch — design a weekly energy exception simulation for the vessel and shore.' + extraBrief,
    [note.entryId],
  )
  const {
    rows: [stored],
  } = await owner.query<{ body: string }>('SELECT body FROM sophia.source_texts WHERE (project_id,source_id)=($1,$2)', [
    projectId,
    brief.sourceId,
  ])
  assert.ok(stored)
  assert.equal(sha(stored.body), brief.sha256)
  const clone = await mutation(`${mission}/entries`, { kind: 'blocker', epistemic: 'reported', text: stored.body })
  assert.ok(clone.sourceId && clone.sourceId !== brief.sourceId)
  const runtime = await runtimeFixture(projectId)
  const otherRuntime = await runtimeFixture(otherProject)
  const budgetId = randomUUID()
  return {
    projectId,
    otherProject,
    mission,
    path,
    note,
    noteText,
    brief,
    stored: stored.body,
    clone,
    runtime,
    otherRuntime,
    budgetId,
  }
}

type Fixture = Awaited<ReturnType<typeof fixture>>
async function release(projectId: string, grantId: string, sourceId: string) {
  const { rowCount } = await owner.query(
    `INSERT INTO sophia.native_interactive_source_releases(project_id,grant_id,source_id,source_sha256,release_evidence_ref)
     SELECT project_id,$2,id,sha256,'fixture:release:'||gen_random_uuid()
     FROM sophia.source_objects WHERE (project_id,id)=($1,$3)`,
    [projectId, grantId, sourceId],
  )
  assert.equal(rowCount, 1)
}

async function releaseBrief(w: Fixture, grantId: string) {
  assert.ok(w.note.sourceId)
  await release(w.projectId, grantId, w.brief.sourceId)
  await release(w.projectId, grantId, w.note.sourceId)
}

async function fund(w: Fixture, cap = '0.600000', tools = toolDigest) {
  await owner.query(
    "SELECT sophia.set_research_grant($1,'enabled',5,20,'web-pilot-v1','approval:synthetic-interactive')",
    [w.projectId],
  )
  await owner.query(
    `INSERT INTO sophia.native_interactive_budgets(id,project_id,payer_ref,provider_budget_ref,hard_limit_evidence_ref,cap_usd)
     VALUES($1,$2,'fixture:finch-payer','fixture:budget:'||($1::uuid)::text,'fixture:hard-limit:'||($1::uuid)::text,$3)`,
    [w.budgetId, w.projectId, cap],
  )
  return qualify(w.projectId, w.runtime.runtimeId, w.budgetId, undefined, tools)
}

async function quote(w: Fixture) {
  const res = await request(`${w.path}/preflight`)
  assert.equal(res.statusCode, 200, res.body)
  return res.json<NativeInteractivePreflight>()
}
function confirmed(view: Extract<NativeInteractivePreflight, { state: 'ready' }>): NativeInteractiveStart {
  const { missionRevision, decisionRevision, decisionId } = view.brief
  return { missionRevision, decisionRevision, decisionId, grantId: view.resource.grantId, termsId: view.termsId }
}

const dispatch = () => dispatchOnce(worker, { workerId: 'native-interactive-disposable', batchSize: 50 })
const status = (res: { statusCode: number; body: string }, expected: number) =>
  assert.equal(res.statusCode, expected, res.body)

const finchFile = (name: string) =>
  readFile(new URL(`./fixtures/finch-explore-source/${name}.fixture`, import.meta.url), 'utf8')
const resultCommand = 'native-interactive/result'

type EvidenceField = 'behavior' | 'vectors'
type EvidenceFault = { field: EvidenceField; kind: 'omission' | 'conflict' | 'duplicate' | 'noncanonical' }

function finchPins(direction: string, behavior: string, vectors: string, fault?: EvidenceFault) {
  const pins = [
    'Finch B1 direction B ' + direction,
    'Finch B1 behavior SHA-256 ' + behavior,
    'Finch B1 vectors SHA-256 ' + vectors,
  ]
  if (!fault) return pins
  const prefix = 'Finch B1 ' + fault.field + ' SHA-256 '
  const expected = fault.field === 'behavior' ? behavior : vectors
  if (fault.kind === 'omission') return pins.filter((line) => !line.startsWith(prefix))
  if (fault.kind === 'duplicate') return [...pins, prefix + expected]
  const conflict = prefix + sha('different evidence')
  return [...pins, fault.kind === 'noncanonical' ? '\t' + conflict.toLowerCase() : conflict]
}

async function prepareFinch(options: { tools?: string; evidence?: EvidenceFault }) {
  const [behaviorContract, testVectors, b1] = await Promise.all([
    finchFile('behavior-contract.json'),
    finchFile('test-vectors.json'),
    finchFile('B1.html'),
  ])
  const directionId = randomUUID()
  const pins = finchPins(directionId, sha(behaviorContract), sha(testVectors), options.evidence)
  const w = await fixture('\n' + pins.join('\n'))
  await w.runtime.hello(installationFingerprint(options.tools ?? toolDigest))
  const grantId = await fund(w, undefined, options.tools)
  await releaseBrief(w, grantId)
  const view = await quote(w)
  assert.equal(view.state, 'ready')
  const payload = confirmed(view)
  const key = randomUUID()
  return { w, key, payload, grantId, behaviorContract, testVectors, b1, directionId, pins }
}

async function openFinch(options: { tools?: string; evidence?: EvidenceFault } = {}) {
  const prepared = await prepareFinch(options)
  const { w, key, payload } = prepared
  return dispatchFinch(prepared, await request(w.path, { payload, key }))
}

async function dispatchFinch(
  prepared: Awaited<ReturnType<typeof prepareFinch>>,
  admission: Awaited<ReturnType<typeof request>>,
) {
  const { w, key, payload, grantId, behaviorContract, testVectors, b1, directionId, pins } = prepared
  status(admission, 202)
  const run = admission.json<NativeInteractiveReceipt>()
  const progressPath = `${w.path}/${run.id}/progress`
  const progress = async () => {
    const response = await request(progressPath)
    status(response, 200)
    return response.json<NativeInteractiveProgress>()
  }
  assert.equal((await progress()).stage, 'queued')
  assert.equal((await dispatch()).outcomes.filter((o) => o.result === 'enqueued').length, 1)
  const batch = await w.runtime.call('commands?after=0&waitMs=0')
  status(batch, 200)
  const command = batch.json<{ commands: { command: RuntimeCommand }[] }>().commands[0]?.command
  assert.ok(command?.kind === 'create')
  const { attemptId, authorityEpoch } = command.binding
  const attempt = { attemptId, nativeSessionId: `sophia-${attemptId}` }
  const tagged = b1.replace('id="ack"', 'id="ack" data-component-id="vessel_response"')
  const entry = { sha256: sha(tagged), text: tagged }
  const candidate: NativeInteractiveResultRequest = {
    ...attempt,
    commandId: command.commandId,
    authorityEpoch,
    runId: run.id,
    submissionId: randomUUID(),
    briefSha256: run.brief.sha256,
    sourceDigest: run.brief.sourceDigest,
    selection: 'B',
    direction: {
      id: directionId,
      label: 'Vessel response first',
      firstActor: 'Vessel team member',
      nextStep: 'Acknowledge the finding',
      rationale: 'Make the receiving role acknowledge the exception before the handoff.',
      tradeoff: 'Shore waits for vessel acknowledgement.',
      steps: [
        { id: 'acknowledge', label: 'Acknowledge the finding', lane: 'vessel' },
        { id: 'assign', label: 'Assign a shore follow-up', lane: 'shore' },
      ],
      edges: [{ from: 'acknowledge', to: 'assign' }],
    },
    profile: 'standalone-html-v1',
    componentIds: ['vessel_response'],
    source: entry,
    export: entry,
    behaviorContract,
    testVectors,
    changeSummary: 'Finch B1 acknowledges on the vessel before shore assignment.',
    acceptanceCriteria: ['The vessel team acknowledges before the shore analyst assigns.'],
    mockReplacements: [],
    limitations: ['Simulation only. State resets on reload.'],
  }
  status(await w.runtime.call(resultCommand, candidate), 409)
  status(
    await w.runtime.call('receipts', {
      receipts: [
        {
          ...attempt,
          commandId: command.commandId,
          stage: 'delivered',
          nativeSequence: 1,
          evidenceRefs: [],
          reason: null,
          observedAt: new Date().toISOString(),
        },
      ],
    }),
    204,
  )
  const contextReply = await w.runtime.call('native-interactive/context', attempt)
  status(contextReply, 200)
  const context = contextReply.json<NativeInteractiveContextReply>()
  assert.ok('brief' in context)
  const input = await w.runtime.call('native-interactive/context', { ...attempt, sourceId: context.brief.sourceId })
  status(input, 200)
  const releasedBrief = input.json<ResearchSourcePage>().text
  assert.deepEqual(
    releasedBrief.split('\n').filter((line) => line.trimStart().toLowerCase().startsWith('finch b1 ')),
    pins,
  )
  const result = {
    ...candidate,
    runId: context.runId,
    briefSha256: context.brief.sha256,
    sourceDigest: context.brief.sourceDigest,
  }
  assert.equal((await progress()).stage, 'running')
  const terminal = () =>
    w.runtime.call('observations', {
      observations: [
        {
          ...attempt,
          runtimeUnitId: w.runtime.runtimeUnitId,
          durable: true,
          type: 'turn/end',
          nativeSeq: 2,
          data: { reason: { kind: 'completed', draft: 'Observation payload never publishes' } },
        },
      ],
    })
  return { w, key, payload, admission, run, attempt, result, terminal, progress, progressPath, grantId }
}

function splitFinch(result: NativeInteractiveResultRequest) {
  const marker = '<!-- sophia:styles -->'
  const html = result.export.text.replace('<style>', marker + '<style>')
  const css = '[data-component-id="vessel_response"]{margin-block:8px}\n'
  const authored = JSON.stringify({ html, css }, null, 2) + '\n'
  const rendered = html.replace(marker, `<style>${css}</style>`)
  return {
    ...result,
    profile: 'html-css-v1',
    source: { text: authored, sha256: sha(authored) },
    export: { text: rendered, sha256: sha(rendered) },
  } satisfies NativeInteractiveResultRequest
}

function previewContent(contentHost = previewOrigin, studioHost = studioOrigin) {
  return createPrototypePreviewContentHandler({
    previewOrigin: contentHost,
    studioOrigin: studioHost,
    readPermit: managedExplorePreviewReader(pool, null),
    recordServed: (token) => markManagedExplorePreviewServed(pool, token),
  })
}

async function startFinchFeedbackBrowser(t: TestContext, tlsDir: string, revision = false) {
  let serve: ReturnType<typeof previewContent> | undefined
  let content = ''
  const [key, cert] = await Promise.all([readFile(join(tlsDir, 'preview.key')), readFile(join(tlsDir, 'preview.crt'))])
  const server = createPreviewServer({ key, cert }, (req, res) => {
    if (!serve || (req.method !== 'GET' && req.method !== 'HEAD')) {
      res.writeHead(404).end()
      return
    }
    const target = new URL(req.url ?? '/', content)
    void serve(new Request(target, { method: req.method, headers: previewRequestHeaders(req.headers) }))
      .then(async (reply) =>
        res.writeHead(reply.status, Object.fromEntries(reply.headers)).end(Buffer.from(await reply.arrayBuffer())),
      )
      .catch(() => res.writeHead(500).end())
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(
    () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      }),
  )
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  content = `https://localhost:${address.port}`
  const browserApi = buildApp({
    pool,
    verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }),
    nativeInteractive: true,
    nativeInteractiveRevision: revision,
    managedExplorePreviewOrigin: content,
  })
  t.after(() => browserApi.close())
  return {
    apiOrigin: await browserApi.listen({ host: '127.0.0.1', port: 0 }),
    previewOrigin: content,
    bindStudioOrigin: (host: string) => {
      serve = previewContent(content, host)
    },
  }
}

type FinchAttempt = Awaited<ReturnType<typeof openFinch>>
type RuntimeReply = Awaited<ReturnType<FinchAttempt['w']['runtime']['call']>>

const reserveFinch = (sample: FinchAttempt, callId: string) =>
  sample.w.runtime.call('native-interactive/reserve', {
    ...sample.attempt,
    callId,
    provider,
    kind: 'model',
    amountUsd: 0.05,
  })

async function finchLedger(sample: FinchAttempt) {
  const { rows } = await owner.query<{
    reserved: string
    held: string
    spent: string
    cap: string
    payer: string
    overrun: string
    commands: number
    dispatches: number
    versions: number
    reservations: unknown
  }>(
    `SELECT a.reserved_usd::text AS reserved,a.uncertain_usd::text AS held,a.spent_usd::text AS spent,
    a.cap_usd::text AS cap,budget.payer_ref AS payer,a.overrun_usd::text AS overrun,
    (SELECT count(*)::int FROM sophia.runtime_commands cmd WHERE (cmd.project_id,cmd.attempt_id)=(r.project_id,r.attempt_id)) AS commands,
    (SELECT count(*)::int FROM sophia.outbox o WHERE (o.project_id,o.goal_id)=(r.project_id,r.goal_id)) AS dispatches,
    (SELECT count(*)::int FROM sophia.managed_explore_versions WHERE project_id=r.project_id) AS versions,
    (SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'state',s.state,'amount',s.reserved_usd::text,
     'actual',s.settled_usd::text) ORDER BY s.id),'[]'::jsonb) FROM sophia.research_reservations s
     WHERE (s.project_id,s.allowance_id)=(r.project_id,r.allowance_id)) AS reservations
    FROM sophia.native_interactive_runs r JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
    JOIN sophia.native_interactive_grants q ON (q.project_id,q.id)=(r.project_id,r.grant_id)
    JOIN sophia.native_interactive_budgets budget ON (budget.project_id,budget.id)=(r.project_id,q.budget_id)
    WHERE (r.project_id,r.id)=($1,$2)`,
    [sample.w.projectId, sample.run.id],
  )
  assert.ok(rows[0])
  return rows[0]
}

async function feedbackEffects(sample: FinchAttempt) {
  const { rows } = await owner.query<{
    legacyTurns: number
    usageRecords: number
    approvals: number
    buildExports: number
    buildReturns: number
  }>(
    `SELECT
       (SELECT count(*)::int FROM sophia.managed_explore_turns WHERE project_id=$1) AS "legacyTurns",
       (SELECT count(*)::int FROM sophia.usage_records WHERE project_id=$1) AS "usageRecords",
       (SELECT count(*)::int FROM sophia.managed_explore_approvals WHERE project_id=$1) AS "approvals",
       (SELECT count(*)::int FROM sophia.founder_build_exports WHERE project_id=$1) AS "buildExports",
       (SELECT count(*)::int FROM sophia.founder_build_returns WHERE project_id=$1) AS "buildReturns"`,
    [sample.w.projectId],
  )
  assert.ok(rows[0])
  return { ...rows[0], ...(await finchLedger(sample)) }
}

async function revisionEffects(sample: FinchAttempt) {
  const { rows } = await owner.query<{
    runs: number
    results: number
    attempts: number
    allowances: number
    feedback: number
    sources: number
    permits: number
    events: number
  }>(
    `SELECT
      (SELECT count(*)::int FROM sophia.native_interactive_runs WHERE project_id=$1) AS runs,
      (SELECT count(*)::int FROM sophia.native_interactive_results WHERE project_id=$1) AS results,
      (SELECT count(*)::int FROM sophia.work_attempts WHERE project_id=$1) AS attempts,
      (SELECT count(*)::int FROM sophia.research_allowances WHERE project_id=$1) AS allowances,
      (SELECT count(*)::int FROM sophia.managed_explore_feedback WHERE project_id=$1) AS feedback,
      (SELECT count(*)::int FROM sophia.source_objects WHERE project_id=$1) AS sources,
      (SELECT count(*)::int FROM sophia.managed_explore_preview_permits WHERE project_id=$1) AS permits,
      (SELECT count(*)::int FROM sophia.project_events WHERE project_id=$1) AS events`,
    [sample.w.projectId],
  )
  assert.ok(rows[0])
  return { ...rows[0], ...(await feedbackEffects(sample)) }
}

async function retainFinchRoot(holdUsd?: number) {
  const sample = await openFinch({ tools: resultToolDigest })
  const { w } = sample
  if (holdUsd !== undefined) {
    const hold = await w.runtime.call('native-interactive/reserve', {
      ...sample.attempt,
      callId: 'fixture-parent-hold',
      provider,
      kind: 'model',
      amountUsd: holdUsd,
    })
    status(hold, 200)
    const { reservationId } = hold.json<ResearchReservation>()
    status(
      await w.runtime.call('native-interactive/settle', { ...sample.attempt, reservationId, outcome: 'uncertain' }),
      200,
    )
  }
  const transport = await w.runtime.resultTransport()
  const commit = await transport.interactiveResult(sample.result)
  return { sample, commit }
}

async function saveFinchRevisionFeedback(holdUsd?: number) {
  const { sample, commit } = await retainFinchRoot(holdUsd)
  const { w } = sample
  const { result } = commit
  const { sessionId, versionId, manifestSha256, entrySha256 } = result
  const versionPath = `/api/v1/projects/${w.projectId}/explore/sessions/${sessionId}/versions/${versionId}`
  const minted = await request(`${versionPath}/feedback/preview-permits`, { payload: { manifestSha256, entrySha256 } })
  status(minted, 200)
  const permit = parseManagedExploreFeedbackPreviewPermit(minted.json<unknown>())
  const content = previewContent()
  const raw = await content(new Request(permit.url))
  assert.equal(raw.status, 200)
  assert.equal(sha(await raw.text()), entrySha256)
  const frame = await content(
    new Request(new URL('document.html', permit.url), {
      headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
    }),
  )
  assert.equal(frame.status, 200)
  const behavior: unknown = JSON.parse(sample.result.behaviorContract)
  assert.ok(behavior && typeof behavior === 'object' && 'revisionRequest' in behavior)
  assert.equal(typeof behavior.revisionRequest, 'string')
  const text = behavior.revisionRequest
  const target = { scope: 'version', viewId: permit.viewId, manifestSha256, entrySha256 }
  const saved = await request(`${versionPath}/feedback`, { payload: { target, text } })
  status(saved, 202)
  const feedback = parseManagedExploreFeedback(saved.json<unknown>())
  return savedFinchTarget(sample, commit, feedback)
}

function savedFinchTarget(
  sample: FinchAttempt,
  commit: NativeInteractiveResultReceipt,
  feedback: ReturnType<typeof parseManagedExploreFeedback>,
) {
  const { result } = commit
  const { sessionId, versionId, manifestSha256, entrySha256 } = result
  const versionPath = `/api/v1/projects/${sample.w.projectId}/explore/sessions/${sessionId}/versions/${versionId}`
  const { missionRevision, decisionId, decisionRevision } = sample.run.brief
  const payload: NativeInteractiveRevisionPreflightRequest = {
    feedbackId: feedback.id,
    expectedLineageRevision: 1,
    missionRevision,
    decisionId,
    decisionRevision,
    manifestSha256,
    entrySha256,
  }
  return { sample, commit, result, versionPath, feedback, payload, path: `${versionPath}/revision-preflight` }
}

type SavedFinchTarget = Awaited<ReturnType<typeof saveFinchRevisionFeedback>>

async function childRevisionFixture(holdUsd?: number, existing?: SavedFinchTarget) {
  const saved = existing ?? (await saveFinchRevisionFeedback(holdUsd))
  const { w } = saved.sample
  const confirmedTarget = await request(saved.path, { payload: saved.payload })
  status(confirmedTarget, 200)
  const target = confirmedTarget.json<NativeInteractiveRevisionPreflight>()
  const payload = { ...saved.payload, bindingSha256: target.bindingSha256 }
  const child = await runtimeFixture(w.projectId, db.ownerUrl, childAdmission, 'sophia-runtime-finch-b2-fixture')
  const childGrant = await qualify(w.projectId, child.runtimeId, w.budgetId, undefined, childTools)
  const ready = () => child.hello(childFingerprint, childRole, childRoute)
  const releaseInputs = async () => {
    for (const { sourceId } of [...target.binding.brief.sources, ...Object.values(target.binding.parent.files)]) {
      await release(w.projectId, childGrant, sourceId)
    }
  }
  const releaseFeedback = () =>
    owner.query(
      `INSERT INTO sophia.native_interactive_revision_releases(project_id,grant_id,binding_sha256,feedback_id,release_evidence_ref)
       VALUES($1,$2,$3,$4,'fixture:child-feedback:'||($4::uuid)::text)`,
      [w.projectId, childGrant, target.bindingSha256, saved.feedback.id],
    )
  const quotePath = `${saved.versionPath}/revision-quote`
  const startPath = `${saved.versionPath}/revisions`
  const childQuote = async (server = childAdmission) => {
    const res = await request(quotePath, { payload, server })
    status(res, 200)
    return res.json<NativeInteractiveRevisionQuote>()
  }
  const start = (body: NativeInteractiveRevisionStartRequest, key: string, server = childAdmission) =>
    request(startPath, { payload: body, key, server })
  const confirmation = async (): Promise<NativeInteractiveRevisionStartRequest> => {
    const shown = await childQuote()
    assert.equal(shown.state, 'ready')
    return { ...payload, grantId: shown.resource.grantId, termsId: shown.termsId }
  }
  return {
    ...saved,
    w,
    confirmedTarget,
    target,
    child,
    childGrant,
    ready,
    releaseInputs,
    releaseFeedback,
    start,
    confirmation,
    childQuote,
    quotePath,
    startPath,
  }
}

async function verifyChildRuntime(
  b2: Awaited<ReturnType<typeof childRevisionFixture>>,
  receipt: NativeInteractiveRevisionReceipt,
) {
  const { child, target, sample, w } = b2
  const batch = await child.call('commands?after=0&waitMs=0')
  status(batch, 200)
  const command = batch.json<{ commands: { command: RuntimeCommand }[] }>().commands[0]?.command
  assert.ok(command?.kind === 'create')
  assert.equal(validateRuntimeCommand(command), true)
  assert.deepEqual(command.payload, {
    role: childRole,
    route: childRoute,
    interactiveToolDigest: childTools,
    interactiveRevisionBindingSha256: target.bindingSha256,
  })
  assert.equal(validateRuntimeCommand({ ...command, payload: { role: childRole, route: childRoute } }), false)
  const { attemptId, authorityEpoch } = command.binding
  const nativeSessionId = `sophia-${attemptId}`
  assert.equal(attemptId, receipt.attemptId)
  const at = { attemptId, nativeSessionId }
  status(await child.call('native-interactive/context', at), 409)
  status(await w.runtime.call('native-interactive/context', at), 422)
  status(
    await child.call('receipts', {
      receipts: [
        {
          ...at,
          commandId: command.commandId,
          stage: 'delivered',
          nativeSequence: 1,
          evidenceRefs: [],
          reason: null,
          observedAt: new Date().toISOString(),
        },
      ],
    }),
    204,
  )
  const context = await child.call('native-interactive/context', at)
  status(context, 200)
  const scoped = context.json<NativeInteractiveContextReply>()
  assert.ok('revision' in scoped && scoped.revision)
  assert.equal(validateNativeInteractiveContextReply(scoped), true)
  const invalidFile = structuredClone(scoped)
  assert.ok(invalidFile.revision)
  invalidFile.revision.parent.files.export.sourceId = 'AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA'
  assert.equal(validateNativeInteractiveContextReply(invalidFile), false)
  assert.equal(scoped.runId, receipt.id)
  assert.deepEqual(scoped.revision, {
    bindingSha256: target.bindingSha256,
    lineageRevision: 1,
    parent: target.binding.parent,
    feedback: { id: b2.feedback.id, bodySha256: sha(b2.feedback.text), text: b2.feedback.text },
  })
  assert.equal(scoped.allowance.capUsd, receipt.resource.capUsd)
  for (const { sourceId, sha256 } of [...scoped.brief.sources, ...Object.values(scoped.revision.parent.files)]) {
    const page = await child.call('native-interactive/context', { ...at, sourceId })
    status(page, 200)
    const input = page.json<ResearchSourcePage>()
    assert.equal(input.sourceId, sourceId)
    assert.equal(sha(input.text), sha256)
  }
  status(await child.call('native-interactive/context', { ...at, sourceId: w.clone.sourceId }), 422)
  status(
    await child.call('native-interactive/reserve', {
      ...at,
      callId: 'other-provider',
      provider: 'unqualified',
      kind: 'model',
      amountUsd: 0.01,
    }),
    422,
  )
  const over = await child.call('native-interactive/reserve', {
    ...at,
    callId: 'over-cap',
    provider,
    kind: 'model',
    amountUsd: 0.41,
  })
  assert.equal(over.json<{ code: string }>().code, 'research_limit_reached')
  const held = await child.call('native-interactive/reserve', {
    ...at,
    callId: 'fixture-only',
    provider,
    kind: 'model',
    amountUsd: 0.01,
  })
  status(held, 200)
  const { reservationId } = held.json<ResearchReservation>()
  const terminal = await child.call('native-interactive/settle', { ...at, reservationId, outcome: 'uncertain' })
  status(terminal, 200)
  assert.equal(terminal.json<{ state: string }>().state, 'uncertain')
  status(
    await child.call(resultCommand, {
      ...sample.result,
      ...at,
      authorityEpoch,
      commandId: command.commandId,
      runId: receipt.id,
    }),
    422,
  )
  const baseline = await revisionEffects(sample)
  assert.equal(baseline.versions, 1)
  assert.equal(baseline.results, 1)
  assert.equal(baseline.usageRecords, 0)
  await owner.query(
    'UPDATE sophia.native_interactive_source_releases SET revoked_at=now() WHERE (project_id,grant_id,source_id)=($1,$2,$3)',
    [w.projectId, b2.childGrant, scoped.revision.parent.files.source.sourceId],
  )
  status(await child.call('native-interactive/context', at), 409)
  status(await request(`${b2.versionPath}/source-package`), 200)
}

// Advance the lineage in the A91 stale-target control without granting a native child.
async function retainNewerFinchFixture(projectId: string, result: NativeInteractiveResultReceipt['result']) {
  const { sessionId, versionId } = result
  const fixtureId = randomUUID()
  const sourceId = randomUUID()
  const body = await finchFile('B2.html')
  const bytes = Buffer.byteLength(body)
  await owner.query(
    `INSERT INTO sophia.source_objects(project_id,id,owner_id,scope,sha256,mime,storage_key,byte_length,eligible,state)
       VALUES($1,$2,$3,'private',$4,'text/html',$5,$6,true,'ready')`,
    [projectId, sourceId, author, sha(body), `inline/${projectId}/${sourceId}`, bytes],
  )
  await owner.query('INSERT INTO sophia.managed_explore_entry_bodies VALUES($1,$2,$3)', [projectId, sourceId, body])
  const added = await owner.query(
    `WITH next AS (
       SELECT jsonb_populate_record(NULL::sophia.managed_explore_versions,to_jsonb(v)||jsonb_build_object(
        'id',$4::uuid,'number',2,'parent_version_id',v.id,'entry_source_id',$5::uuid,'entry_sha256',$6::text,
        'change_summary','Newer B2 browser fixture only','component_ids','[]'::jsonb)) AS candidate
       FROM sophia.managed_explore_versions v WHERE (project_id,session_id,id)=($1,$2,$3)
     ), sealed AS (
       SELECT jsonb_populate_record(candidate,jsonb_build_object(
        'manifest',sophia.managed_explore_manifest(candidate,$7::bigint),
        'manifest_sha256',sophia.managed_explore_manifest_digest(candidate,$7::bigint))) AS version FROM next
     )
     INSERT INTO sophia.managed_explore_versions SELECT (version).* FROM sealed`,
    [projectId, sessionId, versionId, fixtureId, sourceId, sha(body), bytes],
  )
  assert.equal(added.rowCount, 1)
  return fixtureId
}

async function losePostAcknowledgement(path: string, send: (origin: string) => Promise<unknown>) {
  const durable = Promise.withResolvers<number>()
  const proxy = createServer((incoming, downstream) => {
    const upstream = forwardHttp(
      new URL(path, baseUrl),
      {
        method: 'POST',
        headers: incoming.headers,
      },
      (response) => {
        response.resume()
        response.once('end', () => {
          durable.resolve(response.statusCode ?? 0)
          downstream.destroy()
        })
      },
    )
    upstream.once('error', durable.reject)
    incoming.pipe(upstream)
  }).listen(0, '127.0.0.1')
  try {
    await once(proxy, 'listening')
    const address = proxy.address()
    assert.ok(address && typeof address !== 'string')
    await assert.rejects(send(`http://127.0.0.1:${address.port}`))
    assert.equal(await durable.promise, 200)
  } finally {
    proxy.close()
  }
}

const revisionResultCommand = 'native-interactive/revision-result'

const interactiveWorkRoute = 'fixture-interactive-work'
const interactiveWorkResource = 'fixture:native-work-snapshot-resource'
const interactiveWorkCredential = 'fixture:no-model-executor'
const personalWorkCanary = 'Private Personal keepsake for A96. Its text must stay here.'
const relatedRevisionLine = 'Related revision: Revises the displayed B1, targeting a B2 draft.'

async function interactiveWorkFixture(grantLifetime = 10 * 60_000) {
  const b2 = await openFinchChild()
  status(await b2.deliver(), 204)
  const { w } = b2
  const root = `/api/v1/projects/${w.projectId}`
  const runtime = await runtimeFixture(w.projectId, db.ownerUrl, undefined, 'sophia-runtime-a96-work-fixture')
  await runtime.hello('fixture-a96-native-work', 'sophia-conversation-v1', interactiveWorkRoute)
  await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','fixture:a96')", [w.projectId])
  const opening = await request(root + '/conversations', {
    payload: { title: 'Reviewed Finch Work', text: w.noteText, askSophia: false },
  })
  status(opening, 202)
  const { conversation, message } = opening.json<ConversationStarted>()
  assert.ok(w.note.sourceId)
  const snapshot = await request('/api/v1/personal')
  status(snapshot, 200)
  const personal = await app.inject({
    method: 'POST',
    url: '/api/v1/personal/notes',
    headers: {
      authorization: `Bearer ${await signedActor(author)}`,
      'idempotency-key': randomUUID(),
      'x-sophia-personal-epoch': String(snapshot.json<{ epoch: number }>().epoch),
    },
    payload: { text: personalWorkCanary },
  })
  status(personal, 202)

  const path = b2.versionPath + '/work-question'
  const addressed: InteractiveWorkQuestion = {
    conversationId: conversation.id,
    manifestSha256: b2.commit.result.manifestSha256,
    relatedRunId: b2.receipt.id,
    passage: { messageId: message.id, sourceId: w.note.sourceId },
    text: 'Which prototype am I viewing, which task is running, and who acts first according to the shared passage?',
  }
  const check = ({ conversationId, manifestSha256, relatedRunId, passage } = addressed, actor = author) => {
    const query = new URLSearchParams({ conversationId, manifestSha256 })
    if (relatedRunId) query.set('relatedRunId', relatedRunId)
    if (passage) {
      query.set('passageMessageId', passage.messageId)
      query.set('passageSourceId', passage.sourceId)
    }
    return request(`${path}?${String(query)}`, { actor })
  }
  const ask = (body = addressed, key: string = randomUUID(), server = app) =>
    request(path, { payload: body, key, server })
  const qualifyWork = async (
    relatedRunId: string | null = b2.receipt.id,
    shareFeedback = false,
    lifetime = 10 * 60_000,
  ) => {
    const { rows } = await owner.query<{ id: string }>(
      `INSERT INTO sophia.interactive_work_egress(project_id,actor_id,conversation_id,audience_revision,
        session_id,viewed_version_id,manifest_sha256,original_run_id,related_run_id,share_feedback_reference,
        grant_lineage,grant_revision,runtime_id,route_id,owner_resource_ref,approval_ref,expires_at)
       SELECT g.project_id,$2,$3,p.audience_revision,$4,$5,$6,$7,$8,$9,g.lineage_id,g.grant_revision,$10,g.route_id,
        g.owner_resource_ref,$11,clock_timestamp()+$12::integer*interval '1 millisecond'
       FROM sophia.conversation_grants g JOIN sophia.projects p ON p.id=g.project_id
       WHERE g.project_id=$1 AND g.current RETURNING id`,
      [
        w.projectId,
        author,
        conversation.id,
        b2.commit.result.sessionId,
        b2.commit.result.versionId,
        addressed.manifestSha256,
        b2.commit.runId,
        relatedRunId,
        shareFeedback,
        runtime.runtimeId,
        randomUUID(),
        lifetime,
      ],
    )
    const qualification = rows[0]
    assert.ok(qualification)
    return qualification.id
  }
  const poll = async () => {
    const reply = await runtime.call('commands?after=0&waitMs=0')
    status(reply, 200)
    return reply.json<{ commands: Array<{ command: RuntimeCommand }> }>().commands.map(({ command }) => command)
  }
  const readCreate = async (replyId: string, mode: 'login' | 'fixed' = 'login') => {
    const assemblerUrl = mode === 'login' ? db.assemblerUrl : db.workerUrl
    assert.ok(assemblerUrl)
    const activity: string[] = []
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await dispatchOnce(worker, {
        workerId: 'native-interactive-work-fixture',
        log: (event) => activity.push(event),
        batchSize: 50,
        assemblerUrl,
        assemblyMode: mode,
      })
      const command = (await poll()).find(
        (item) =>
          item.kind === 'create' &&
          'conversationReplyId' in item.binding &&
          item.binding.conversationReplyId === replyId,
      )
      if (command?.kind === 'create') {
        return {
          command,
          lease: {
            attemptId: command.binding.attemptId,
            commandId: command.commandId,
            authorityEpoch: command.binding.authorityEpoch,
            leaseId: runtime.bridge(),
          },
        }
      }
      await delay(250)
    }
    const { rows } = await owner.query(
      `SELECT r.state,r.reason,k.outcome,k.outcome_reason,o.state AS outbox_state
       FROM sophia.conversation_replies r LEFT JOIN sophia.conversation_assembly_claims k
        ON (k.project_id,k.reply_id)=(r.project_id,r.id)
       LEFT JOIN sophia.outbox o ON (o.project_id,o.conversation_reply_id)=(r.project_id,r.id) AND o.destination='native.create'
       WHERE (r.project_id,r.id)=($1,$2)`,
      [w.projectId, replyId],
    )
    throw new Error(
      `Work create never arrived on the qualified loopback runtime: ${JSON.stringify({ rows, activity })}`,
    )
  }
  await owner.query('SELECT sophia.conversation_new_lineage($1,$2::jsonb)', [
    w.projectId,
    {
      unit: 'calls_tokens',
      routeId: interactiveWorkRoute,
      credentialRef: interactiveWorkCredential,
      ownerResourceRef: interactiveWorkResource,
      approvalRef: 'fixture:a96-work-allowance',
      expiresAt: new Date(Date.now() + grantLifetime).toISOString(),
      maxCallsPerReply: 1,
      totalCallCap: 4,
      replyTokenCap: 12000,
      totalTokenCap: 48000,
      subjects: [author],
    },
  ])
  return { b2, w, root, runtime, addressed, path, check, ask, qualifyWork, poll, readCreate, message }
}

async function openFinchChild(existing?: SavedFinchTarget) {
  const b2 = await childRevisionFixture(undefined, existing)
  await b2.ready()
  await b2.releaseInputs()
  await b2.releaseFeedback()
  const started = await b2.start(await b2.confirmation(), randomUUID())
  status(started, 202)
  const receipt = started.json<NativeInteractiveRevisionReceipt>()
  return prepareFinchChild(b2, receipt)
}

type FinchChildReference = Pick<NativeInteractiveRevisionReceipt, 'id' | 'attemptId' | 'taskId' | 'goalId'>

async function prepareFinchChild(b2: Awaited<ReturnType<typeof childRevisionFixture>>, receipt: FinchChildReference) {
  assert.equal((await dispatch()).outcomes.filter((item) => item.result === 'enqueued').length, 1)
  const batch = await b2.child.call('commands?after=0&waitMs=0')
  status(batch, 200)
  const command = batch
    .json<{ commands: { command: RuntimeCommand }[] }>()
    .commands.find(({ command: item }) => item.binding.attemptId === receipt.attemptId)?.command
  assert.ok(command?.kind === 'create')
  assert.equal(command.binding.attemptId, receipt.attemptId)
  assert.deepEqual(command.payload, {
    role: childRole,
    route: childRoute,
    interactiveToolDigest: childTools,
    interactiveRevisionBindingSha256: b2.target.bindingSha256,
  })
  const at = { attemptId: receipt.attemptId, nativeSessionId: `sophia-${receipt.attemptId}` }
  const rendered = (await finchFile('B2.html')).replace(
    'id="submit-explanation"',
    'id="submit-explanation" data-component-id="vessel_response"',
  )
  const file = { text: rendered, sha256: sha(rendered) }
  const result: NativeInteractiveRevisionResultRequest = {
    ...b2.sample.result,
    ...at,
    runId: receipt.id,
    commandId: command.commandId,
    authorityEpoch: command.binding.authorityEpoch,
    submissionId: randomUUID(),
    bindingSha256: b2.target.bindingSha256,
    briefSha256: b2.target.binding.brief.sha256,
    sourceDigest: b2.target.binding.brief.sourceDigest,
    profile: 'standalone-html-v1',
    source: file,
    export: file,
    changeSummary: 'Require a nonblank explanation by the chief engineer before shore assignment.',
    acceptanceCriteria: [
      'Only a chief engineer can submit a nonblank explanation.',
      'Shore waits for a valid explanation.',
    ],
  }
  const deliver = () =>
    b2.child.call('receipts', {
      receipts: [
        {
          ...at,
          commandId: command.commandId,
          stage: 'delivered',
          nativeSequence: 1,
          evidenceRefs: [],
          reason: null,
          observedAt: new Date().toISOString(),
        },
      ],
    })
  const terminal = () =>
    b2.child.call('observations', {
      observations: [
        {
          ...at,
          runtimeUnitId: b2.child.runtimeUnitId,
          durable: true,
          nativeSeq: 2,
          type: 'turn/end',
          data: { reason: { kind: 'completed' } },
        },
      ],
    })
  const reserve = (callId: string) =>
    b2.child.call('native-interactive/reserve', {
      ...at,
      callId,
      provider,
      kind: 'model',
      amountUsd: 0.05,
    })
  const progressPath = `${b2.w.path}/${receipt.id}/progress`
  return { ...b2, receipt, at, result, deliver, terminal, reserve, progressPath }
}

async function recordPrecisionReceipts(alternate: boolean, evidence: object) {
  const capture = process.env.SOPHIA_TEST_FINCH_PRECISION_EVIDENCE
  if (capture) await writeFile(alternate ? `${capture}.alternate.json` : capture, JSON.stringify(evidence))
}

async function recordFinchSeparatorGeometry(
  base: NativeInteractiveRevisionResultReceipt['result'],
  version: string,
  html: string,
) {
  const capture = process.env.SOPHIA_TEST_FINCH_SEPARATOR_EVIDENCE
  if (!capture) return

  const response = await request(version + '/feedback/preview-permits', {
    payload: { manifestSha256: base.manifestSha256, entrySha256: base.entrySha256 },
  })
  status(response, 200)
  const permit = parseManagedExploreFeedbackPreviewPermit(response.json<unknown>())
  const serve = previewContent()
  const doc = await serve(
    new Request(new URL('document.html', permit.url), {
      headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
    }),
  )
  assert.equal(doc.status, 200)
  assert.equal(await (await serve(new Request(permit.url))).text(), html)
  const servedHtml = await doc.text()
  assert.match(servedHtml, /Please include the voyage number\./u)
  await writeFile(capture, JSON.stringify({ base, html, servedHtml, selectionStatus: 404 }))
}

const alternateLabel = 'Spiegazione nave'
const alternateSpacing = 28
const alternateNotice = 'Esercitazione · 🚢 · Spiegazione nave'
const authoredFinchB2 = (html: string) =>
  html
    .replace('Role simulation · disposable page state', alternateNotice)
    .replace('>Vessel explanation</label>', `>${alternateLabel}</label>`)
    .replace('margin-block-end:24px', `margin-block-end:${alternateSpacing}px`)

const explanationSeparator = (html: string, separator: string) =>
  html.replace('</label>\n<textarea', `</label>\n${separator}\n<textarea`)

async function precisionPreflightEffects(projectId: string) {
  const { rows } = await owner.query<Record<string, number>>(
    `SELECT
       (SELECT count(*)::int FROM sophia.conversation_messages WHERE project_id=$1) AS messages,
       (SELECT count(*)::int FROM sophia.conversation_replies WHERE project_id=$1) AS replies,
       (SELECT count(*)::int FROM sophia.conversation_reservations WHERE project_id=$1) AS conversation_reservations,
       (SELECT count(*)::int FROM sophia.research_reservations WHERE project_id=$1) AS research_reservations,
       (SELECT count(*)::int FROM sophia.managed_explore_requests WHERE project_id=$1) AS explore_requests,
       (SELECT count(*)::int FROM sophia.managed_explore_versions WHERE project_id=$1) AS versions,
       (SELECT count(*)::int FROM sophia.runtime_commands WHERE project_id=$1) AS runtime_commands,
       (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1) AS outbox,
       (SELECT count(*)::int FROM sophia.contributions WHERE project_id=$1) AS contributions`,
    [projectId],
  )
  return rows[0]
}

async function openPrecisionBase(authorHtml: (html: string) => string = (html) => html) {
  const b2 = await openFinchChild()
  const html = authorHtml(await finchFile('B2-precision.html'))
  const file = { text: html, sha256: sha(html) }
  status(await b2.deliver(), 204)
  const { result: base } = await (
    await b2.child.resultTransport()
  ).interactiveRevisionResult({
    ...b2.result,
    source: file,
    export: file,
    componentIds: ['vessel_response', 'explanation_label'],
  })
  const session = `/api/v1/projects/${b2.w.projectId}/explore/sessions/${base.sessionId}`
  const version = `${session}/versions/${base.versionId}`
  return { child: { ...b2, html }, base, session, version, edit: version + '/precision-edit/explanation_label' }
}

async function childResultLedger(childAttempt: Awaited<ReturnType<typeof openFinchChild>>) {
  const { rows } = await owner.query<{
    reserved: string
    held: string
    spent: string
    versions: number
    results: number
    command: number
    dispatch: number
    reservation: { id: string; state: string; actual: string | null }[]
  }>(
    `SELECT a.reserved_usd::text AS reserved,a.uncertain_usd::text AS held,a.spent_usd::text AS spent,
      (SELECT count(*)::int FROM sophia.managed_explore_versions WHERE (project_id,session_id)=($1,$2)) AS versions,
      (SELECT count(*)::int FROM sophia.native_interactive_results WHERE (project_id,session_id)=($1,$2)) AS results,
      (SELECT count(*)::int FROM sophia.runtime_commands WHERE (project_id,attempt_id)=($1,$4)) AS command,
      (SELECT count(*)::int FROM sophia.outbox WHERE (project_id,goal_id)=($1,$5)) AS dispatch,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'state',r.state,'actual',r.settled_usd::text)),'[]'::jsonb)
        FROM sophia.research_reservations r WHERE (r.project_id,r.allowance_id)=(a.project_id,a.id)) AS reservation
    FROM sophia.research_allowances a WHERE (project_id,root_job_id)=($1,$3)`,
    [
      childAttempt.w.projectId,
      childAttempt.target.binding.parent.sessionId,
      childAttempt.receipt.taskId,
      childAttempt.receipt.attemptId,
      childAttempt.receipt.goalId,
    ],
  )
  assert.ok(rows[0])
  return rows[0]
}

async function verifyFinchChildReadback(
  childAttempt: Awaited<ReturnType<typeof openFinchChild>>,
  published: NativeInteractiveRevisionResultReceipt,
) {
  const { result, submissionId: _submissionId, ...progress } = published
  const parent = childAttempt.target.binding.parent
  assert.equal(result.sessionId, parent.sessionId)
  assert.notEqual(result.versionId, parent.versionId)
  assert.equal(result.directionId, parent.directionId)
  assert.equal(result.parentVersionId, parent.versionId)
  assert.equal(result.lineageRevision, 2)
  assert.equal(result.entrySha256, childAttempt.result.export.sha256)
  const read = await request(childAttempt.progressPath)
  status(read, 200)
  assert.deepEqual(read.json<unknown>(), { ...progress, result })
  status(await request(childAttempt.progressPath, { actor: admin }), 422)
  const session = `/api/v1/projects/${childAttempt.w.projectId}/explore/sessions/${result.sessionId}`
  const item = `${session}/versions/${result.versionId}`
  const retained = await request(item + '/source-package')
  status(retained, 200)
  status(await request(item + '/precision-edit/explanation_label'), 404)
  const pack = retained.json<NativeInteractiveRevisionExploreSourcePackage>()
  assert.equal(pack.sha256, result.packageSha256)
  assert.equal(pack.sha256, sha(canonicalJson(pack.manifest)))
  assert.equal(pack.manifest.format, 'sophia.prototype-source.native.v2')
  assert.equal(pack.manifest.producer.runId, childAttempt.receipt.id)
  assert.equal(pack.manifest.producer.grantId, childAttempt.childGrant)
  assert.equal(pack.manifest.revision.bindingSha256, childAttempt.target.bindingSha256)
  assert.deepEqual(pack.manifest.revision.parent, parent)
  assert.equal(pack.manifest.revision.feedback.bodySha256, sha(childAttempt.feedback.text))
  assert.equal(pack.manifest.revision.feedback.id, childAttempt.feedback.id)
  assert.equal(Object.keys(pack.manifest.revision.feedback).length, 3)
  assert.equal(pack.manifest.revision.parentSourceReleases.length, 4)
  const authored = item + '/source-package/files/' + pack.manifest.files.source.sourceId
  assert.equal((await request(authored)).json<{ text: string }>().text, childAttempt.result.source.text)
  status(await request(authored, { actor: admin }), 404)
  status(await request(authored.replace(pack.manifest.files.source.sourceId, parent.files.source.sourceId)), 404)
  const sessionRead = await request(session)
  status(sessionRead, 200)
  assert.deepEqual(
    sessionRead.json<NativeInteractiveExploreSession>().versions.map((v) => [v.id, v.number, v.parentVersionId]),
    [
      [parent.versionId, 1, null],
      [result.versionId, 2, parent.versionId],
    ],
  )
  const preview = await request(item + '/preview-permits', {
    payload: { manifestSha256: result.manifestSha256, entrySha256: result.entrySha256 },
  })
  status(preview, 200)
  const permit = preview.json<ManagedExplorePreviewPermit>()
  const document = () =>
    previewContent()(
      new Request(new URL('document.html', permit.url), {
        headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
      }),
    )
  const content = await document()
  assert.equal(content.status, 200)
  assert.match(await content.text(), /chief_engineer/u)
  return { item, document, releaseId: pack.manifest.revision.feedback.releaseId }
}

function finchRevisionScenario(result: NativeInteractiveResultRequest) {
  const behavior: unknown = JSON.parse(result.behaviorContract)
  assert.ok(
    behavior && typeof behavior === 'object' && 'revisionRequest' in behavior && 'exampleExplanation' in behavior,
  )
  const { revisionRequest, exampleExplanation } = behavior
  assert.ok(typeof revisionRequest === 'string' && typeof exampleExplanation === 'string')
  const vectors = JSON.parse(result.testVectors) as { cases: { id: string; inputs?: string[] }[] }
  const whitespace = vectors.cases.find(({ id }) => id === 'F04')?.inputs
  assert.ok(whitespace)
  return { text: revisionRequest, explanation: exampleExplanation, whitespace }
}

async function awaitProjectFence(
  c: pg.PoolClient,
  expected: number,
  queryPattern = '^SELECT sophia.runtime_native_interactive_(reserve|result)\\(',
) {
  const deadline = Date.now() + 2500
  while (Date.now() < deadline) {
    await c.query('SELECT pg_stat_clear_snapshot()')
    const { rows } = await c.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM pg_stat_activity
       WHERE datname=current_database() AND wait_event_type='Lock' AND query ~ $1`,
      [queryPattern],
    )
    if (rows[0]?.count === expected) return
    await delay(10)
  }
  throw new Error(`Expected ${expected} requests matching ${queryPattern} behind the project fence`)
}

async function atWorkDecision<T>(projectId: string, send: () => PromiseLike<T>, expiresAt?: Date): Promise<T> {
  const c = await owner.connect()
  let pending: Promise<T> | undefined
  try {
    await c.query('BEGIN')
    await c.query('SELECT id FROM sophia.projects WHERE id=$1 FOR UPDATE', [projectId])
    // Initiate a signed request while the grant is current. Confirm the request is actually blocked by this
    // project lock, then let its grant expire under that lock before permitting the authority decision.
    pending = Promise.resolve(send())
    const deadline = Date.now() + 3000
    for (;;) {
      await c.query('SELECT pg_stat_clear_snapshot()')
      const { rows } = await c.query<{ waiting: boolean; now: Date }>(
        `SELECT clock_timestamp() AS now, EXISTS(
          SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
           AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS waiting`,
      )
      const state = rows[0]
      assert.ok(state)
      if (!state.waiting) {
        assert.ok(Date.now() < deadline, 'signed Work request must wait on the project lock')
        await delay(10)
        continue
      }
      if (expiresAt) {
        assert.ok(state.now < expiresAt, 'signed request reached the project lock before grant expiry')
        await c.query("SELECT pg_sleep_until($1::timestamptz+interval '10 milliseconds')", [expiresAt])
      }
      break
    }
    await c.query('COMMIT')
    return await pending
  } finally {
    await c.query('ROLLBACK')
    c.release()
    await pending?.catch(() => undefined)
  }
}

async function fenceRace(projectId: string, first: () => Promise<RuntimeReply>, second: () => Promise<RuntimeReply>) {
  const c = await owner.connect()
  const pending: Promise<RuntimeReply>[] = []
  try {
    await c.query('BEGIN')
    await c.query('SELECT id FROM sophia.projects WHERE id=$1 FOR UPDATE', [projectId])
    pending.push(first())
    await awaitProjectFence(c, 1)
    pending.push(second())
    await awaitProjectFence(c, 2)
    await c.query('COMMIT')
    const [leading, following] = await Promise.all(pending)
    assert.ok(leading && following)
    return [leading, following] as const
  } finally {
    await c.query('ROLLBACK')
    c.release()
    await Promise.allSettled(pending)
  }
}

async function publishPairResearch(w: Fixture) {
  const runtime = await runtimeFixture(w.projectId, db.ownerUrl, app, `pair-research-${randomUUID()}`)
  const reportRole = 'sophia-research-md-v1'
  const reportRoute = 'research-sol-medium-v1'
  await runtime.hello(digest('fixture sourced pair report'), reportRole, reportRoute)
  const citation = w.note.sourceId
  const alternativeCitation = w.brief.sourceId
  assert.ok(citation)
  const admitted = await withActor(pool, author, 'write', (client) =>
    admitResearchTask(client, w.projectId, {
      key: randomUUID(),
      exchangeId: null,
      request: {
        question: 'Which of two fictional Finch workflows assigns first?',
        outputs: ['markdown'],
        inputSourceIds: [citation, alternativeCitation],
      },
      specialist: { role: reportRole, route: reportRoute },
    }),
  )
  assert.ok('admitted' in admitted)
  assert.equal((await dispatch()).outcomes.filter((item) => item.result === 'enqueued').length, 1)
  const batch = await runtime.call('commands?after=0&waitMs=0')
  status(batch, 200)
  const create = batch.json<{ commands: { command: RuntimeCommand }[] }>().commands[0]?.command
  assert.ok(create && create.kind === 'create')
  const attempt = { attemptId: create.binding.attemptId, nativeSessionId: `sophia-${create.binding.attemptId}` }
  const text = `# Fictional Finch

Shore leads in A [${citation}]. The vessel acknowledges first in B [${alternativeCitation}].
`
  const draft = await runtime.call('research/draft', { ...attempt, callId: 'draft', expectedSha256: null, text })
  status(draft, 200)
  const publication = await runtime.call('research/submit', {
    ...attempt,
    callId: 'submit',
    result: {
      draftSha256: sha(text),
      title: 'Finch actor comparison',
      summary: 'Two fictional workflows.',
      resultSummary: 'The first actor differs.',
      limitations: ['Fictional data.'],
      citations: [citation, alternativeCitation],
    },
  })
  status(publication, 200)
  const v = publication.json<{ versionId: string; sourceId: string; sha256: string; outcome: string }>()
  assert.equal(v.outcome, 'published')
  return {
    input: {
      versionId: v.versionId,
      sourceId: v.sourceId,
      sha256: v.sha256,
      citationA: citation,
      citationB: alternativeCitation,
    },
    text,
  }
}

async function queuedSourcedStarts(projectId: string) {
  const { rows } = await owner.query<{ runId: string; sameWrite: boolean; citationA: string; citationB: string }>(
    `SELECT r.id AS "runId", i.xmin=o.xmin AS "sameWrite", i.citation_a AS "citationA", i.citation_b AS "citationB"
     FROM sophia.native_interactive_runs r
     JOIN sophia.jobs j ON (j.project_id,j.id)=(r.project_id,r.task_id)
     JOIN sophia.outbox o ON (o.project_id,o.command_id)=(j.project_id,j.command_id)
     LEFT JOIN sophia.native_sourced_explore_inputs i ON (i.project_id,i.run_id)=(r.project_id,r.id)
     WHERE r.project_id=$1 AND o.destination='native.create' AND o.state='pending'`,
    [projectId],
  )
  return rows
}

async function sourcedStartEffects(projectId: string) {
  const { rows } = await owner.query<{
    runs: string
    jobs: string
    allowances: string
    inputs: string
    outbox: string
  }>(
    `SELECT
      (SELECT count(*) FROM sophia.native_interactive_runs WHERE project_id=$1) AS runs,
      (SELECT count(*) FROM sophia.jobs WHERE project_id=$1) AS jobs,
      (SELECT count(*) FROM sophia.research_allowances WHERE project_id=$1) AS allowances,
      (SELECT count(*) FROM sophia.native_sourced_explore_inputs WHERE project_id=$1) AS inputs,
      (SELECT count(*) FROM sophia.outbox WHERE project_id=$1) AS outbox`,
    [projectId],
  )
  return rows
}

function sourcedEligibilityCheck(
  prepared: Awaited<ReturnType<typeof prepareFinch>>,
  input: Awaited<ReturnType<typeof publishPairResearch>>['input'],
) {
  const { w, grantId } = prepared
  const path = w.path + '/sourced-eligibility'
  const payload = { grantId, sourcedInput: input }
  const check = async (
    expected: boolean,
    opts: { actor?: string; projectId?: string; payload?: typeof payload } = {},
  ) => {
    const response = await request(path.replace(w.projectId, opts.projectId ?? w.projectId), {
      payload: opts.payload ?? payload,
      ...(opts.actor ? { actor: opts.actor } : {}),
    })
    status(response, 200)
    assert.equal(response.headers['cache-control'], 'private, no-store')
    assert.deepEqual(response.json(), { eligible: expected })
  }
  return { path, payload, check }
}

async function assertSourcedEligibilityBoundaries(
  prepared: Awaited<ReturnType<typeof prepareFinch>>,
  eligibility: ReturnType<typeof sourcedEligibilityCheck>,
) {
  const { w, payload: start } = prepared
  const { path, payload, check } = eligibility
  const nativeOnly = buildApp({
    pool,
    verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }),
    nativeInteractive: true,
  })
  try {
    status(await request(path, { payload, server: nativeOnly }), 404)
  } finally {
    await nativeOnly.close()
  }
  const unsigned = await app.inject({ method: 'POST', url: path, payload })
  status(unsigned, 401)
  status(await request(path, { payload: { ...payload, actorId: author } }), 422)
  status(
    await request(path, { payload: { ...payload, sourcedInput: { ...payload.sourcedInput, actorId: author } } }),
    422,
  )
  await check(false, { actor: admin })
  await check(false, { actor: unrelated })
  await check(false, { projectId: w.otherProject })
  await check(false, { payload: { ...payload, grantId: randomUUID() } })
  await check(false, {
    payload: { ...payload, sourcedInput: { ...payload.sourcedInput, sha256: sha('wrong report') } },
  })
  await check(false, { payload: { ...payload, sourcedInput: { ...payload.sourcedInput, citationB: randomUUID() } } })

  const live = await fetch(baseUrl + path, {
    method: 'POST',
    headers: { authorization: `Bearer ${await signedActor(author)}`, 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(5000),
  })
  assert.equal(live.status, 200)
  assert.equal(live.headers.get('cache-control'), 'private, no-store')
  assert.deepEqual(await live.json(), { eligible: true })
  status(
    await request(w.path, {
      payload: { ...start, termsId: sha('different quote'), sourcedInput: payload.sourcedInput },
    }),
    409,
  )
}

async function openInteractiveFixtureServers() {
  worker = createPool(db.workerUrl)
  pool = createPool(db.apiUrl)
  const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
  app = buildApp({
    pool,
    verifyActor,
    conversations: true,
    founderBuildHandoff: true,
    nativeInteractive: true,
    sourcedExplore: true,
    managedExplorePreviewOrigin: previewOrigin,
    corsOrigins: [studioOrigin],
  })
  baseUrl = await app.listen({ host: '127.0.0.1', port: 0 })
  paused = buildApp({ pool, verifyActor })
  childAdmission = buildApp({
    pool,
    verifyActor,
    nativeInteractiveRevision: true,
    managedExplorePreviewOrigin: previewOrigin,
  })
}

describe('signed native interactive admission', () => {
  before(async () => {
    const upgrade = process.env.SOPHIA_TEST_FINCH_PRECISION_UPGRADE === '1'
    db = await createTestDatabase('db/migrations', upgrade ? { throughMigration: '0182' } : {})
    owner = createPool(db.ownerUrl)
    await openInteractiveFixtureServers()
  })
  after(async () => {
    await app?.close()
    await paused?.close()
    await childAdmission?.close()
    await owner?.end()
    await worker?.end()
    await pool?.end()
    await db?.drop()
  })

  it('binds a signed interactive admission to the exact Brief, native lease and fenced model allowance', async (t) => {
    const w = await fixture()
    assert.deepEqual(await quote(w), { state: 'unavailable' })
    await w.runtime.hello(digest('another installed profile'))
    const grantId = await fund(w)
    assert.deepEqual(await quote(w), { state: 'unavailable' })
    await w.runtime.hello()
    await w.otherRuntime.hello()
    await release(w.projectId, grantId, w.brief.sourceId)
    const visibleMission = await request(w.mission)
    status(visibleMission, 200)
    assert.ok(visibleMission.json<MissionContext>().entries.some((entry) => entry.id === w.note.entryId))
    assert.deepEqual(await quote(w), { state: 'unavailable' })
    assert.ok(w.note.sourceId)
    await release(w.projectId, grantId, w.note.sourceId)
    const view = await quote(w)
    assert.equal(view.state, 'ready')
    assert.deepEqual(view.resource, {
      grantId,
      resourceId: view.resource.resourceId,
      resourceRevision: 1,
      runtimeUnitId: w.runtime.runtimeUnitId,
      label: 'Sophia runtime (dsh)',
      routeId: route,
      payerLabel: 'Synthetic Finch payer',
      capUsd: '0.400000',
      currency: 'USD',
      egress: 'model-only-v1',
      routeDigest,
      toolDigest,
      egressDigest: egress,
      sandboxDigest: sandbox,
    })
    assert.deepEqual(view.brief, {
      ...w.brief,
      sourceDigest: view.brief.sourceDigest,
      sources: [
        { sourceId: w.brief.sourceId, sha256: w.brief.sha256 },
        { sourceId: w.note.sourceId, sha256: sha(w.noteText) },
      ].toSorted((a, b) => a.sourceId.localeCompare(b.sourceId)),
    })
    const payload = confirmed(view)
    const key = randomUUID()
    status(await request(w.path, { payload, server: paused }), 503)
    status(await request(w.path, { payload: { ...payload, decisionRevision: payload.decisionRevision + 1 } }), 409)
    status(await request(w.path, { payload, actor: unrelated }), 403)
    status(await request(w.path, { payload, actor: admin }), 409)

    const [first, race] = await Promise.all([request(w.path, { payload, key }), request(w.path, { payload, key })])
    status(first, 202)
    status(race, 202)
    assert.equal(first.body, race.body)
    const run = first.json<NativeInteractiveReceipt>()
    assert.deepEqual(run.brief, view.brief)
    assert.deepEqual(run.resource, view.resource)
    assert.equal(run.projectId, w.projectId)
    assert.equal(run.actorId, author)
    const conflictingSourcedInput = {
      versionId: randomUUID(),
      sourceId: w.brief.sourceId,
      sha256: w.brief.sha256,
      citationA: w.note.sourceId,
      citationB: w.brief.sourceId,
    }
    status(await request(w.path, { payload: { ...payload, sourcedInput: conflictingSourcedInput }, key }), 409)
    const {
      rows: [provenance],
    } = await owner.query<{ encoded: string; releases: { releaseId: string; sourceId: string; sha256: string }[] }>(
      "SELECT (brief->'sources')::text AS encoded, source_releases AS releases FROM sophia.native_interactive_runs WHERE (project_id,id)=($1,$2)",
      [w.projectId, run.id],
    )
    assert.ok(provenance)
    assert.equal(sha(provenance.encoded), run.brief.sourceDigest)
    assert.deepEqual(
      provenance.releases.map(({ sourceId, sha256 }) => ({ sourceId, sha256 })),
      run.brief.sources,
    )
    status(await request(w.path, { payload: { ...payload, termsId: '0'.repeat(64) }, key }), 409)
    status(await request(`${w.path}/${run.id}`, { actor: admin }), 422)
    status(await request(`/api/v1/projects/${w.otherProject}/native-interactive-runs/${run.id}`), 422)

    const at = { attemptId: run.attemptId, nativeSessionId: `sophia-${run.attemptId}` }
    const context = (options?: object) => w.runtime.call('native-interactive/context', { ...at, ...options })
    status(await context(), 409)
    const delivered = await dispatch()
    assert.equal(delivered.outcomes.filter((o) => o.result === 'enqueued').length, 1)
    const commandBatch = await w.runtime.call('commands?after=0&waitMs=0')
    status(commandBatch, 200)
    const command = commandBatch.json<{ commands: { command: RuntimeCommand }[] }>().commands[0]?.command
    assert.ok(command?.kind === 'create')
    assert.deepEqual(command.payload, { role, route })
    assert.deepEqual(command.binding, {
      projectId: w.projectId,
      resourceId: run.resource.resourceId,
      runtimeUnitId: w.runtime.runtimeUnitId,
      goalId: run.goalId,
      goalRevision: 1,
      authorityEpoch: 1,
      attemptId: at.attemptId,
    })

    const read = await context()
    status(read, 200)
    assert.deepEqual(read.json<NativeInteractiveContextReply>(), {
      runId: run.id,
      brief: run.brief,
      allowance: { capUsd: '0.400000', committedUsd: '0.000000' },
    })
    const page = await context({ sourceId: w.brief.sourceId })
    status(page, 200)
    assert.equal(page.json<ResearchSourcePage>().text, w.stored)
    assert.equal(sha(page.json<ResearchSourcePage>().text), w.brief.sha256)
    const note = await context({ sourceId: w.note.sourceId })
    status(note, 200)
    assert.equal(note.json<ResearchSourcePage>().text, w.noteText)
    const preview = await context({ sourceId: w.brief.sourceId, offset: 2, limit: 6 })
    status(preview, 200)
    assert.deepEqual(preview.json<ResearchSourcePage>(), {
      sourceId: w.brief.sourceId,
      text: w.stored.slice(2, 8),
      offset: 2,
      nextOffset: 8,
      totalChars: w.stored.length,
      truncated: true,
    })
    status(await context({ sourceId: w.clone.sourceId }), 422)
    status(await w.otherRuntime.call('native-interactive/context', at), 422)
    status(await w.runtime.call('research/context', at), 403)

    const charge = { ...at, callId: 'fixture-call', provider, kind: 'model', amountUsd: 0.1 }
    const reserve = (update?: object) => w.runtime.call('native-interactive/reserve', { ...charge, ...update })
    status(await reserve({ provider: 'unqualified' }), 422)
    status(await reserve({ kind: 'search', query: 'sealed' }), 422)
    status(await reserve({ purpose: 'partial_result' }), 422)
    status(await reserve({ amountUsd: 0.41 }), 409)
    const reserved = await reserve()
    status(reserved, 200)
    const { reservationId } = reserved.json<ResearchReservation>()
    assert.equal((await reserve()).body, reserved.body)

    // This is the entire model substitute. No provider or HTTP endpoint is constructed.
    let localCalls = 0
    const localModel = () => {
      localCalls++
      return { inputTokens: 100, outputTokens: 10 }
    }
    const usage = localModel()
    const settle = () => w.runtime.call('native-interactive/settle', { ...at, reservationId, outcome: 'uncertain' })
    status(
      await w.runtime.call('native-interactive/settle', {
        ...at,
        reservationId,
        outcome: 'settled',
        costUsd: 0.00012,
        usage: { provider, model, ...usage },
      }),
      422,
    )
    await owner.query('UPDATE sophia.native_interactive_grants SET egress_revoked_at=now() WHERE id=$1', [grantId])
    status(await context(), 409)
    status(await reserve(), 409)
    status(await request(w.path, { payload }), 409)
    const polledAfterRevocation = await w.runtime.call('commands?after=0&waitMs=0')
    status(polledAfterRevocation, 200)
    assert.deepEqual(
      polledAfterRevocation.json<{ commands: { command: RuntimeCommand }[] }>().commands[0]?.command.payload,
      { scrubbed: true },
    )
    const settled = await settle()
    status(settled, 200)
    assert.equal((await settle()).body, settled.body)
    assert.equal((await request(w.path, { payload, key, server: paused })).body, first.body)
    status(await request(`${w.path}/${run.id}`, { server: paused }), 200)

    const replacement = await qualify(w.projectId, w.runtime.runtimeId, w.budgetId, '0.600000')
    await releaseBrief(w, replacement)
    const rotated = await quote(w)
    assert.equal(rotated.state, 'ready')
    assert.equal(rotated.resource.grantId, replacement)
    assert.equal(rotated.resource.capUsd, '0.500000')
    status(await request(w.path, { payload: { ...payload, grantId: replacement } }), 409)
    assert.notEqual(rotated.termsId, payload.termsId)

    const {
      rows: [effects],
    } = await owner.query(
      `SELECT j.kind,a.cap_usd::text,a.spent_usd::text,a.reserved_usd::text,a.uncertain_usd::text,
      a.max_searches,a.max_reads,row.usage,
      (SELECT count(*)::int FROM sophia.native_interactive_runs WHERE project_id=$1) AS runs,
      (SELECT count(*)::int FROM sophia.managed_explore_versions WHERE project_id=$1) AS explore_versions,
      (SELECT count(*)::int FROM sophia.research_reservations WHERE project_id=$1) AS reservations
     FROM sophia.native_interactive_runs r JOIN sophia.jobs j ON (j.project_id,j.id)=(r.project_id,r.task_id)
     JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
     JOIN sophia.research_reservations row ON (row.project_id,row.allowance_id)=(a.project_id,a.id)
     WHERE r.project_id=$1 AND r.id=$2`,
      [w.projectId, run.id],
    )
    assert.deepEqual(effects, {
      kind: 'native_interactive',
      cap_usd: '0.400000',
      spent_usd: '0.000000',
      reserved_usd: '0.000000',
      uncertain_usd: '0.100000',
      max_searches: 0,
      max_reads: 0,
      usage: { schema: 'sophia.native-interactive-accounting.v1', terminalUsage: 'unverified' },
      runs: 1,
      explore_versions: 0,
      reservations: 1,
    })
    assert.equal(localCalls, 1)
    t.diagnostic(
      JSON.stringify({
        receipt: run,
        at,
        command: command.commandId,
        briefBytes: Buffer.byteLength(w.stored),
        excludedSourceId: w.clone.sourceId,
        unreleasedCitedNotePreflight: 'unavailable',
        sourceReleases: provenance.releases,
        race: [first.statusCode, race.statusCode],
        afterRevocation: 'scrubbed',
        reservationId,
        usage,
        rotated: rotated.resource,
        effects,
        localCalls,
        externalCalls: 0,
      }),
    )
  })

  it('closes fresh work and input reads on correction, decision replacement, withdrawal and lost access', async (t) => {
    const w = await fixture()
    await w.runtime.hello()
    const grantId = await fund(w)
    await releaseBrief(w, grantId)
    const quoted = await quote(w)
    assert.equal(quoted.state, 'ready')
    const payload = confirmed(quoted)
    const key = randomUUID()
    const first = await request(w.path, { payload, key })
    status(first, 202)
    const run = first.json<NativeInteractiveReceipt>()
    const at = { attemptId: run.attemptId, nativeSessionId: `sophia-${run.attemptId}` }
    assert.equal((await dispatch()).outcomes.filter((o) => o.result === 'enqueued').length, 1)

    const corrected = await mutation(`${w.mission}/entries/${w.note.entryId}/correction`, {
      kind: 'blocker',
      epistemic: 'reported',
      text: 'Corrected fictional Finch evidence for the next watch.',
    })
    assert.ok(corrected.entryId)
    status(await request(w.path, { payload }), 409)
    status(await w.runtime.call('native-interactive/context', at), 409)
    assert.equal((await request(`${w.path}/${run.id}`)).body, first.body)

    const replacement = await accepted(w.mission, 'Updated fictional Finch decision for the next watch.')
    assert.ok(replacement.missionRevision > payload.missionRevision)
    status(await request(w.path, { payload }), 409)
    assert.equal((await request(w.path, { payload, key, server: paused })).body, first.body)

    assert.deepEqual(await quote(w), { state: 'unavailable' })
    await release(w.projectId, grantId, replacement.sourceId)
    const current = await quote(w)
    assert.equal(current.state, 'ready')
    const currentPayload = confirmed(current)
    const lostLease = await request(w.path, { payload: currentPayload })
    status(lostLease, 202)
    const lostRun = lostLease.json<NativeInteractiveReceipt>()
    await w.runtime.hello()
    status(await request(w.path, { payload: currentPayload }), 409)
    const [lostClaim] = await claimRuntimeOutbox(worker, 'older-worker-fixture', 1)
    assert.ok(lostClaim?.lease_token)
    await assert.rejects(
      worker.query('SELECT sophia.dispatch_runtime_outbox_checked($1,$2,$3)', [
        lostClaim.project_id,
        lostClaim.id,
        lostClaim.lease_token,
      ]),
      { code: 'P0I01' },
    )
    const lostDelivery = await dispatchRuntimeOutbox(worker, lostClaim.project_id, lostClaim.id, lostClaim.lease_token)
    assert.equal(lostDelivery.result, 'denied')
    status(
      await w.runtime.call('native-interactive/context', {
        attemptId: lostRun.attemptId,
        nativeSessionId: `sophia-${lostRun.attemptId}`,
      }),
      422,
    )

    const withdrawal = `${w.mission}/entries/${corrected.entryId}/withdrawal`
    const preview = await request(withdrawal, { actor: admin })
    status(preview, 200)
    const shown = preview.json<MissionWithdrawalPreview>()
    await mutation(withdrawal, {
      previewToken: shown.previewToken,
      expectedAffected: {
        entryIds: shown.entries.map(({ id }) => id),
        decisions: shown.decisions.map(({ id, revision }) => ({ id, revision })),
      },
    })
    status(await request(`${w.path}/${run.id}`), 422)
    status(await request(w.path, { payload, key, server: paused }), 422)

    const visible = await request(`${w.path}/${lostRun.id}`)
    status(visible, 200)
    await owner.query('UPDATE sophia.project_members SET active=false WHERE (project_id,actor_id)=($1,$2)', [
      w.projectId,
      author,
    ])
    status(await request(`${w.path}/${lostRun.id}`), 422)
    t.diagnostic(
      JSON.stringify({
        originalRun: run.id,
        replacedBrief: replacement,
        lostLeaseRun: lostRun.id,
        deniedAfterHello: true,
        olderWorkerInsertGuard: 'P0I01',
        withdrawnRead: 422,
        withdrawnReplay: 422,
        memberRemoved: true,
      }),
    )
  })

  it('excludes a contribution resource from fresh interactive starts and both worker dispatch paths', async () => {
    const w = await fixture()
    await w.runtime.hello()
    await releaseBrief(w, await fund(w))
    const view = await quote(w)
    assert.equal(view.state, 'ready')
    const payload = confirmed(view)
    const key = randomUUID()
    const admitted = await request(w.path, { payload, key })
    status(admitted, 202)
    const run = admitted.json<NativeInteractiveReceipt>()

    const { connectionId } = await withActor(pool, admin, 'write', async (c) => {
      const { accountId } = await contributionWrite<{ accountId: string }>(c, 'account_create', randomUUID(), {
        label: 'Synthetic contribution',
        totalCapUsd: 1,
      })
      const connection = await contributionWrite<{ connectionId: string }>(c, 'connection_create', randomUUID(), {
        accountId,
        label: 'Synthetic connection',
        custodianLabel: 'Disposable test',
      })
      await contributionWrite(c, 'grant_create', randomUUID(), {
        connectionId: connection.connectionId,
        projectId: w.projectId,
        settings: {
          expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
          taskCapUsd: 1,
          totalCapUsd: 1,
          fundingPolicy: 'bounded_total_spend',
          fundingAcknowledgementRef: 'fixture:contribution-acknowledgement',
        },
      })
      return connection
    })
    // Keep ordinary Research readiness and the advertised interactive role to isolate the resource exclusion.
    await owner.query("UPDATE sophia.api_connections SET state='connected',credential_revision=1 WHERE id=$1", [
      connectionId,
    ])
    await owner.query(
      `SELECT sophia.qualify_api_route('research-sol-medium-v1','gpt-6.1-sol','medium',
       'fixture:synthetic-contribution-route',now()+interval '10 minutes')`,
    )
    const contribution = await owner.query(
      `INSERT INTO sophia.api_contribution_runtimes(project_id,resource_id,runtime_id,connection_id,credential_revision)
       SELECT project_id,resource_id,id,$3,1 FROM sophia.runtime_instances WHERE (project_id,id)=($1,$2)`,
      [w.projectId, w.runtime.runtimeId, connectionId],
    )
    assert.equal(contribution.rowCount, 1)
    const {
      rows: [readiness],
    } = await owner.query<{ reason: string | null }>(
      'SELECT sophia.runtime_unavailable(rt) AS reason FROM sophia.runtime_instances rt WHERE (project_id,id)=($1,$2)',
      [w.projectId, w.runtime.runtimeId],
    )
    assert.deepEqual(readiness, { reason: null })
    assert.deepEqual(await quote(w), { state: 'unavailable' })
    status(await request(w.path, { payload }), 409)
    assert.equal((await request(w.path, { payload, key })).body, admitted.body)

    const [claim] = await claimRuntimeOutbox(worker, 'contribution-resource-fixture', 1)
    assert.ok(claim?.lease_token)
    assert.equal(claim.project_id, w.projectId)
    await assert.rejects(
      worker.query('SELECT sophia.dispatch_runtime_outbox_checked($1,$2,$3)', [
        claim.project_id,
        claim.id,
        claim.lease_token,
      ]),
      { code: 'P0I01' },
    )
    const denied = await dispatchRuntimeOutbox(worker, claim.project_id, claim.id, claim.lease_token)
    assert.equal(denied.result, 'denied')
    const commands = await owner.query('SELECT 1 FROM sophia.runtime_commands WHERE (project_id,attempt_id)=($1,$2)', [
      w.projectId,
      run.attemptId,
    ])
    assert.equal(commands.rowCount, 0)
  })

  it('revokes transfer for a still-visible source without invalidating member history or relaying draft text', async (t) => {
    const w = await fixture()
    await w.runtime.hello()
    const grantId = await fund(w)
    await releaseBrief(w, grantId)
    const view = await quote(w)
    assert.equal(view.state, 'ready')
    const payload = confirmed(view)
    const key = randomUUID()
    const start = await request(w.path, { payload, key })
    status(start, 202)
    const run = start.json<NativeInteractiveReceipt>()
    assert.equal((await dispatch()).outcomes.filter((o) => o.result === 'enqueued').length, 1)
    const batch = await w.runtime.call('commands?after=0&waitMs=0')
    status(batch, 200)
    const command = batch.json<{ commands: { command: RuntimeCommand }[] }>().commands[0]?.command
    assert.ok(command?.kind === 'create')
    const at = { attemptId: run.attemptId, nativeSessionId: `sophia-${run.attemptId}` }
    const receipt = await w.runtime.call('receipts', {
      receipts: [
        {
          ...at,
          commandId: command.commandId,
          stage: 'delivered',
          nativeSequence: 1,
          reason: w.stored,
          evidenceRefs: [w.stored],
          observedAt: new Date().toISOString(),
        },
      ],
    })
    status(receipt, 204)
    status(await w.runtime.call('native-interactive/context', { ...at, sourceId: w.note.sourceId }), 200)
    const reserve = await w.runtime.call('native-interactive/reserve', {
      ...at,
      callId: 'unknown-local-fixture',
      provider,
      kind: 'model',
      amountUsd: 0.05,
    })
    status(reserve, 200)
    await owner.query(
      'UPDATE sophia.native_interactive_source_releases SET revoked_at=now() WHERE (project_id,grant_id,source_id)=($1,$2,$3)',
      [w.projectId, grantId, w.note.sourceId],
    )
    const mission = await request(w.mission)
    status(mission, 200)
    assert.ok(mission.json<MissionContext>().entries.some((entry) => entry.id === w.note.entryId))
    assert.deepEqual(await quote(w), { state: 'unavailable' })
    status(await w.runtime.call('native-interactive/context', { ...at, sourceId: w.note.sourceId }), 409)
    status(await w.runtime.call('native-interactive/context', { ...at, sourceId: w.brief.sourceId }), 409)
    assert.equal((await request(w.path, { payload, key, server: paused })).body, start.body)
    assert.equal((await request(`${w.path}/${run.id}`)).body, start.body)

    const observation = { ...at, runtimeUnitId: w.runtime.runtimeUnitId, durable: true }
    status(
      await w.runtime.call('observations', {
        observations: [
          { ...observation, type: 'assistant/message', nativeSeq: 2, data: { text: w.stored } },
          { ...observation, type: 'turn/end', nativeSeq: 3, data: { reason: { kind: 'completed', draft: w.stored } } },
        ],
      }),
      204,
    )
    const {
      rows: [stored],
    } = await owner.query(
      `SELECT j.state, a.uncertain_usd::text, receipt.reason, receipt.evidence_refs,
      (SELECT jsonb_agg(jsonb_build_object('type',n.type,'data',n.data)) FROM sophia.native_observations n
        WHERE (n.project_id,n.binding_id)=(b.project_id,b.id)) AS observations
     FROM sophia.native_interactive_runs r JOIN sophia.jobs j ON (j.project_id,j.id)=(r.project_id,r.task_id)
     JOIN sophia.execution_bindings b ON (b.project_id,b.attempt_id)=(r.project_id,r.attempt_id)
     JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
     JOIN sophia.runtime_receipts receipt ON (receipt.project_id,receipt.runtime_command_id)=(r.project_id,$2)
     WHERE r.project_id=$1 AND r.id=$3`,
      [w.projectId, command.commandId, run.id],
    )
    assert.deepEqual(stored, {
      state: 'succeeded',
      uncertain_usd: '0.050000',
      reason: null,
      evidence_refs: [],
      observations: [{ type: 'turn/end', data: { reason: { kind: 'completed' } } }],
    })
    t.diagnostic(
      JSON.stringify({
        runId: run.id,
        resource: run.resource.resourceId,
        revokedSource: w.note.sourceId,
        revokedSourceRemainsVisible: true,
        modelInputAfterRevocation: 409,
        historicalReplay: 202,
        terminal: stored,
        externalCalls: 0,
      }),
    )
  })

  const completeUsage = {
    input_tokens: 100,
    output_tokens: 10,
    total_tokens: 110,
    input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
    output_tokens_details: { reasoning_tokens: 0 },
  }
  const zeroUsage = { ...completeUsage, input_tokens: 0, output_tokens: 0, total_tokens: 0 }
  const meteringCases = [
    { label: 'missing', usage: undefined, expected: [0, 0] },
    { label: 'input-only', usage: { input_tokens: 100 }, expected: [100, 0] },
    { label: 'explicit zero', usage: zeroUsage, expected: [0, 0] },
    { label: 'full', usage: completeUsage, expected: [100, 10] },
    { label: 'interrupted', usage: undefined, expected: null },
    { label: 'repeated terminal and competing call', usage: completeUsage, expected: [100, 10] },
  ] as const

  /** Original Responses framing sent only over loopback to the real installed pi-ai adapter. */
  async function responsesFixture() {
    let selected: (typeof meteringCases)[number] = meteringCases[0]
    let calls = 0
    const server = createServer((req, res) => {
      assert.equal(req.method, 'POST')
      assert.equal(req.url, '/v1/responses')
      assert.equal(req.headers.authorization, 'Bearer synthetic-interactive-meter')
      req.resume()
      calls++
      const id = `response_fixture_${calls}`
      const text = 'Fictional answer'
      const message = {
        id: `message_fixture_${calls}`,
        type: 'message',
        role: 'assistant',
        status: 'completed',
        content: [{ type: 'output_text', text, annotations: [] }],
      }
      const response = (state: string, output: object[]) => ({
        id,
        object: 'response',
        created_at: 0,
        model,
        status: state,
        output,
      })
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' })
      let seq = 0
      const send = (type: string, fields: object) =>
        res.write(`event: ${type}\ndata: ${JSON.stringify({ type, sequence_number: seq++, ...fields })}\n\n`)
      send('response.created', { response: response('in_progress', []) })
      send('response.output_item.added', { output_index: 0, item: { ...message, status: 'in_progress', content: [] } })
      send('response.output_text.delta', { output_index: 0, item_id: message.id, content_index: 0, delta: text })
      if (selected.label === 'interrupted') return
      send('response.output_item.done', { output_index: 0, item: message })
      const terminal = {
        response: {
          ...response('completed', [message]),
          ...(selected.usage === undefined ? {} : { usage: selected.usage }),
        },
      }
      send('response.completed', terminal)
      if (selected.label === 'repeated terminal and competing call') send('response.completed', terminal)
      res.end()
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    return {
      baseURL: `http://127.0.0.1:${address.port}/v1`,
      count: () => calls,
      select: (variant: (typeof meteringCases)[number]) => {
        selected = variant
      },
      close: () =>
        new Promise<void>((resolve) => {
          server.closeAllConnections()
          server.close(() => resolve())
        }),
    }
  }

  it('keeps the full signed hold across installed Responses usage projections and competing model calls', async (t) => {
    // Load the compiled runtime modules that test:db builds. Lint resolves their types from checked-in source.
    const dist = new URL('../../../packages/dsh-bundle/dist/', import.meta.url)
    const [{ meterInteractiveCall }, { TransportError }] = await Promise.all([
      import(new URL('native-interactive.js', dist).href) as Promise<InteractiveMeteringModule>,
      import(new URL('transport.js', dist).href) as Promise<BundleTransportModule>,
    ])
    const w = await fixture()
    await w.runtime.hello()
    const grantId = await fund(w, '10.000000')
    await releaseBrief(w, grantId)
    const upstream = await responsesFixture()
    const credentialRef = 'SOPHIA_TEST_INTERACTIVE_RESPONSES_KEY'
    const previous = process.env[credentialRef]
    process.env[credentialRef] = 'synthetic-interactive-meter'
    t.after(async () => {
      await upstream.close()
      if (previous === undefined) delete process.env[credentialRef]
      else process.env[credentialRef] = previous
    })
    const call = { provider, model, reasoningEffort: null, maxTokens: 1024 }
    const llm = await composePersonalLlm({
      call,
      routeId: route,
      prices: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 },
      roleDigest: toolDigest,
      payer: w.budgetId,
      owner: author,
      credentialRef,
      profile: {
        api: 'openai-responses',
        apiKeyEnv: credentialRef,
        baseURL: upstream.baseURL,
        models: [{ id: model, name: model, input: ['text'], contextWindow: 4096, maxTokens: 1024 }],
      },
    })
    t.after(() => llm.dispose())
    for (const variant of meteringCases) {
      const view = await quote(w)
      assert.equal(view.state, 'ready')
      const admitted = await request(w.path, { payload: confirmed(view) })
      status(admitted, 202)
      const run = admitted.json<NativeInteractiveReceipt>()
      assert.equal((await dispatch()).outcomes.filter((item) => item.result === 'enqueued').length, 1)
      const at = { attemptId: run.attemptId, nativeSessionId: `sophia-${run.attemptId}` }
      const abort = new AbortController()
      const signal = AbortSignal.any([abort.signal, AbortSignal.timeout(8000)])
      const prepared = await llm.llm.prepareCall({ provider, model, maxTokens: call.maxTokens }, signal)
      upstream.select(variant)
      const upstreamCountBefore = upstream.count()
      const holdAmount = Number(view.resource.capUsd)
      const counts: number[][] = []
      const finishes: string[] = []
      const reservations: { callId: string; id: string }[] = []
      const uncertainRequests: string[] = []
      const consume = async () => {
        for await (const chunk of meterInteractiveCall({
          ...at,
          provider,
          amountUsd: holdAmount,
          signal,
          transport: {
            async interactiveReserve(body) {
              const response = await w.runtime.call('native-interactive/reserve', body)
              if (response.statusCode !== 200)
                throw new TransportError('signed reservation refused', response.statusCode)
              const receipt = response.json<ResearchReservation>()
              reservations.push({ callId: body.callId, id: receipt.reservationId })
              return receipt
            },
            async interactiveSettle(body) {
              const response = await w.runtime.call('native-interactive/settle', body)
              status(response, 200)
              uncertainRequests.push(response.body)
              return response.json<{ reservationId: string; state: 'uncertain'; settledUsd: null }>()
            },
          },
          next: () =>
            prepared.stream({
              ...prepared.config,
              messages: [
                {
                  role: 'user',
                  content: [{ type: 'text', text: 'Synthetic usage observation' }],
                },
              ],
              tools: [],
              signal,
            }),
          refuse: () => {
            throw new Error('signed reservation refused')
          },
          reportUncertainFailure: () => assert.fail('the signed settlement should accept an uncertainty report'),
        })) {
          if (chunk.type === 'usage') counts.push([chunk.usage.inputTokens, chunk.usage.outputTokens])
          if (chunk.type === 'finish') finishes.push(chunk.reason.kind)
          if (variant.label === 'interrupted' && chunk.type === 'text-delta') abort.abort()
        }
      }

      if (variant.label === 'repeated terminal and competing call') {
        const both = await Promise.allSettled([consume(), consume()])
        assert.deepEqual(both.map((item) => item.status).toSorted(), ['fulfilled', 'rejected'])
      } else {
        await consume().catch((error: unknown) => {
          if (variant.label !== 'interrupted' || !abort.signal.aborted) throw error
        })
      }
      assert.equal(upstream.count() - upstreamCountBefore, 1)
      assert.equal(reservations.length, 1)
      const [reservation] = reservations
      assert.ok(reservation)
      assert.equal(uncertainRequests.length, 1)
      const uncertain = { reservationId: reservation.id, state: 'uncertain', settledUsd: null }
      assert.deepEqual(JSON.parse(uncertainRequests[0] ?? ''), uncertain)
      if (variant.expected) {
        assert.deepEqual(counts, [variant.expected])
        assert.deepEqual(finishes, ['stop'])
      } else assert.ok(abort.signal.aborted)

      // The existing reservation can be reconciled, but cannot open a new debit or release the hold.
      const replay = await w.runtime.call('native-interactive/reserve', {
        ...at,
        provider,
        amountUsd: holdAmount,
        callId: reservation.callId,
        kind: 'model',
        purpose: 'call',
      })
      status(replay, 200)
      assert.deepEqual(replay.json<ResearchReservation>(), {
        reservationId: reservation.id,
        state: 'uncertain',
        amountUsd: holdAmount,
        kind: 'model',
        purpose: 'call',
        target: null,
      })
      const repeated = await w.runtime.call('native-interactive/settle', {
        ...at,
        reservationId: reservation.id,
        outcome: 'uncertain',
      })
      status(repeated, 200)
      assert.deepEqual(repeated.json(), uncertain)
      status(
        await w.runtime.call('native-interactive/settle', {
          ...at,
          reservationId: reservation.id,
          outcome: 'settled',
          costUsd: 0,
        }),
        422,
      )
      const next = await w.runtime.call('native-interactive/reserve', {
        ...at,
        provider,
        amountUsd: 0.000001,
        callId: 'new-after-unverified',
        kind: 'model',
        purpose: 'call',
      })
      status(next, 409)
      const {
        rows: [balance],
      } = await owner.query(
        `SELECT a.reserved_usd::text,a.spent_usd::text,a.uncertain_usd::text,s.usage
       FROM sophia.native_interactive_runs r JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
       JOIN sophia.research_reservations s ON (s.project_id,s.allowance_id)=(a.project_id,a.id)
       WHERE r.project_id=$1 AND r.id=$2 AND s.id=$3`,
        [w.projectId, run.id, reservation.id],
      )
      assert.deepEqual(balance, {
        reserved_usd: '0.000000',
        spent_usd: '0.000000',
        uncertain_usd: view.resource.capUsd,
        usage: { schema: 'sophia.native-interactive-accounting.v1', terminalUsage: 'unverified' },
      })
      t.diagnostic(
        JSON.stringify({
          meteringCase: variant.label,
          rawUsage: variant.usage ?? null,
          normalized: counts,
          finishes,
          attemptedCalls: upstream.count() - upstreamCountBefore,
          competingAfterClose: next.statusCode,
          balance,
          run: run.id,
          reservationId: reservation.id,
          externalCalls: 0,
        }),
      )
    }
  })

  it('A96 records exact B1 and a released shared passage while B2 runs, then keeps the observation during the answer', async (t) => {
    const f = await interactiveWorkFixture()
    const { b2, w, runtime, addressed } = f
    assert.deepEqual((await f.check()).json(), { available: false })
    status(await f.ask(), 403)
    await f.qualifyWork(b2.receipt.id, true)
    assert.deepEqual((await f.check()).json(), { available: true })
    assert.deepEqual((await f.check({ ...addressed, passage: null })).json(), { available: true })
    assert.deepEqual((await f.check({ ...addressed, relatedRunId: null })).json(), { available: false })
    assert.deepEqual((await f.check({ ...addressed, manifestSha256: sha('different view') })).json(), {
      available: false,
    })
    assert.deepEqual((await f.check({ ...addressed, relatedRunId: randomUUID() })).json(), { available: false })
    assert.deepEqual((await f.check(addressed, admin)).json(), { available: false })
    status(await f.check(addressed, unrelated), 403)

    const wrongSource = w.clone.sourceId
    assert.ok(wrongSource)
    const wrong = { ...addressed, passage: { messageId: f.message.id, sourceId: wrongSource } }
    assert.deepEqual((await f.check(wrong)).json(), { available: false })
    status(await f.ask(wrong), 403)
    const sent = await atWorkDecision(w.projectId, () => f.ask(addressed, 'scoped-original'))
    status(sent, 202)
    assert.equal((await f.ask(addressed, 'scoped-original', paused)).body, sent.body)
    status(await f.ask({ ...addressed, passage: null }, 'scoped-original'), 409)
    const { reply } = sent.json<ConversationMessageSent>()
    assert.ok(reply)
    const { command, lease } = await f.readCreate(reply.id)
    assert.equal(command.payload.route, interactiveWorkRoute)
    const packet = command.payload.text
    assert.ok(packet)
    assert.match(packet, /Phase: running/)
    assert.match(packet, /Work observed at [0-9T:.Z-]+/)
    assert.ok(packet.includes(relatedRevisionLine))
    assert.ok(!packet.includes('Related result version:'))
    for (const included of [
      b2.commit.result.versionId,
      addressed.manifestSha256,
      b2.receipt.id,
      b2.receipt.taskId,
      w.noteText,
      w.note.sourceId,
      f.message.id,
      b2.feedback.id,
      addressed.text,
    ]) {
      assert.ok(included && packet.includes(included))
    }
    for (const excluded of [
      b2.feedback.text,
      personalWorkCanary,
      wrongSource,
      b2.commit.result.entrySha256,
      '<html',
      w.stored,
    ]) {
      assert.ok(!packet.includes(excluded))
    }

    const claimed = await atWorkDecision(w.projectId, () => runtime.call('conversation/claim', lease))
    assert.deepEqual(claimed.json(), { result: 'first' })
    const started = await atWorkDecision(w.projectId, () => runtime.call('conversation/go', lease))
    assert.deepEqual(started.json(), { result: 'go' })
    const child = await b2.child.resultTransport()
    const written = await child.interactiveRevisionResult(b2.result)
    status(await b2.terminal(), 204)
    assert.equal(written.result.parentVersionId, b2.commit.result.versionId)
    assert.notEqual(written.result.versionId, b2.commit.result.versionId)
    assert.deepEqual((await runtime.call('conversation/go', lease)).json(), { result: 'go' })

    const { rows } = await owner.query<{
      body: string
      renderer: string
      included: number
      observed: { related: { phase: string }; versionId: string }
      fragments: Array<{ kind: string; id?: string }>
      projection: number
      privacy: string | null
      sources: string[]
      messages: string[]
    }>(
      `SELECT x.body,x.renderer,x.included,q.snapshot AS observed,v.o_privacy AS privacy,
        x.fragments,q.projection_revision AS projection,
        ARRAY(SELECT source_id FROM sophia.conversation_reply_sources
          WHERE (project_id,reply_id,attempt)=(x.project_id,x.reply_id,x.attempt)) AS sources,
        ARRAY(SELECT message_id FROM sophia.conversation_reply_messages
          WHERE (project_id,reply_id,attempt)=(x.project_id,x.reply_id,x.attempt) ORDER BY seq) AS messages
       FROM sophia.conversation_reply_contexts x JOIN sophia.interactive_work_questions q USING(project_id,reply_id)
       JOIN sophia.conversation_replies r ON (r.project_id,r.id)=(x.project_id,x.reply_id)
       CROSS JOIN LATERAL sophia.conversation_reply_verdict(r,x) v
       WHERE (x.project_id,x.reply_id)=($1,$2)`,
      [w.projectId, reply.id],
    )
    const record = rows[0]
    assert.ok(record)
    assert.equal(record.body, packet)
    assert.equal(record.renderer, 'sophia.interactive-work-context.v1')
    assert.equal(record.observed.versionId, b2.commit.result.versionId)
    assert.equal(record.observed.related.phase, 'running')
    assert.equal(record.projection, 2)
    assert.ok(record.fragments.some(({ id }) => id === 'interactive.related-revision'))
    assert.equal(record.included, 1)
    assert.equal(record.privacy, null)
    assert.deepEqual(record.sources, [w.note.sourceId])
    assert.deepEqual(record.messages, [f.message.id, sent.json<ConversationMessageSent>().message.id])
    assert.ok(!packet.includes(written.result.versionId))
    const sourcePath = `/api/v1/conversations/${addressed.conversationId}/messages/${f.message.id}/withdrawal`
    const discovery = new URLSearchParams({
      conversationId: addressed.conversationId,
      manifestSha256: addressed.manifestSha256,
      relatedRunId: b2.receipt.id,
      includePassages: 'true',
    })
    assert.deepEqual((await request(`${f.path}?${discovery.toString()}`)).json(), {
      available: true,
      passages: [{ messageId: f.message.id, sourceId: w.note.sourceId, text: w.noteText }],
    })
    status(await request(sourcePath, { payload: {} }), 202)
    assert.deepEqual((await request(`${f.path}?${discovery.toString()}`)).json(), { available: true, passages: [] })
    assert.deepEqual((await f.check()).json(), { available: false })
    assert.deepEqual((await f.check({ ...addressed, passage: null })).json(), { available: true })
    const afterWithdrawal = await f.poll()
    assert.deepEqual(afterWithdrawal.find(({ commandId }) => commandId === command.commandId)?.payload, {
      scrubbed: true,
    })
    const closed = await owner.query<{ state: string; scrubbed: boolean }>(
      `SELECT r.state,x.body IS NULL AS scrubbed FROM sophia.conversation_replies r
       JOIN sophia.conversation_reply_contexts x ON (x.project_id,x.reply_id)=(r.project_id,r.id)
       WHERE (r.project_id,r.id)=($1,$2)`,
      [w.projectId, reply.id],
    )
    assert.deepEqual(closed.rows, [{ state: 'cancelled', scrubbed: true }])
    t.diagnostic(
      JSON.stringify({
        kind: 'A96 capture-only Work',
        view: record.observed,
        latestDraft: written.result.versionId,
        providerCalls: 0,
        modelCalls: 0,
        observedPacketSha256: sha(packet),
        packet,
      }),
    )
  })

  it('A97 discovers only an exact qualified Work message and keeps metadata-only questions independent', async (t) => {
    const f = await interactiveWorkFixture()
    const { addressed, w } = f
    const { conversationId, manifestSha256, relatedRunId, passage } = addressed
    assert.ok(relatedRunId && passage)
    const exact = { conversationId, manifestSha256, relatedRunId, includePassages: 'true' }
    const discover = (changes: Record<string, string> = {}, actor = author, path = f.path) =>
      request(`${path}?${new URLSearchParams({ ...exact, ...changes }).toString()}`, { actor })
    const unavailable = { available: false, passages: [] }
    assert.deepEqual((await discover()).json(), unavailable)
    const qualifiedEgressId = await f.qualifyWork()
    const other = await request(f.root + '/conversations', {
      payload: { title: 'Unqualified duplicate of the shared message', text: w.noteText, askSophia: false },
    })
    status(other, 202)
    const control = await request(`/api/v1/conversations/${conversationId}/messages`, {
      payload: { text: 'An already-visible Work note outside the released source set.', askSophia: false },
    })
    status(control, 202)
    assert.deepEqual((await discover()).json(), {
      available: true,
      passages: [{ ...passage, text: w.noteText }],
    })
    const duplicate = await request(`/api/v1/conversations/${conversationId}/messages`, {
      actor: admin,
      payload: { text: w.noteText, askSophia: false },
    })
    status(duplicate, 202)
    const second = duplicate.json<ConversationMessageSent>().message
    const labeled = await discover({ includePassages: 'labeled' })
    status(labeled, 200)
    assert.deepEqual(labeled.json(), {
      available: true,
      passages: [second, f.message].map((message) => ({
        messageId: message.id,
        sourceId: passage.sourceId,
        text: w.noteText,
        post: { number: String(message.seq), postedBy: message.name },
      })),
    })
    assert.deepEqual((await discover()).json(), {
      available: true,
      passages: [second, f.message].map(({ id }) => ({ messageId: id, sourceId: passage.sourceId, text: w.noteText })),
    })
    assert.deepEqual((await discover({ includePassages: 'false' })).json(), { available: true })
    assert.deepEqual((await f.check()).json(), { available: true })
    assert.deepEqual(
      (await discover({ passageMessageId: passage.messageId, passageSourceId: passage.sourceId })).json(),
      {
        available: true,
      },
    )
    assert.deepEqual((await discover({ relatedRunId: randomUUID() })).json(), unavailable)
    assert.deepEqual((await discover({ manifestSha256: sha('different manifest') })).json(), unavailable)
    assert.deepEqual(
      (await discover({ conversationId: other.json<ConversationStarted>().conversation.id })).json(),
      unavailable,
    )
    assert.deepEqual((await discover({}, admin)).json(), unavailable)
    status(await discover({}, unrelated), 403)
    const version = f.b2.commit.result.versionId
    assert.deepEqual((await discover({}, author, f.path.replace(version, randomUUID()))).json(), unavailable)
    status(await discover({}, author, f.path.replace(w.projectId, randomUUID())), 403)

    const unselected = { ...addressed, passage: null }
    const sent = await f.ask(unselected, 'metadata-only-discovery-control')
    status(sent, 202)
    const { reply } = sent.json<ConversationMessageSent>()
    assert.ok(reply)
    const { command } = await f.readCreate(reply.id)
    const packet = command.payload.text
    assert.ok(packet)
    assert.ok(packet.includes('No shared passage was selected.'))
    assert.ok(packet.includes(relatedRevisionLine))
    assert.ok(!packet.includes(w.noteText) && !packet.includes(passage.messageId) && !packet.includes(passage.sourceId))
    assert.ok(!packet.includes(personalWorkCanary))

    const sourcePath = `${w.mission}/entries/${w.note.entryId}/withdrawal`
    const preview = await request(sourcePath, { actor: admin })
    status(preview, 200)
    const withdrawal = preview.json<MissionWithdrawalPreview>()
    status(
      await request(sourcePath, {
        actor: admin,
        payload: {
          previewToken: withdrawal.previewToken,
          expectedAffected: {
            entryIds: withdrawal.entries.map(({ id }) => id),
            decisions: withdrawal.decisions.map(({ id, revision }) => ({ id, revision })),
          },
        },
      }),
      202,
    )
    const withdrawn = await discover()
    status(withdrawn, 200)
    assert.deepEqual(withdrawn.json<{ passages: unknown[] }>().passages, [])
    status(await f.ask(), 403)
    await owner.query('SELECT sophia.revoke_interactive_work_egress($1,$2)', [w.projectId, qualifiedEgressId])
    assert.deepEqual((await discover()).json(), unavailable)
    const replay = await f.ask(unselected, 'metadata-only-discovery-control')
    status(replay, 202)
    assert.equal(replay.json<ConversationMessageSent>().message.id, sent.json<ConversationMessageSent>().message.id)
    assert.equal(replay.json<ConversationMessageSent>().reply?.id, reply.id)
    t.diagnostic(
      JSON.stringify({ kind: 'A97 exact scoped discovery and metadata-only capture', packet, providerCalls: 0 }),
    )
  })

  it('A96 caches no authority in a metadata-only create and preserves the exact original receipt after revocation', async (t) => {
    const f = await interactiveWorkFixture()
    const body = { ...f.addressed, relatedRunId: null, passage: null }
    const egressId = await f.qualifyWork(null)
    assert.deepEqual((await f.check(f.addressed)).json(), { available: false })
    status(await f.ask(f.addressed, 'unqualified-related-prototype'), 403)
    const sent = await f.ask(body, 'revoke-cached-prototype')
    status(sent, 202)
    const { reply } = sent.json<ConversationMessageSent>()
    assert.ok(reply)
    const { command, lease } = await f.readCreate(reply.id)
    assert.match(command.payload.text ?? '', /Only the original run’s stage is established here/)
    assert.match(command.payload.text ?? '', /No shared passage was selected/)
    assert.ok(!command.payload.text?.includes(f.b2.receipt.id))
    assert.ok(!command.payload.text?.includes(relatedRevisionLine))
    t.diagnostic(
      JSON.stringify({ kind: 'A103 original-only packet', packet: command.payload.text, deniedRelated: 403 }),
    )
    assert.ok(!command.payload.text?.includes(f.w.noteText))
    await owner.query('SELECT sophia.revoke_interactive_work_egress($1,$2)', [f.w.projectId, egressId])
    assert.deepEqual((await f.check(body)).json(), { available: false })
    assert.deepEqual((await f.poll()).find(({ commandId }) => commandId === command.commandId)?.payload, {
      scrubbed: true,
    })
    status(await f.runtime.call('conversation/claim', lease), 403)
    const held = await f.runtime.call('conversation/go', lease)
    status(held, 200)
    assert.deepEqual(held.json(), { result: 'refused', code: 'lease_mismatch' })
    status(await f.ask(body), 403)
    assert.equal((await f.ask(body, 'revoke-cached-prototype')).body, sent.body)
    const { rows } = await owner.query<{ executions: number; reservations: number }>(
      `SELECT (SELECT count(*)::int FROM sophia.conversation_executions WHERE project_id=$1) AS executions,
        (SELECT count(*)::int FROM sophia.conversation_reservations WHERE project_id=$1) AS reservations`,
      [f.w.projectId],
    )
    assert.deepEqual(rows, [{ executions: 0, reservations: 0 }])
    status(await request(f.root + '/leave', { payload: {} }), 200)
    status(await f.ask(body, 'revoke-cached-prototype'), 403)
  })

  for (const boundary of ['ask', 'claim', 'go'] as const) {
    for (const expiring of ['scoped egress', 'Work reply grant'] as const) {
      it(`A96 checks ${expiring} expiry after the ${boundary} project lock wait`, async (t) => {
        const expireEgress = expiring === 'scoped egress'
        // Claim and GO need a captured create first. The ordinary worker deliberately defers its first dispatch.
        const lifetime = boundary === 'ask' ? 4_000 : 12_000
        const f = await interactiveWorkFixture(expireEgress ? undefined : lifetime)
        const body = { ...f.addressed, relatedRunId: null, passage: null }
        const projectId = f.w.projectId
        const egressId = await f.qualifyWork(null, false, expireEgress ? lifetime : undefined)
        const { rows } = await owner.query<{ expires_at: Date }>(
          `SELECT LEAST(e.expires_at,g.expires_at) AS expires_at
           FROM sophia.interactive_work_egress e JOIN sophia.conversation_grants g
            ON (g.project_id,g.lineage_id,g.grant_revision)=(e.project_id,e.grant_lineage,e.grant_revision)
           WHERE (e.project_id,e.id)=($1,$2)`,
          [projectId, egressId],
        )
        const expiresAt = rows[0]?.expires_at
        assert.ok(expiresAt)
        assert.deepEqual((await f.check(body)).json(), { available: true })
        const key = 'work-question-inside-lock'
        const send = () => f.ask(body, key)
        if (boundary === 'ask') {
          status(await atWorkDecision(projectId, send, expiresAt), 403)
          status(await send(), 403)
        } else {
          const sent = await send()
          status(sent, 202)
          const { reply } = sent.json<ConversationMessageSent>()
          assert.ok(reply)
          const { command, lease } = await f.readCreate(reply.id)
          const claim = () => f.runtime.call('conversation/claim', lease)
          if (boundary === 'claim') {
            status(await atWorkDecision(projectId, claim, expiresAt), 403)
          } else {
            assert.deepEqual((await claim()).json(), { result: 'first' })
            status(await atWorkDecision(projectId, () => f.runtime.call('conversation/go', lease), expiresAt), 403)
          }
          status(await f.ask(body), 403)
          const replay = await send()
          status(replay, 202)
          assert.equal(replay.body, sent.body, 'same key only reads the original receipt')
          assert.deepEqual((await f.poll()).find(({ commandId }) => commandId === command.commandId)?.payload, {
            scrubbed: true,
          })
        }
        assert.deepEqual((await f.check(body)).json(), { available: false })
        const counts = await owner.query<{ receipts: number; execution: string[]; reservations: number }>(
          `SELECT (SELECT count(*)::int FROM sophia.interactive_work_questions WHERE project_id=$1) AS receipts,
            ARRAY(SELECT outcome FROM sophia.conversation_executions WHERE project_id=$1) AS execution,
            (SELECT count(*)::int FROM sophia.conversation_reservations WHERE project_id=$1) AS reservations`,
          [projectId],
        )
        assert.deepEqual(counts.rows, [
          { receipts: boundary === 'ask' ? 0 : 1, execution: boundary === 'go' ? ['claimed'] : [], reservations: 0 },
        ])
        t.diagnostic(JSON.stringify({ boundary, expiring, ...counts.rows[0], providerCalls: 0 }))
      })
    }
  }

  it('A96 records the same scoped renderer through the fixed worker login', async () => {
    const f = await interactiveWorkFixture()
    await f.qualifyWork()
    const oldLogin = db.assemblerRole
    assert.ok(oldLogin && /^[a-z0-9_]+$/.test(oldLogin))
    await owner.query(`REVOKE sophia_conversation_assembler FROM ${oldLogin}`)
    await Promise.all([app.close(), paused.close(), childAdmission.close()])
    await Promise.all([pool.end(), worker.end()])
    await owner.query('SELECT sophia.conversation_mark_fixed_assembly_cutover()')
    await openInteractiveFixtureServers()
    const enabled = await owner.query<{ enabled: boolean }>(
      'SELECT sophia.conversation_enable_fixed_assembly() AS enabled',
    )
    assert.deepEqual(enabled.rows, [{ enabled: true }])
    try {
      const sent = await f.ask()
      status(sent, 202)
      const { reply } = sent.json<ConversationMessageSent>()
      assert.ok(reply)
      const { command } = await f.readCreate(reply.id, 'fixed')
      assert.match(command.payload.text ?? '', /# Explicit prototype question/)
      assert.ok(command.payload.text?.includes(f.w.noteText))
      assert.ok(!command.payload.text?.includes(f.b2.feedback.text))
    } finally {
      await owner.query('SELECT sophia.conversation_disable_fixed_assembly()')
      await owner.query(`GRANT sophia_conversation_assembler TO ${oldLogin}`)
    }
  })
  it('publishes the admitted Finch child once and keeps the original B1 feedback and full uncertain hold', async (t) => {
    const b2 = await openFinchChild()
    const originalPackage = await request(b2.versionPath + '/source-package')
    status(originalPackage, 200)
    status(await b2.child.call(revisionResultCommand, b2.result), 409)
    status(await b2.deliver(), 204)
    status(await b2.w.runtime.call(revisionResultCommand, b2.result), 409)
    status(
      await b2.w.runtime.call(revisionResultCommand, { ...b2.sample.result, bindingSha256: b2.result.bindingSha256 }),
      422,
    )
    const { bindingSha256: _bindingSha256, ...rootShape } = b2.result
    status(await b2.child.call(resultCommand, rootShape), 422)
    status(
      await b2.child.call(revisionResultCommand, { ...b2.result, bindingSha256: sha('different child binding') }),
      409,
    )
    status(
      await b2.child.call(revisionResultCommand, {
        ...b2.result,
        direction: { ...b2.result.direction, id: randomUUID() },
      }),
      422,
    )
    const held = await b2.reserve('fictional-child-call')
    status(held, 200)
    const { reservationId } = held.json<ResearchReservation>()
    status(await b2.child.call(revisionResultCommand, b2.result), 409)
    status(await b2.child.call('native-interactive/settle', { ...b2.at, reservationId, outcome: 'uncertain' }), 200)
    const ledgerBefore = await childResultLedger(b2)
    assert.equal(ledgerBefore.held, '0.050000')
    assert.deepEqual(ledgerBefore.reservation, [{ id: reservationId, state: 'uncertain', actual: null }])
    await losePostAcknowledgement(`/v1/runtime/${revisionResultCommand}`, async (origin) =>
      (await b2.child.resultTransport(origin)).interactiveRevisionResult(b2.result),
    )
    const runtime = await b2.child.resultTransport()
    const [published, duplicate] = await Promise.all([
      runtime.interactiveRevisionResult(b2.result),
      runtime.interactiveRevisionResult(b2.result),
    ])
    assert.deepEqual(duplicate, published)
    assert.deepEqual(published.accounting, { state: 'unverified', heldUsd: '0.050000' })
    status(await b2.child.call(revisionResultCommand, { ...b2.result, changeSummary: 'Conflicting replay' }), 409)
    status(await b2.reserve('post-commit'), 409)
    status(await b2.terminal(), 204)
    assert.deepEqual(await runtime.interactiveRevisionResult(b2.result), published)
    assert.deepEqual(await childResultLedger(b2), { ...ledgerBefore, versions: 2, results: 2 })
    const reopened = await verifyFinchChildReadback(b2, published)
    assert.equal((await request(b2.versionPath + '/source-package')).body, originalPackage.body)
    const history = await request(b2.versionPath + '/feedback')
    status(history, 200)
    assert.deepEqual(history.json<unknown>(), [b2.feedback])
    assert.equal((await b2.sample.progress()).result?.versionId, b2.target.binding.parent.versionId)
    await owner.query(
      'UPDATE sophia.native_interactive_revision_releases SET revoked_at=now() WHERE (project_id,id)=($1,$2)',
      [b2.w.projectId, reopened.releaseId],
    )
    status(await request(reopened.item + '/source-package'), 404)
    assert.equal((await reopened.document()).status, 404)
    status(await request(b2.progressPath), 422)
    status(await b2.child.call(revisionResultCommand, b2.result), 409)
    assert.equal((await request(b2.versionPath + '/source-package')).body, originalPackage.body)
    assert.deepEqual(await childResultLedger(b2), { ...ledgerBefore, versions: 2, results: 2 })
    t.diagnostic(
      JSON.stringify({
        kind: 'signed same-session Finch B2',
        receipt: published,
        lostAcknowledgement: true,
        held: ledgerBefore.held,
        rootFeedbackId: b2.feedback.id,
        sourceOnlyRevocation: true,
        modelCalls: 0,
      }),
    )
  })

  it('withholds Finch B2 after a generic terminal event or a revoked approved input', async () => {
    const ended = await openFinchChild()
    status(await ended.deliver(), 204)
    status(await ended.terminal(), 204)
    status(await ended.child.call(revisionResultCommand, ended.result), 409)
    const observed = await request(ended.progressPath)
    status(observed, 200)
    assert.equal(observed.json<NativeInteractiveProgress>().stage, 'ended_without_result')
    const stale = await openFinchChild()
    status(await stale.deliver(), 204)
    await owner.query(
      'UPDATE sophia.native_interactive_source_releases SET revoked_at=now() WHERE (project_id,grant_id,source_id)=($1,$2,$3)',
      [stale.w.projectId, stale.childGrant, stale.target.binding.parent.files.source.sourceId],
    )
    status(await stale.child.call(revisionResultCommand, stale.result), 409)
    assert.equal((await childResultLedger(stale)).versions, 1)
    status(await request(stale.versionPath + '/source-package'), 200)
  })

  it('rejects member credentials and client-selected lineage on the signed B2 result route', async () => {
    const sample = await openFinch()
    const { w, result } = sample
    const path = 'native-interactive/revision-result'
    const bindingSha256 = sha('unadmitted target')
    const effectsBefore = await revisionEffects(sample)
    const member = await app.inject({
      method: 'POST',
      url: `/v1/runtime/${path}`,
      headers: {
        authorization: `Bearer ${await signedActor(author)}`,
        'x-sophia-runtime-unit': w.runtime.runtimeUnitId,
        'x-sophia-bridge-instance': randomUUID(),
        'x-sophia-bridge-protocol': '1',
      },
      payload: { ...result, bindingSha256 },
    })
    const { rows } = await owner.query<{ installed: boolean }>(
      "SELECT to_regprocedure('sophia.runtime_native_interactive_revision_result(bytea,text,text,jsonb,bytea,bytea)') IS NOT NULL AS installed",
    )
    const installed = rows[0]?.installed
    status(member, installed ? 401 : 503)
    status(await w.runtime.call(path, result), 422)
    status(await w.runtime.call(path, { ...result, bindingSha256, parentVersionId: randomUUID() }), 422)
    status(await w.runtime.call(path, { ...result, bindingSha256 }), installed ? 422 : 503)
    assert.deepEqual(await revisionEffects(sample), effectsBefore)
  })

  it('retains the signed sourced native pair with exact Research and preserves the B revision lineage', async (t) => {
    const prepared = await prepareFinch({ tools: resultToolDigest })
    const { w, grantId, payload, key } = prepared
    const { input, text } = await publishPairResearch(w)
    const eligibility = sourcedEligibilityCheck(prepared, input)
    const startSourced = (sourcedInput: object = input) =>
      request(w.path, { payload: { ...payload, sourcedInput }, key })
    const beforeStart = await sourcedStartEffects(w.projectId)
    await eligibility.check(false)
    status(await startSourced(), 422)
    assert.deepEqual(await sourcedStartEffects(w.projectId), beforeStart)
    await release(w.projectId, grantId, input.sourceId)
    await assertSourcedEligibilityBoundaries(prepared, eligibility)
    await owner.query("UPDATE sophia.runtime_instances SET seen_at=now()-interval '2 minutes' WHERE id=$1", [
      w.runtime.runtimeId,
    ])
    await eligibility.check(false)
    status(await startSourced(), 409)
    await owner.query('UPDATE sophia.runtime_instances SET seen_at=now() WHERE id=$1', [w.runtime.runtimeId])
    await eligibility.check(true)
    status(await request(w.path, { payload: { ...payload, sourcedInput: input }, key, server: paused }), 503)
    status(await request(w.path, { payload: { ...payload, sourcedInput: input }, key, actor: admin }), 409)
    status(await startSourced({ ...input, grantId }), 422)
    status(await startSourced({ ...input, citationA: w.clone.sourceId }), 422)
    assert.deepEqual(await sourcedStartEffects(w.projectId), beforeStart)
    const [admission, replay] = await Promise.all([startSourced(), startSourced()])
    status(admission, 202)
    status(replay, 202)
    assert.deepEqual(replay.json(), admission.json())
    status(await startSourced({ ...input, citationA: input.citationB }), 409)
    status(await request(w.path, { payload, key }), 409)
    assert.deepEqual(await queuedSourcedStarts(w.projectId), [
      {
        runId: admission.json<NativeInteractiveReceipt>().id,
        sameWrite: true,
        citationA: input.citationA,
        citationB: input.citationB,
      },
    ])
    const sample = await dispatchFinch(prepared, admission)
    const { run, attempt, result } = sample
    status(await w.runtime.call(resultCommand, result), 409)

    const html =
      '<!doctype html><main><button id="assign">Assign now</button><output id="status"></output><script>document.getElementById("assign").onclick=()=>document.getElementById("status").textContent="Assigned by shore"</script></main>'
    const pair = {
      b: result,
      a: {
        direction: {
          id: randomUUID(),
          label: 'Shore assigns first',
          firstActor: 'Shore analyst',
          nextStep: 'Assign immediately',
          rationale: 'Route the fault from the shore queue.',
          tradeoff: 'The vessel gets the assignment later.',
          steps: [
            { id: 'assign', label: 'Assign', lane: 'shore' },
            { id: 'read', label: 'Read assignment', lane: 'vessel' },
          ],
          edges: [{ from: 'assign', to: 'read' }],
        },
        entry: { text: html, sha256: sha(html) },
        changeSummary: 'The shore analyst can assign immediately.',
      },
      research: input,
    } satisfies NativeSourcedExploreResultRequest
    const path = 'native-interactive/sourced-result'
    const context = 'native-interactive/sourced-context'
    status(await w.runtime.call(path, pair), 409)
    const fetched = await w.runtime.call(context, attempt)
    status(fetched, 200)
    assert.deepEqual(fetched.json(), {
      ...input,
      text,
      runId: run.id,
      briefSha256: result.briefSha256,
      sourceDigest: result.sourceDigest,
    })
    status(await w.runtime.call(path, { ...pair, research: { ...input, sha256: sha('wrong research') } }), 409)
    status(await w.runtime.call(path, { ...pair, a: { ...pair.a, entry: result.export } }), 422)
    const committed = await w.runtime.call(path, pair)
    status(committed, 200)
    const receipt = committed.json<NativeInteractiveResultReceipt>()
    assert.deepEqual((await w.runtime.call(path, pair)).json(), receipt)
    status(await w.runtime.call(path, { ...pair, a: { ...pair.a, changeSummary: 'Different A' } }), 409)
    const retainedStartReplay = await startSourced()
    status(retainedStartReplay, 202)
    assert.deepEqual(retainedStartReplay.json(), admission.json())
    const session = `/api/v1/projects/${w.projectId}/explore/sessions/${receipt.result.sessionId}`
    const scoped = await request(session + '/sourced-pair')
    status(scoped, 200)
    const read = scoped.json<SourcedExplorePair>()
    const [a, b] = read.directions
    assert.deepEqual(
      [a.id, b.id, read.selectedDirectionId],
      [pair.a.direction.id, result.direction.id, result.direction.id],
    )
    assert.equal(a.research.sha256, input.sha256)
    assert.equal(b.research.citationSourceId, input.citationB)
    assert.ok(a.preview && b.preview)
    const alternative = await request(`${session}/versions/${a.preview.versionId}/preview-permits`, {
      payload: { entrySha256: a.preview.entrySha256, manifestSha256: a.preview.manifestSha256 },
    })
    status(alternative, 200)
    const content = previewContent()
    const preview = await content(new Request(alternative.json<{ url: string }>().url))
    assert.equal(preview.status, 200)
    assert.equal(await preview.text(), html)
    const b1 = `${session}/versions/${b.preview.versionId}`
    const mint = await request(b1 + '/feedback/preview-permits', {
      payload: { entrySha256: b.preview.entrySha256, manifestSha256: b.preview.manifestSha256 },
    })
    status(mint, 200)
    const permit = parseManagedExploreFeedbackPreviewPermit(mint.json<unknown>())
    const document = await content(
      new Request(new URL('document.html', permit.url), {
        headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
      }),
    )
    assert.equal(document.status, 200)
    const behavior: unknown = JSON.parse(result.behaviorContract)
    assert.ok(
      behavior &&
        typeof behavior === 'object' &&
        'revisionRequest' in behavior &&
        typeof behavior.revisionRequest === 'string',
    )
    const feedback = await request(b1 + '/feedback', {
      payload: {
        text: behavior.revisionRequest,
        target: {
          scope: 'version',
          viewId: permit.viewId,
          manifestSha256: permit.manifestSha256,
          entrySha256: permit.entrySha256,
        },
      },
    })
    status(feedback, 202)
    const b2 = await openFinchChild(
      savedFinchTarget(sample, receipt, parseManagedExploreFeedback(feedback.json<unknown>())),
    )
    status(await b2.deliver(), 204)
    const b2Html = await finchFile('B2-precision.html')
    const b2File = { text: b2Html, sha256: sha(b2Html) }
    const retained = await b2.child.call(revisionResultCommand, {
      ...b2.result,
      source: b2File,
      export: b2File,
      componentIds: ['vessel_response', 'explanation_label'],
    })
    status(retained, 200)
    const child = retained.json<NativeInteractiveRevisionResultReceipt>()
    assert.equal(child.result.parentVersionId, b.preview.versionId)
    assert.equal(child.result.lineageRevision, 2)
    const current = await request(session + '/sourced-pair')
    status(current, 200)
    assert.deepEqual(
      current.json<SourcedExplorePair>().directions.map((d) => d.preview?.versionId),
      [a.preview.versionId, child.result.versionId],
    )
    status(await request(b1 + '/feedback'), 200)
    const base = child.result
    const basePath = `${session}/versions/${base.versionId}`
    const baseMint = await request(basePath + '/feedback/preview-permits', {
      payload: { entrySha256: base.entrySha256, manifestSha256: base.manifestSha256 },
    })
    status(baseMint, 200)
    const basePermit = parseManagedExploreFeedbackPreviewPermit(baseMint.json<unknown>())
    const baseDocument = await content(
      new Request(new URL('document.html', basePermit.url), {
        headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
      }),
    )
    assert.equal(baseDocument.status, 200)
    const exactSession = await request(session)
    status(exactSession, 200)
    const approved = await request(session + '/approvals', {
      payload: {
        prototypeVersionId: base.versionId,
        expectedManifestDigest: base.manifestSha256,
        expectedSessionRevision: exactSession.json<NativeInteractiveExploreSession>().revision,
        acceptanceCriteria: b2.result.acceptanceCriteria,
        viewId: basePermit.viewId,
      },
    })
    status(approved, 200)
    const edit = basePath + '/precision-edit/explanation_label'
    const selection = await request(edit)
    status(selection, 200)
    const selected = selection.json<ManagedExplorePrecisionSelection>()
    assert.deepEqual(selected.before, { text: 'Vessel explanation', spacingPx: 24 })
    const patch = { base: selected.base, after: { text: 'Explain this handoff', spacingPx: 16 } }
    const edited = await request(edit + '/preview', { payload: patch })
    status(edited, 200)
    const draft = edited.json<ManagedExplorePrecisionDraft>()
    const save = await request(edit + '/save', {
      payload: { patch, previewEntrySha256: draft.entrySha256, confirmed: true },
    })
    status(save, 200)
    const b3 = save.json<ManagedExplorePrecisionReceipt>()
    assert.equal(b3.parentVersionId, base.versionId)
    assert.equal(b3.lineageRevision, 3)
    const expanded = await request(session)
    status(expanded, 200)
    assert.deepEqual(
      expanded.json<NativeInteractiveExploreSession>().approvals.map((approval) => approval.versionId),
      [base.versionId],
    )
    const final = await request(session + '/sourced-pair')
    status(final, 200)
    assert.deepEqual(
      final.json<SourcedExplorePair>().directions.map((d) => d.preview?.versionId),
      [a.preview.versionId, b3.versionId],
    )

    const originalFeedback = await request(b1 + '/feedback')
    status(originalFeedback, 200)
    assert.deepEqual(originalFeedback.json(), [feedback.json()])
    assert.equal((await content(new Request(permit.url))).status, 200)
    await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','fixture:sourced-native-pair')", [
      w.projectId,
    ])
    const opening = await request(`/api/v1/projects/${w.projectId}/conversations`, {
      payload: { title: 'Fictional Finch sourced Work', text: w.noteText, askSophia: false },
    })
    status(opening, 202)
    const { conversation } = opening.json<ConversationStarted>()
    await withStockServer(
      {
        SOPHIA_API_DATABASE_URL: db.apiUrl,
        SUPABASE_JWT_ISSUER: issuer,
        SUPABASE_JWT_SECRET: secret,
        SOPHIA_CONVERSATIONS: 'on',
        SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH: 'on',
        SOPHIA_SOURCED_EXPLORE: 'on',
        SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: author,
        SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: w.projectId,
        SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: conversation.id,
      },
      async (stockOrigin) => {
        assert.equal((await fetch(stockOrigin + '/ready', { signal: AbortSignal.timeout(5000) })).status, 200)
        const headers = { authorization: `Bearer ${await signedActor(author)}` }
        const readStockPair = () =>
          fetch(stockOrigin + session + '/sourced-pair', { headers, signal: AbortSignal.timeout(5000) })
        const stockPair = await readStockPair()
        assert.equal(stockPair.status, 200)
        assert.equal(stockPair.headers.get('cache-control'), 'private, no-store')
        assert.deepEqual(await stockPair.json(), final.json())
        const stockEligibility = await fetch(stockOrigin + eligibility.path, {
          method: 'POST',
          headers: { ...headers, 'content-type': 'application/json' },
          body: JSON.stringify(eligibility.payload),
          signal: AbortSignal.timeout(5000),
        })
        assert.equal(stockEligibility.status, 404, 'the sourced stock opt-in alone leaves native admission off')
        const releaseUpdate = await owner.query(
          'UPDATE sophia.native_interactive_source_releases SET revoked_at=now() WHERE (project_id,grant_id,source_id)=($1,$2,$3)',
          [w.projectId, grantId, input.sourceId],
        )
        assert.equal(releaseUpdate.rowCount, 1)
        const denied = await readStockPair()
        assert.equal(denied.status, 404)
        assert.doesNotMatch(await denied.text(), new RegExp(input.sourceId, 'u'))
      },
    )
    status(await request(session + '/sourced-pair'), 404)
    const afterRevocation = await sourcedStartEffects(w.projectId)
    await eligibility.check(false)
    status(await startSourced(), 422)
    status(await request(w.path, { payload: { ...payload, sourcedInput: input }, key: randomUUID() }), 422)
    assert.deepEqual(await sourcedStartEffects(w.projectId), afterRevocation)
    assert.deepEqual(await queuedSourcedStarts(w.projectId), [])
    assert.equal((await content(new Request(permit.url))).status, 404)
    t.diagnostic(
      JSON.stringify({
        projectId: w.projectId,
        runId: run.id,
        sessionId: receipt.result.sessionId,
        brief: read.brief,
        research: input,
        a: a.preview,
        b1: b.preview,
        b2: base,
        b3,
        feedbackId: parseManagedExploreFeedback(feedback.json()).id,
        approvalId: approved.json<ManagedExploreApproval>().id,
        revokedPreviewStatus: 404,
      }),
    )
  })

  it('commits exact Finch B1 from the signed typed transport and reopens its private Explore version', async (t) => {
    const {
      w,
      run,
      result: identity,
      key,
      payload,
      admission,
      terminal,
      progress,
      progressPath,
      grantId,
    } = await openFinch()
    const result = splitFinch(identity)
    const running = await progress()
    status(await request(progressPath, { actor: admin }), 422)
    status(await request(`${w.path}/${run.id}`, { actor: admin }), 422)
    status(await w.runtime.call(resultCommand, { ...result, commandId: randomUUID() }), 409)
    status(await w.runtime.call(resultCommand, { ...result, authorityEpoch: 2 }), 409)
    status(
      await w.runtime.call(resultCommand, { ...result, authorityEpoch: 1, sourceDigest: sha('other source set') }),
      409,
    )
    status(
      await w.runtime.call(resultCommand, { ...result, direction: { ...result.direction, id: randomUUID() } }),
      422,
    )
    status(await w.runtime.call(resultCommand, { ...result, behaviorContract: result.behaviorContract + ' ' }), 422)
    status(await w.runtime.call(resultCommand, { ...result, testVectors: result.testVectors + ' ' }), 422)
    status(await w.runtime.call(resultCommand, { ...result, componentIds: ['missing'] }), 422)
    status(await w.runtime.call(resultCommand, { ...result, export: identity.export }), 422)
    const blockedEntry = identity.export.text.replace('<main>', '<main><img src="https://blocked.invalid/probe">')
    const blocked = { text: blockedEntry, sha256: sha(blockedEntry) }
    status(await w.runtime.call(resultCommand, { ...identity, source: blocked, export: blocked }), 422)
    const dupEntry = identity.export.text.replace('<main>', '<main data-component-id="vessel_response">')
    const duplicate = { text: dupEntry, sha256: sha(dupEntry) }
    status(await w.runtime.call(resultCommand, { ...identity, source: duplicate, export: duplicate }), 422)
    assert.equal((await progress()).stage, 'running')
    const empty = await owner.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM sophia.managed_explore_versions WHERE project_id=$1',
      [w.projectId],
    )
    assert.equal(empty.rows[0]?.count, 0)
    const transport = await w.runtime.resultTransport()
    const [commit, replay] = await Promise.all([
      transport.interactiveResult(result),
      transport.interactiveResult(result),
    ])
    assert.deepEqual(replay, commit)
    const rawReplay = await w.runtime.call(resultCommand, result)
    status(rawReplay, 200)
    assert.equal((await w.runtime.call(resultCommand, result)).body, rawReplay.body)
    assert.equal(commit.stage, 'draft_ready')
    assert.equal(commit.runId, run.id)
    assert.equal(commit.submissionId, result.submissionId)
    assert.equal(commit.result.directionId, result.direction.id)
    assert.equal(commit.result.entrySha256, result.export.sha256)
    assert.ok(commit.revision > running.revision)
    status(await w.runtime.call(resultCommand, { ...result, submissionId: randomUUID() }), 409)
    const changedSource = result.source.text + '\n'
    status(
      await w.runtime.call(resultCommand, {
        ...result,
        source: { text: changedSource, sha256: sha(changedSource) },
      }),
      409,
    )
    status(await terminal(), 204)
    assert.deepEqual(await transport.interactiveResult(result), commit)
    const { submissionId: _submissionId, ...projection } = commit
    assert.deepEqual(await progress(), projection)
    assert.equal((await request(`${w.path}/${run.id}`)).body, admission.body)
    assert.equal((await request(w.path, { payload, key, server: paused })).body, admission.body)

    const snapshot = await request(`/api/v1/projects/${w.projectId}/snapshot`)
    status(snapshot, 200)
    assert.deepEqual(snapshot.json<Snapshot>().nativeInteractiveRuns, [projection])
    assert.deepEqual(parseSnapshot(snapshot.json<unknown>()).nativeInteractiveRuns, [projection])
    assert.ok(!snapshot.json<Snapshot>().goals.some((goal) => goal.id === run.goalId))

    const { sessionId, versionId, manifestSha256, entrySha256, packageSha256 } = commit.result
    const path = `/api/v1/projects/${w.projectId}/explore/sessions/${sessionId}`
    const opened = await request(path)
    status(opened, 200)
    const session = opened.json<NativeInteractiveExploreSession>()
    assert.equal(session.origin, 'native_interactive')
    assert.deepEqual(session.brief, run.brief)
    assert.deepEqual(session.turns, [])
    assert.deepEqual(session.approvals, [])
    assert.equal(session.selectedDirectionId, result.direction.id)
    assert.deepEqual(session.directions, [{ ...result.direction, revision: 1 }])
    assert.deepEqual(
      session.versions.map(
        ({ id, number, parentVersionId, directionId, entrySha256: entryHash, manifestSha256: manifestHash }) => ({
          id,
          number,
          parentVersionId,
          directionId,
          entrySha256: entryHash,
          manifestSha256: manifestHash,
        }),
      ),
      [
        {
          id: versionId,
          number: 1,
          parentVersionId: null,
          directionId: result.direction.id,
          entrySha256,
          manifestSha256,
        },
      ],
    )
    const sourcePath = `${path}/versions/${versionId}/source-package`
    const response = await request(sourcePath)
    status(response, 200)
    const pack = response.json<NativeInteractiveExploreSourcePackage>()
    assert.equal(pack.sha256, packageSha256)
    assert.deepEqual(pack.manifest.brief, run.brief)
    assert.equal(pack.manifest.producer.nativeSessionId, result.nativeSessionId)
    assert.equal(pack.manifest.producer.commandId, result.commandId)
    assert.equal(pack.manifest.producer.attemptId, result.attemptId)
    assert.equal(pack.manifest.producer.resourceId, run.resource.resourceId)
    assert.equal(pack.manifest.producer.routeDigest, run.resource.routeDigest)
    assert.equal(pack.manifest.producer.termsId, run.termsId)
    assert.equal(pack.manifest.producer.executorDigest, closure)
    assert.equal(pack.manifest.producer.model, model)
    assert.equal(pack.manifest.selection, 'B')
    assert.notEqual(pack.manifest.files.source.sourceId, pack.manifest.files.export.sourceId)
    const byRole = pack.manifest.files
    for (const [file, text] of [
      [byRole.source, result.source.text],
      [byRole.export, result.export.text],
      [byRole.behavior, result.behaviorContract],
      [byRole.vectors, result.testVectors],
    ] as const) {
      const read = await request(`${sourcePath}/files/${file.sourceId}`)
      status(read, 200)
      assert.deepEqual(read.json<ManagedExploreSourcePackageContent>(), { file, text })
      assert.equal(file.sha256, sha(text))
    }
    const authoredPath = `${sourcePath}/files/${byRole.source.sourceId}`
    status(await request(authoredPath, { actor: admin }), 404)
    status(await request(authoredPath, { actor: unrelated }), 404)
    status(await request(`${sourcePath}/files/${run.brief.sourceId}`), 404)

    const permitPath = `${path}/versions/${versionId}/preview-permits`
    status(await request(permitPath, { payload: { manifestSha256, entrySha256: sha('other preview') } }), 409)
    status(await request(permitPath, { actor: admin, payload: { manifestSha256, entrySha256 } }), 404)
    const signed = await request(permitPath, { payload: { manifestSha256, entrySha256 } })
    status(signed, 200)
    const permit = signed.json<ManagedExplorePreviewPermit>()
    const token = new URL(permit.url).pathname.split('/')[3]
    status(await app.inject({ url: authoredPath, headers: { authorization: `Bearer ${token}` } }), 401)
    const preview = previewContent()
    const frame = () =>
      new Request(new URL('document.html', permit.url), {
        headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
      })
    const rendered = await preview(frame())
    assert.equal(rendered.status, 200)
    assert.match(rendered.headers.get('content-security-policy') ?? '', /connect-src 'none'.*sandbox allow-scripts$/u)
    assert.match(await rendered.text(), /Simulation · no real assignments/u)
    let revoked = false
    const revokeSource = async () => {
      await owner.query(
        'UPDATE sophia.native_interactive_source_releases SET revoked_at=now() WHERE (project_id,grant_id,source_id)=($1,$2,$3)',
        [w.projectId, grantId, w.note.sourceId],
      )
      revoked = true
    }
    const executable = process.env.SOPHIA_TEST_FINCH_BROWSER?.trim()
    if (executable) {
      const runner = new URL('../../studio/e2e-managed-explore/native-finch-preview.ts', import.meta.url)
      const { exerciseNativeFinchPreview } = (await import(runner.href)) as {
        exerciseNativeFinchPreview: (
          executable: string,
          makeHandler: typeof previewContent,
          url: string,
          entrySha256: string,
        ) => Promise<Record<string, string | boolean>>
      }
      t.diagnostic(
        JSON.stringify(await exerciseNativeFinchPreview(executable, previewContent, permit.url, entrySha256)),
      )
      const studioRunner = new URL('../../studio/e2e-served/native-finch-tasks.ts', import.meta.url)
      const { exerciseNativeFinchTasks } = (await import(studioRunner.href)) as {
        exerciseNativeFinchTasks: (
          executablePath: string,
          fixture: {
            apiOrigin: string
            projectId: string
            title: string
            token: string
            actorId: string
            otherActorId: string
            otherToken: string
            previewOrigin: string
            commit: NativeInteractiveResultReceipt
            revokeSource: () => Promise<void>
          },
        ) => Promise<unknown>
      }
      t.diagnostic(
        JSON.stringify(
          await exerciseNativeFinchTasks(executable, {
            apiOrigin: baseUrl,
            projectId: w.projectId,
            title: snapshot.json<Snapshot>().title,
            token: await signedActor(author),
            actorId: author,
            otherActorId: admin,
            otherToken: await signedActor(admin),
            previewOrigin,
            commit,
            revokeSource,
          }),
        ),
      )
    }

    const { rows } = await owner.query(
      `SELECT j.state AS job,a.state AS attempt,g.status AS goal,
      (SELECT count(*)::int FROM sophia.managed_explore_versions WHERE (project_id,session_id)=($1,$2)) AS versions,
      (SELECT count(*)::int FROM sophia.managed_explore_turns WHERE (project_id,session_id)=($1,$2)) AS legacy_turns
     FROM sophia.jobs j JOIN sophia.work_attempts a ON (a.project_id,a.id)=(j.project_id,j.attempt_id)
     JOIN sophia.goals g ON (g.project_id,g.id)=(a.project_id,a.goal_id) WHERE (j.project_id,j.id)=($1,$3)`,
      [w.projectId, sessionId, run.taskId],
    )
    assert.deepEqual(rows[0], {
      job: 'succeeded',
      attempt: 'accepted',
      goal: 'completed',
      versions: 1,
      legacy_turns: 0,
    })
    t.diagnostic(
      JSON.stringify({
        commit,
        source: byRole.source,
        export: byRole.export,
        evidence: { behavior: byRole.behavior, vectors: byRole.vectors },
        served: rendered.status,
        externalCalls: 0,
      }),
    )

    if (!revoked) await revokeSource()
    status(await w.runtime.call(resultCommand, result), 409)
    status(await request(progressPath), 422)
    status(await request(path), 404)
    status(await request(authoredPath), 404)
    assert.equal((await preview(frame())).status, 404)
    assert.equal((await request(`${w.path}/${run.id}`)).body, admission.body)
  })

  it('approves one exact served native Finch child under current lineage and recovers its signed receipt', async (t) => {
    const b2 = await openFinchChild()
    const { projectId } = b2.w
    const parent = b2.target.binding.parent
    const session = `/api/v1/projects/${projectId}/explore/sessions/${parent.sessionId}`
    const readSession = async () => {
      const read = await request(session)
      status(read, 200)
      return read.json<NativeInteractiveExploreSession>()
    }
    const original = await readSession()
    status(await b2.deliver(), 204)
    const { result } = await (await b2.child.resultTransport()).interactiveRevisionResult(b2.result)
    assert.equal(result.lineageRevision, 2)
    assert.equal((await readSession()).revision, original.revision)
    assert.deepEqual((await readSession()).approvals, [])

    const item = `${session}/versions/${result.versionId}`
    const retained = await request(item + '/source-package')
    status(retained, 200)
    const pack = retained.json<NativeInteractiveRevisionExploreSourcePackage>()
    assert.equal(pack.sha256, result.packageSha256)
    assert.equal(pack.sha256, sha(canonicalJson(pack.manifest)))
    const mint = async (version: { versionId: string; manifestSha256: string; entrySha256: string }) => {
      const { versionId, manifestSha256, entrySha256 } = version
      const res = await request(`${session}/versions/${versionId}/feedback/preview-permits`, {
        payload: { manifestSha256, entrySha256 },
      })
      status(res, 200)
      return parseManagedExploreFeedbackPreviewPermit(res.json<unknown>())
    }
    const preview = previewContent()
    const document = (url: string) =>
      preview(
        new Request(new URL('document.html', url), {
          headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
        }),
      )
    const historical = await mint(parent)
    assert.equal((await document(historical.url)).status, 200)
    const expired = await mint(result)
    assert.equal((await document(expired.url)).status, 200)
    const { viewId, url } = await mint(result)
    const payload: ManagedExploreApprovalRequest = {
      prototypeVersionId: result.versionId,
      expectedManifestDigest: result.manifestSha256,
      expectedSessionRevision: original.revision,
      acceptanceCriteria: ['Only the chief engineer can submit a nonblank explanation before shore assigns.'],
      viewId,
    }
    const approve = (body: ManagedExploreApprovalRequest = payload, key = randomUUID(), actor = author) =>
      request(session + '/approvals', { payload: body, key, actor })
    const expire = (proof: string) =>
      owner.query(
        `UPDATE sophia.managed_explore_preview_permits SET issued_at=now()-interval '11 minutes',
          served_at=now()-interval '3 minutes',expires_at=now()-interval '2 minutes' WHERE token_sha256=$1`,
        [proof],
      )
    await expire(expired.viewId)
    const key = randomUUID()
    const head = await preview(new Request(url, { method: 'HEAD', headers: { origin: studioOrigin } }))
    assert.equal(head.status, 200)
    assert.equal(head.headers.get('x-sophia-preview-entry-sha256'), result.entrySha256)
    status(await approve(payload, key), 409)
    const download = await preview(new Request(url))
    assert.equal(download.status, 200)
    assert.equal(sha(await download.text()), result.entrySha256)
    status(await approve(payload, key), 409)
    status(await approve({ ...payload, viewId: expired.viewId }), 409)
    status(await approve({ ...payload, viewId: historical.viewId }), 409)
    status(await approve({ ...payload, viewId: sha('different view') }), 409)
    const { viewId: _viewId, ...withoutView } = payload
    status(await approve(withoutView), 404)
    status(await approve({ ...payload, expectedManifestDigest: parent.manifestSha256 }), 409)
    status(await approve({ ...payload, expectedSessionRevision: result.lineageRevision }), 409)
    status(
      await approve({
        ...payload,
        prototypeVersionId: parent.versionId,
        expectedManifestDigest: parent.manifestSha256,
        viewId: historical.viewId,
      }),
      404,
    )
    status(await approve(payload, key, admin), 404)
    status(await approve(payload, key, unrelated), 404)
    const rendered = await document(url)
    assert.equal(rendered.status, 200)
    assert.match(await rendered.text(), /chief_engineer/u)
    status(
      await request(item + '/feedback', {
        payload: {
          text: 'The exact child explains the assignment gate.',
          target: { scope: 'version', viewId, manifestSha256: result.manifestSha256, entrySha256: result.entrySha256 },
        },
      }),
      202,
    )
    assert.deepEqual((await readSession()).approvals, [])

    const other = await openFinch()
    const otherBefore = await revisionEffects(other)
    const rootBefore = await revisionEffects(b2.sample)
    const childBefore = await childResultLedger(b2)
    assert.equal(rootBefore.approvals, 0)
    assert.deepEqual(
      [childBefore.reserved, childBefore.held, childBefore.spent, childBefore.reservation],
      ['0.000000', '0.000000', '0.000000', []],
    )
    const [committed, replay] = await Promise.all([approve(payload, key), approve(payload, key)])
    status(committed, 200)
    status(replay, 200)
    const receipt = committed.json<ManagedExploreApproval>()
    assert.deepEqual(replay.json<unknown>(), receipt)
    assert.equal(receipt.versionId, result.versionId)
    assert.equal(receipt.manifestSha256, result.manifestSha256)
    assert.deepEqual(receipt.acceptanceCriteria, payload.acceptanceCriteria)
    assert.deepEqual((await readSession()).approvals, [receipt])
    assert.equal((await readSession()).revision, original.revision)
    status(await approve({ ...payload, viewId: expired.viewId }, key), 409)
    status(await approve(), 409)
    status(await request(`${session}/handoff/${receipt.id}`), 200)

    const { rows: proof } = await owner.query<{ actor_id: string; native_authority: unknown }>(
      `SELECT actor_id,native_authority FROM sophia.managed_explore_approvals
       WHERE (project_id,session_id,id)=($1,$2,$3)`,
      [projectId, result.sessionId, receipt.id],
    )
    assert.equal(proof.length, 1)
    const { rows: expected } = await owner.query<{ authority: unknown }>(
      `SELECT jsonb_build_object(
        'viewId',p.token_sha256,'servedAt',p.served_at,'viewExpiresAt',p.expires_at,'sessionRevision',$6::int,
        'lineageRevision',2,'parentVersionId',c.parent_version_id,'directionId',c.direction_id,
        'entrySourceId',$4::uuid,'entrySha256',p.entry_sha256,'packageSha256',$5::text,
        'runId',r.id,'grantId',r.grant_id,'bindingSha256',c.binding_sha256,'childBriefReleases',r.source_releases,
        'parentBriefReleases',c.binding->'briefSourceReleases','revisionReleases',c.release_binding) AS authority
       FROM sophia.native_interactive_runs r JOIN sophia.native_interactive_revisions c
        ON (c.project_id,c.run_id)=(r.project_id,r.id)
       JOIN sophia.managed_explore_preview_permits p ON p.token_sha256=$3
       WHERE (r.project_id,r.id)=($1,$2)`,
      [projectId, b2.receipt.id, viewId, pack.manifest.files.export.sourceId, result.packageSha256, original.revision],
    )
    assert.equal(expected.length, 1)
    assert.deepEqual(proof[0], { actor_id: author, native_authority: expected[0]?.authority })
    await assert.rejects(
      owner.query('UPDATE sophia.managed_explore_approvals SET native_authority=NULL WHERE id=$1', [receipt.id]),
      { code: '55000' },
    )
    const { rows: downstream } = await owner.query(
      `SELECT
        (SELECT count(*)::int FROM sophia.founder_build_grants WHERE project_id=$1) AS grants,
        (SELECT count(*)::int FROM sophia.founder_build_bindings WHERE project_id=$1) AS bindings,
        (SELECT count(*)::int FROM sophia.founder_build_transfer_grants WHERE project_id=$1) AS "transferGrants",
        (SELECT count(*)::int FROM sophia.founder_build_transfers WHERE project_id=$1) AS transfers,
        (SELECT count(*)::int FROM sophia.founder_build_transfer_returns WHERE project_id=$1) AS returns`,
      [projectId],
    )
    assert.deepEqual(downstream, [{ grants: 0, bindings: 0, transferGrants: 0, transfers: 0, returns: 0 }])
    assert.deepEqual(await revisionEffects(b2.sample), { ...rootBefore, approvals: 1 })
    assert.deepEqual(await childResultLedger(b2), childBefore)
    assert.deepEqual(await revisionEffects(other), otherBefore)

    // A93 only produces B2. Model a later retained, currently invisible head at the publication fence.
    const c = await owner.connect()
    let pending: ReturnType<typeof approve> | undefined
    try {
      await c.query('BEGIN')
      await c.query('SELECT id FROM sophia.projects WHERE id=$1 FOR UPDATE', [projectId])
      pending = approve()
      await awaitProjectFence(c, 1, '^SELECT sophia.approve_managed_explore_version')
      await c.query(
        `INSERT INTO sophia.managed_explore_versions
         SELECT (jsonb_populate_record(v,jsonb_build_object('id',gen_random_uuid(),'number',3,'parent_version_id',v.id))).*
         FROM sophia.managed_explore_versions v WHERE (v.project_id,v.session_id,v.id)=($1,$2,$3)`,
        [projectId, result.sessionId, result.versionId],
      )
      await c.query('COMMIT')
      const fresh = await pending
      status(fresh, 409)
      assert.match(fresh.body, /Stale native prototype lineage/u)
    } finally {
      await c.query('ROLLBACK')
      c.release()
      await pending
    }
    await expire(viewId)
    const recovered = await approve(payload, key)
    status(recovered, 200)
    assert.deepEqual(recovered.json<unknown>(), receipt)
    const releaseId = pack.manifest.revision.feedback.releaseId
    await owner.query(
      'UPDATE sophia.native_interactive_revision_releases SET revoked_at=now() WHERE (project_id,id)=($1,$2)',
      [projectId, releaseId],
    )
    status(await approve(), 404)
    status(await approve(payload, key), 404)
    assert.deepEqual((await readSession()).approvals, [])
    assert.equal((await document(historical.url)).status, 200)
    status(await request(b2.versionPath + '/source-package'), 200)
    const stored = await owner.query(
      'SELECT actor_id,native_authority FROM sophia.managed_explore_approvals WHERE id=$1',
      [receipt.id],
    )
    assert.deepEqual(stored.rows, proof)
    t.diagnostic(
      JSON.stringify({
        projectId,
        sessionId: result.sessionId,
        requestKey: key,
        receipt,
        source: pack.manifest.files.source,
        export: pack.manifest.files.export,
        authority: proof[0],
        childLedger: childBefore,
        build: downstream[0],
      }),
    )
  })

  it('preflights the signed viewer-private precision selection against the project resource catalog', async () => {
    const historical = process.env.SOPHIA_TEST_FINCH_PRECISION_UPGRADE === '1'
    const { child, base, version, session, edit } = await openPrecisionBase(historical ? undefined : authoredFinchB2)
    const { projectId } = child.w
    const { sessionId, versionId, manifestSha256, entrySha256 } = base
    const path = edit + '/question-preflight'
    const select = await request(edit)
    status(select, 200)
    const selected = select.json<ManagedExplorePrecisionSelection>()
    assert.equal(Boolean(selected.base.mappingSha256), !historical)
    if (historical) {
      status(
        await request(path, {
          payload: { base: selected.base, viewId: '0'.repeat(64), selectionRevision: randomUUID() },
        }),
        503,
      )
      await owner.query(await readFile('db/migrations/0183_native_finch_precision_map.sql', 'utf8'))
      await owner.query(await readFile('db/migrations/0184_native_precision_question_preflight.sql', 'utf8'))
      assert.deepEqual((await request(edit)).json<ManagedExplorePrecisionSelection>(), selected)
    }

    const mint = async (target: string, address: { manifestSha256: string; entrySha256: string }) => {
      const issued = await request(target + '/feedback/preview-permits', {
        payload: { manifestSha256: address.manifestSha256, entrySha256: address.entrySha256 },
      })
      status(issued, 200)
      return parseManagedExploreFeedbackPreviewPermit(issued.json<unknown>())
    }
    const show = (url: string) =>
      previewContent()(
        new Request(new URL('document.html', url), {
          headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
        }),
      )
    const permit = await mint(version, { manifestSha256, entrySha256 })
    const body = {
      base: selected.base,
      viewId: permit.viewId,
      selectionRevision: randomUUID(),
    } satisfies ManagedExplorePrecisionQuestionPreflightRequest
    const preflight = (payload: object = body, actor = author) => request(path, { actor, payload })
    status(await preflight(), 409)
    const served = await show(permit.url)
    assert.equal(served.status, 200)
    assert.match(await served.text(), historical ? /Vessel explanation/u : /Spiegazione nave/u)
    status(await app.inject({ method: 'POST', url: path, payload: body }), 401)
    for (const actor of [admin, unrelated]) status(await preflight(body, actor), 404)
    status(await request(path.replace(projectId, randomUUID()), { payload: body }), 404)
    for (const extra of [
      { text: 'Do not accept question text here' },
      { recipientId: admin },
      { after: selected.before },
    ])
      status(await preflight({ ...body, ...extra }), 422)
    const { mappingSha256, ...legacyAddress } = selected.base
    if (mappingSha256) status(await preflight({ ...body, base: legacyAddress }), 409)
    status(await preflight({ ...body, base: { ...selected.base, mappingSha256: '0'.repeat(64) } }), 409)
    status(await preflight({ ...body, base: { ...selected.base, packageSha256: '0'.repeat(64) } }), 409)

    const packageRead = await request(version + '/source-package')
    status(packageRead, 200)
    const { behavior } = packageRead.json<NativeInteractiveRevisionExploreSourcePackage>().manifest.files
    const { rows } = await owner.query<{ id: string; revision: string }>(
      `SELECT e.id,e.revision::text FROM sophia.native_interactive_results x
       JOIN sophia.native_interactive_runs r ON (r.project_id,r.id)=(x.project_id,x.run_id)
       JOIN sophia.native_interactive_grants q ON (q.project_id,q.id)=(r.project_id,r.grant_id)
       JOIN sophia.executor_resources e ON (e.project_id,e.id)=(q.project_id,q.resource_id)
       WHERE (x.project_id,x.session_id,x.version_id)=($1,$2,$3)`,
      [projectId, sessionId, versionId],
    )
    const producer = rows[0]
    assert.ok(producer)
    const countsBefore = await precisionPreflightEffects(projectId)
    const read = await preflight()
    status(read, 200)
    assert.equal(read.headers['cache-control'], 'private, no-store')
    const held = read.json<ManagedExplorePrecisionQuestionPreflight>()
    assert.equal(held.reason, 'viewer_private_runtime_unqualified')
    assert.deepEqual(held.resource, { ...producer, state: 'active', harness: 'dsh', selection: 'prototype_producer' })
    assert.deepEqual(held.context, {
      purpose: 'precision_question',
      audience: 'viewer_private',
      viewerId: author,
      recipientId: author,
      projectId,
      sessionId,
      memberRevision: '1',
      base: selected.base,
      selectionRevision: body.selectionRevision,
      stage: 'retained',
      lineageRevision: 2,
      view: {
        id: permit.viewId,
        servedAt: held.context.view.servedAt,
        expiresAt: held.context.view.expiresAt,
      },
      behavior: {
        sourceId: behavior.sourceId,
        sha256: behavior.sha256,
        rules: [
          'Only the chief engineer may submit the vessel explanation, and it must contain non-whitespace text.',
          'A vessel team member without the chief engineer role and the shore analyst cannot submit the explanation.',
          'The chief engineer cannot assign shore work. The shore analyst can assign only after a valid explanation.',
        ],
      },
    })
    assert.equal(Date.parse(held.context.view.expiresAt), Date.parse(permit.expiresAt))
    assert.ok(Date.parse(held.context.view.servedAt) <= Date.parse(held.observedAt))
    assert.ok(Date.parse(held.observedAt) < Date.parse(held.context.view.expiresAt))
    assert.doesNotMatch(JSON.stringify(held), /<html|Spiegazione nave|spacingPx|credential|payer|approvalRef/u)

    const explicit = await preflight({ ...body, resourceId: producer.id })
    status(explicit, 200)
    assert.deepEqual(explicit.json<ManagedExplorePrecisionQuestionPreflight>().resource, {
      ...held.resource,
      selection: 'explicit',
    })
    const { rows: otherResources } = await owner.query<{ id: string }>(
      'SELECT id FROM sophia.executor_resources WHERE project_id=$1',
      [child.w.otherProject],
    )
    const otherResource = otherResources[0]
    assert.ok(otherResource)
    const missingResources = await Promise.all(
      [randomUUID(), otherResource.id].map((resourceId) => preflight({ ...body, resourceId })),
    )
    missingResources.forEach((missing) => {
      status(missing, 200)
      const decision = missing.json<ManagedExplorePrecisionQuestionPreflight>()
      assert.equal(decision.reason, 'resource_not_found')
      assert.equal(decision.resource, null)
    })
    for (const state of ['needs_connection', 'revoked'] as const) {
      await owner.query(
        'UPDATE sophia.executor_resources SET state=$3, revision=revision+1 WHERE (project_id,id)=($1,$2)',
        [projectId, producer.id, state],
      )
      const changed = await preflight({ ...body, resourceId: producer.id })
      status(changed, 200)
      const decision = changed.json<ManagedExplorePrecisionQuestionPreflight>()
      assert.equal(decision.reason, state === 'revoked' ? 'resource_revoked' : 'resource_needs_connection')
      assert.equal(decision.resource?.state, state)
      assert.notEqual(decision.resource?.revision, producer.revision)
    }
    await owner.query(
      "UPDATE sophia.executor_resources SET state='active', revision=revision+1 WHERE (project_id,id)=($1,$2)",
      [projectId, producer.id],
    )
    assert.deepEqual(await precisionPreflightEffects(projectId), countsBefore)

    const patch = { base: selected.base, after: { text: 'Explain this handoff', spacingPx: 16 } }
    const preview = await request(edit + '/preview', { payload: patch })
    status(preview, 200)
    const save = await request(edit + '/save', {
      payload: { patch, previewEntrySha256: preview.json<ManagedExplorePrecisionDraft>().entrySha256, confirmed: true },
    })
    status(save, 200)
    const childVersion = save.json<ManagedExplorePrecisionReceipt>()
    const b3 = await mint(`${session}/versions/${childVersion.versionId}`, childVersion)
    assert.equal((await show(b3.url)).status, 200)
    const repeat = await preflight()
    status(repeat, 200)
    assert.deepEqual(repeat.json<ManagedExplorePrecisionQuestionPreflight>().context, held.context)
    status(await preflight({ ...body, viewId: b3.viewId }), 409)
    await owner.query(
      `UPDATE sophia.managed_explore_preview_permits SET issued_at=statement_timestamp()-interval '3 minutes',
       served_at=statement_timestamp()-interval '2 minutes', expires_at=statement_timestamp()-interval '1 minute'
       WHERE token_sha256=$1`,
      [permit.viewId],
    )
    status(await preflight(), 409)
    const current = await mint(version, { manifestSha256, entrySha256 })
    assert.equal((await show(current.url)).status, 200)
    const currentBody = { ...body, viewId: current.viewId }
    status(await preflight(currentBody), 200)
    await owner.query('UPDATE sophia.source_objects SET eligible=false WHERE (project_id,id)=($1,$2)', [
      projectId,
      behavior.sourceId,
    ])
    status(await preflight(currentBody), 404)
    await owner.query('UPDATE sophia.source_objects SET eligible=true WHERE (project_id,id)=($1,$2)', [
      projectId,
      behavior.sourceId,
    ])
    await owner.query('UPDATE sophia.project_members SET active=false WHERE (project_id,actor_id)=($1,$2)', [
      projectId,
      author,
    ])
    status(await preflight(currentBody), 404)

    const output = process.env.SOPHIA_PRECISION_PREFLIGHT_RECEIPT
    if (output)
      await writeFile(
        output,
        JSON.stringify(
          {
            historical,
            held,
            childVersion,
            unchangedEffectCounts: countsBefore,
            sameContextAfterB3: true,
            distinctResourceDecisions: [
              'viewer_private_runtime_unqualified',
              'resource_not_found',
              'resource_needs_connection',
              'resource_revoked',
            ],
            denied: [
              'unauthenticated',
              'project-admin',
              'outsider',
              'other-project',
              'other-project-resource',
              'extra-question-text',
              'recipient-override',
              'altered-or-missing-mapping',
              'unserved-view',
              'expired-view',
              'different-version-view',
              'ineligible-behavior',
              'lost-membership',
            ],
          },
          null,
          2,
        ) + '\n',
      )
  })

  async function openPrecisionLifecycle(alternate: boolean) {
    const upgrade = process.env.SOPHIA_TEST_FINCH_PRECISION_UPGRADE === '1'
    const { child, base, session, version, edit } = await openPrecisionBase(alternate ? authoredFinchB2 : undefined)
    const oldText = alternate ? alternateLabel : 'Vessel explanation'
    const oldSpacing = alternate ? alternateSpacing : 24
    const publication = () => ({
      ...child.result,
      source: { text: child.html, sha256: sha(child.html) },
      export: { text: child.html, sha256: sha(child.html) },
      componentIds: ['vessel_response', 'explanation_label'],
    })
    const mapRecord = async () => {
      const { rows } = await owner.query<{ binding: object; mapping: object; mapping_sha256: string }>(
        'SELECT binding,mapping,mapping_sha256 FROM sophia.managed_explore_precision_maps WHERE (project_id,session_id,version_id)=($1,$2,$3)',
        [child.w.projectId, base.sessionId, base.versionId],
      )
      return rows[0]
    }
    const retainedMapping = upgrade ? undefined : await mapRecord()
    if (!upgrade) {
      assert.ok(retainedMapping)
      assert.partialDeepStrictEqual(retainedMapping.mapping, { before: { text: oldText, spacingPx: oldSpacing } })
      assert.deepEqual(retainedMapping.binding, {
        projectId: child.w.projectId,
        sessionId: base.sessionId,
        versionId: base.versionId,
        entrySha256: base.entrySha256,
        manifestSha256: base.manifestSha256,
        packageSha256: base.packageSha256,
        behaviorSha256: sha(child.result.behaviorContract),
        vectorsSha256: sha(child.result.testVectors),
      })
      assert.equal(
        retainedMapping.mapping_sha256,
        sha(canonicalJson([retainedMapping.binding, retainedMapping.mapping])),
      )
      assert.deepEqual(
        (await (await child.child.resultTransport()).interactiveRevisionResult(publication())).result,
        base,
      )
      assert.deepEqual(await mapRecord(), retainedMapping)
    }
    return {
      child,
      base,
      session,
      version,
      edit,
      retainedMapping,
      publication,
      mapRecord,
      upgrade,
      oldText,
      oldSpacing,
    }
  }

  async function rejectStaleMap(
    preview: (payload: object) => ReturnType<typeof request>,
    patch: { base: ManagedExplorePrecisionSelection['base']; after: ManagedExplorePrecisionSelection['before'] },
  ) {
    status(await preview({ ...patch, base: { ...patch.base, mappingSha256: sha('different mapping') } }), 409)
    const { mappingSha256, ...legacyAddress } = patch.base
    assert.ok(mappingSha256)
    status(await preview({ ...patch, base: legacyAddress }), 409)
  }

  function assertRetainedFinchScript(exportedHtml: string, parentHtml: string): string {
    const script = /<script>[\s\S]*?<\/script>/u
    const authoredScript = exportedHtml.match(script)?.[0]
    assert.ok(authoredScript)
    assert.equal(authoredScript, parentHtml.match(script)?.[0])
    assert.equal(sha(authoredScript), '9d079cb27dc89fdd4ce43877996ef826d09396fafeb5ea31bc4d54d2c88ca38b')
    return authoredScript
  }

  async function exercisePrecisionLifecycle(t: TestContext, alternate: boolean) {
    const {
      child,
      base,
      session,
      version,
      edit,
      retainedMapping,
      publication,
      mapRecord,
      upgrade,
      oldText,
      oldSpacing,
    } = await openPrecisionLifecycle(alternate)
    const sample = child.sample
    const parent = child.target.binding.parent
    const root = `${session}/versions/${parent.versionId}`
    const readSession = async () => {
      const read = await request(session)
      status(read, 200)
      return read.json<NativeInteractiveExploreSession>()
    }
    const original = await readSession()
    const [rootPackage, basePackage] = await Promise.all([
      request(root + '/source-package'),
      request(version + '/source-package'),
    ])
    status(rootPackage, 200)
    status(basePackage, 200)
    const historical = basePackage.json<NativeInteractiveRevisionExploreSourcePackage>()
    const mint = async ({
      versionId,
      manifestSha256,
      entrySha256,
    }: Pick<typeof base, 'versionId' | 'manifestSha256' | 'entrySha256'>) => {
      const permit = await request(`${session}/versions/${versionId}/feedback/preview-permits`, {
        payload: { manifestSha256, entrySha256 },
      })
      status(permit, 200)
      return parseManagedExploreFeedbackPreviewPermit(permit.json<unknown>())
    }
    const render = (url: string) =>
      previewContent()(
        new Request(new URL('document.html', url), {
          headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
        }),
      )
    const baseView = await mint(base)
    const baseDocument = await render(baseView.url)
    assert.equal(baseDocument.status, 200)
    assert.equal(await (await previewContent()(new Request(baseView.url))).text(), child.html)
    assert.ok((await baseDocument.text()).includes(`>${oldText}</label>`))
    const approve = (payload: ManagedExploreApprovalRequest) => request(session + '/approvals', { payload })
    const approveBase = {
      prototypeVersionId: base.versionId,
      expectedManifestDigest: base.manifestSha256,
      expectedSessionRevision: original.revision,
      acceptanceCriteria: child.result.acceptanceCriteria,
      viewId: baseView.viewId,
    }
    const historicalApproval = await approve(approveBase)
    status(historicalApproval, 200)
    const b2Approval = historicalApproval.json<ManagedExploreApproval>()
    const effectsBeforeSave = await revisionEffects(sample)

    const inspected = await request(edit)
    status(inspected, 200)
    assert.equal(inspected.headers['cache-control'], 'private, no-store')
    const selected = inspected.json<ManagedExplorePrecisionSelection>()
    assert.deepEqual(selected, {
      base: {
        versionId: base.versionId,
        entrySha256: base.entrySha256,
        manifestSha256: base.manifestSha256,
        packageSha256: base.packageSha256,
        componentId: 'explanation_label',
        mappingRevision: 'finch-explanation-label.v1',
        ...(retainedMapping && { mappingSha256: retainedMapping.mapping_sha256 }),
      },
      before: { text: oldText, spacingPx: oldSpacing },
    })
    status(await request(edit, { actor: admin }), 404)
    status(await request(edit, { actor: unrelated }), 404)
    status(await request(root + '/precision-edit/explanation_label'), 404)
    status(await request(version + '/precision-edit/vessel_response'), 422)

    const patch = { base: selected.base, after: { text: 'Explain this handoff', spacingPx: 16 } }
    const preview = (payload: object = patch) => request(edit + '/preview', { payload })
    for (const payload of [
      { ...patch, html: '<b>Injected</b>' },
      { ...patch, after: { ...patch.after, offset: 1023 } },
      { ...patch, after: { ...patch.after, token: 'spacing' } },
      { ...patch, after: { ...patch.after, spacingPx: '16px !important' } },
      { ...patch, after: { ...patch.after, spacingPx: 65 } },
      { ...patch, after: { ...patch.after, spacingPx: 16.5 } },
      { ...patch, after: { ...patch.after, text: '\u0000' } },
      { ...patch, after: { ...patch.after, text: '\ud800' } },
    ])
      status(await preview(payload), 422)
    status(await preview({ ...patch, after: selected.before }), 422)
    status(await preview({ ...patch, base: { ...patch.base, packageSha256: sha('different package') } }), 409)
    if (retainedMapping) await rejectStaleMap(preview, patch)
    const escaped = await preview({ ...patch, after: { ...patch.after, text: '</label><script>&' } })
    status(escaped, 200)
    assert.match(escaped.json<ManagedExplorePrecisionDraft>().html, /&lt;\/label&gt;&lt;script&gt;&amp;/u)

    const proposed = await preview()
    status(proposed, 200)
    const draft = proposed.json<ManagedExplorePrecisionDraft>()
    const expected = child.html
      .replace(`>${oldText}</label>`, '>Explain this handoff</label>')
      .replace(`margin-block-end:${oldSpacing}px`, 'margin-block-end:16px')
    assert.equal(expected.includes(alternateNotice), alternate)
    assert.deepEqual(draft, { ...patch, before: selected.before, html: expected, entrySha256: sha(expected) })
    assert.deepEqual((await preview()).json<unknown>(), draft)
    // Dropping the transient draft leaves even the source, approval and operation counts unchanged.
    assert.deepEqual(await revisionEffects(sample), effectsBeforeSave)
    assert.deepEqual((await readSession()).versions, original.versions)
    const save = { patch, previewEntrySha256: draft.entrySha256, confirmed: true }
    const operationId = randomUUID()
    const submit = (key = operationId, payload: object = save) => request(edit + '/save', { key, payload })
    status(await submit(operationId, { ...save, confirmed: false }), 422)
    status(await submit(operationId, { ...save, previewEntrySha256: sha('wrong preview') }), 409)

    const fence = await owner.connect()
    let submitted: ReturnType<typeof submit>
    let competing: ReturnType<typeof submit>
    try {
      await fence.query('BEGIN')
      await fence.query('SELECT id FROM sophia.projects WHERE id=$1 FOR UPDATE', [child.w.projectId])
      submitted = submit()
      await awaitProjectFence(fence, 1, '^SELECT sophia.save_managed_explore_precision\\(')
      competing = submit(randomUUID())
      await awaitProjectFence(fence, 2, '^SELECT sophia.save_managed_explore_precision\\(')
      assert.deepEqual((await readSession()).versions, original.versions)
    } finally {
      await fence.query('ROLLBACK')
      fence.release()
    }

    const saved = await submitted
    status(saved, 200)
    status(await competing, 409)
    const receipt = saved.json<ManagedExplorePrecisionReceipt>()
    assert.deepEqual((await submit()).json<unknown>(), receipt)
    assert.equal(receipt.entrySha256, draft.entrySha256)
    assert.equal(receipt.parentVersionId, base.versionId)
    assert.equal(receipt.lineageRevision, 3)
    assert.equal(receipt.operationId, operationId)
    status(await preview(), 409)
    assert.deepEqual(await revisionEffects(sample), {
      ...effectsBeforeSave,
      sources: effectsBeforeSave.sources + 4,
      versions: 3,
    })

    const reopened = await readSession()
    assert.deepEqual(reopened.versions.slice(0, 2), original.versions)
    assert.equal(reopened.versions[2]?.id, receipt.versionId)
    const changeSummary = reopened.versions[2]?.changeSummary
    assert.equal(changeSummary, 'Edit the explanation label text and local spacing.')
    assert.deepEqual(reopened.approvals, [b2Approval])
    assert.equal((await request(root + '/source-package')).body, rootPackage.body)
    assert.equal((await request(version + '/source-package')).body, basePackage.body)
    const b3 = `${session}/versions/${receipt.versionId}`
    const retained = await request(b3 + '/source-package')
    status(retained, 200)
    const pack = retained.json<ManagedExplorePrecisionSourcePackage>()
    assert.equal(pack.sha256, receipt.packageSha256)
    assert.equal(sha(canonicalJson(pack.manifest)), receipt.packageSha256)
    assert.deepEqual(pack.manifest.edit, { ...patch, before: selected.before, entrySha256: receipt.entrySha256 })
    assert.equal(pack.manifest.producer.actorId, author)
    assert.equal(pack.manifest.producer.memberRole, 'editor')
    assert.equal(pack.manifest.producer.memberRevision, '1')
    assert.equal(pack.manifest.producer.operationId, operationId)
    const sourceFiles = { source: '', export: '', behavior: '', vectors: '' }
    for (const member of ['source', 'export', 'behavior', 'vectors'] as const) {
      const descriptor = pack.manifest.files[member]
      const path = b3 + '/source-package/files/' + descriptor.sourceId
      const read = await request(path)
      status(read, 200)
      status(await request(path, { actor: admin }), 404)
      const content = read.json<ManagedExploreSourcePackageContent>()
      assert.deepEqual(content.file, descriptor)
      assert.equal(sha(content.text), descriptor.sha256)
      sourceFiles[member] = content.text
    }
    assert.equal(sourceFiles.source, expected)
    assert.equal(sourceFiles.export, expected)
    assert.equal(sourceFiles.behavior, child.result.behaviorContract)
    assert.equal(sourceFiles.vectors, child.result.testVectors)
    assert.equal(pack.manifest.files.behavior.sha256, historical.manifest.files.behavior.sha256)
    assert.equal(pack.manifest.files.vectors.sha256, historical.manifest.files.vectors.sha256)
    const authoredScript = assertRetainedFinchScript(sourceFiles.export, child.html)

    const b3View = await mint(receipt)
    const approval = {
      ...approveBase,
      prototypeVersionId: receipt.versionId,
      expectedManifestDigest: receipt.manifestSha256,
    }
    status(await approve(approval), 409)
    status(await approve({ ...approval, viewId: b3View.viewId }), 409)
    const content = await render(b3View.url)
    assert.equal(content.status, 200)
    assert.equal(await (await previewContent()(new Request(b3View.url))).text(), sourceFiles.export)
    const servedHtml = await content.text()
    assert.match(servedHtml, />Explain this handoff<\/label>/u)
    assert.ok(servedHtml.includes(authoredScript))
    assert.equal((await readSession()).approvals.length, 1)
    const b3ApprovalResponse = await approve({ ...approval, viewId: b3View.viewId })
    status(b3ApprovalResponse, 200)
    const b3Approval = b3ApprovalResponse.json<ManagedExploreApproval>()
    const { rows: proof } = await owner.query<{ native_authority: unknown }>(
      'SELECT native_authority FROM sophia.managed_explore_approvals WHERE (project_id,id)=($1,$2)',
      [child.w.projectId, b3Approval.id],
    )
    assert.partialDeepStrictEqual(proof[0]?.native_authority, {
      viewId: b3View.viewId,
      packageSha256: receipt.packageSha256,
      precisionEdit: pack.manifest.edit,
      producer: pack.manifest.producer,
    })
    assert.notEqual(b3Approval.id, b2Approval.id)
    assert.deepEqual((await readSession()).approvals, [b2Approval, b3Approval])

    if (upgrade) {
      await owner.query(await readFile('db/migrations/0183_native_finch_precision_map.sql', 'utf8'))
      assert.deepEqual(
        (await (await child.child.resultTransport()).interactiveRevisionResult(publication())).result,
        base,
      )
      assert.equal(await mapRecord(), undefined)
      status(await request(edit), 409)
      assert.deepEqual((await submit()).json<unknown>(), receipt)
      assert.equal((await request(b3 + '/source-package')).body, retained.body)
      assert.deepEqual((await readSession()).approvals, [b2Approval, b3Approval])
    }

    const { projectId } = child.w
    const { sessionId } = base
    const buildRoot = session + '/handoff/' + b3Approval.id
    const precisionAccept = 'application/json; profile=precision-build'
    const precisionRequest = (path: string, opts?: Parameters<typeof request>[1]) =>
      request(path, { ...opts, accept: precisionAccept })
    const b2Root = session + '/handoff/' + b2Approval.id
    const historicalHandoff = await precisionRequest(b2Root)
    status(historicalHandoff, 200)
    const handoff = await precisionRequest(buildRoot)
    status(handoff, 200)
    assert.partialDeepStrictEqual(handoff.json(), {
      approvalId: b3Approval.id,
      versionId: receipt.versionId,
      manifestSha256: receipt.manifestSha256,
      seedText: child.w.stored,
      acceptanceCriteria: b3Approval.acceptanceCriteria,
      files: [
        {
          path: 'index.html',
          mime: 'text/html',
          byteCount: pack.manifest.files.export.bytes,
          sha256: receipt.entrySha256,
        },
      ],
    })
    status(await precisionRequest(buildRoot, { actor: admin }), 404)
    const reopenedBeforeGrant = await precisionRequest(buildRoot + '/transfers')
    status(reopenedBeforeGrant, 200)
    assert.deepEqual(reopenedBeforeGrant.json(), { transfer: null })
    const checkout = await createVerifierCheckout()
    t.after(() => checkout.close())
    const repo = {
      repositoryId: '6800840164',
      repository: 'FictionalTeam/Finch-Transfer',
      defaultBranch: 'main',
      seedCommit: checkout.seedCommit,
      privateConfirmed: true,
    }
    const destination = { ...repo, expectedRevision: 1 }
    const bind = (actor = author) =>
      precisionRequest(buildRoot + '/repository-binding', { payload: destination, actor })
    status(await bind(), 404)
    const {
      rows: [grant],
    } = await owner.query<{ id: string }>(
      `INSERT INTO sophia.founder_build_grants
       (project_id,session_id,approval_id,founder_id,recipient_id,repository_id,repository,default_branch,seed_commit,
        private_confirmed,provenance,authority_ref,enabled,expires_at)
       VALUES($1,$2,$3,$4,$4,$5,$6,$7,$8,true,'reported','disposable precision fixture',true,now()+interval '1 hour')
       RETURNING id`,
      [
        projectId,
        sessionId,
        b3Approval.id,
        author,
        repo.repositoryId,
        repo.repository,
        repo.defaultBranch,
        repo.seedCommit,
      ],
    )
    assert.ok(grant)
    status(await bind(admin), 404)
    const bound = await bind()
    status(bound, 200)
    const exported = await precisionRequest(buildRoot + '/exports', {
      payload: { expectedRevision: 2, bindingId: bound.json<{ id: string }>().id },
    })
    status(exported, 200)
    const renderExport = exported.json<FounderBuildExport>()
    assert.equal(renderExport.manifest.versionId, receipt.versionId)
    assert.equal(renderExport.manifest.approvalId, b3Approval.id)
    const newerBrief = await accepted(child.w.mission, 'Newer Brief outside the precision transfer.')
    assert.notEqual(newerBrief.sourceId, historical.manifest.brief.sourceId)
    assert.equal((await precisionRequest(buildRoot)).body, handoff.body)
    assert.equal((await precisionRequest(b2Root)).body, historicalHandoff.body)
    const seal = { expectedRevision: 3, exportId: renderExport.id, exportSha256: renderExport.sha256 }
    const sealKey = randomUUID()
    const prepare = (payload = seal, actor = author) =>
      precisionRequest(buildRoot + '/transfers', { payload, key: sealKey, actor })
    status(await prepare(), 404)
    const branch = 'Finch/Precision-Local'
    await owner.query(
      `INSERT INTO sophia.founder_build_transfer_grants
       (project_id,session_id,approval_id,grant_id,source_package_sha256,behavior_sha256,test_vectors_sha256,
        implementation_branch,run_local_tests,enabled,expires_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,true,true,now()+interval '1 hour')`,
      [
        projectId,
        sessionId,
        b3Approval.id,
        grant.id,
        historical.sha256,
        pack.manifest.files.behavior.sha256,
        pack.manifest.files.vectors.sha256,
        branch,
      ],
    )
    status(await prepare(), 404)
    await owner.query('UPDATE sophia.founder_build_transfer_grants SET source_package_sha256=$2 WHERE grant_id=$1', [
      grant.id,
      pack.sha256,
    ])
    status(await prepare(seal, admin), 404)
    status(await prepare({ ...seal, exportId: randomUUID() }), 404)
    const transferRows = () =>
      owner.query<{ id: string }>(
        'SELECT id FROM sophia.founder_build_transfers WHERE (project_id,session_id,approval_id)=($1,$2,$3)',
        [projectId, sessionId, b3Approval.id],
      )
    await assert.rejects(
      withActor(pool, author, 'write', (c) =>
        c.query('SELECT sophia.write_founder_build_transfer_v2($1,$2,$3,NULL,$4,$5)', [
          projectId,
          sessionId,
          b3Approval.id,
          sealKey,
          JSON.stringify(seal),
        ]),
      ),
      { code: 'not_found' },
    )
    status(await request(buildRoot + '/transfers', { payload: seal, key: sealKey }), 404)
    assert.deepEqual((await transferRows()).rows, [])

    const bearer = await signedActor(author)
    await losePostAcknowledgement(buildRoot + '/transfers', (origin) =>
      fetch(new URL(buildRoot + '/transfers', origin), {
        method: 'POST',
        headers: {
          accept: precisionAccept,
          authorization: `Bearer ${bearer}`,
          'content-type': 'application/json',
          'idempotency-key': sealKey,
        },
        body: JSON.stringify(seal),
      }),
    )
    assert.equal((await transferRows()).rowCount, 1)
    const sealed = await prepare()
    status(sealed, 200)
    const transfer = sealed.json<FounderBuildTransferReceipt>()
    assert.deepEqual((await transferRows()).rows, [{ id: transfer.id }])
    assert.partialDeepStrictEqual(transfer.manifest, {
      assetProfile: 'precision_self_contained',
      approvalId: b3Approval.id,
      versionId: receipt.versionId,
      versionNumber: 3,
      parentVersionId: b2Approval.versionId,
      sourcePackageSha256: pack.sha256,
      approvedPrototypeManifestSha256: receipt.manifestSha256,
      brief: historical.manifest.brief,
      componentIds: pack.manifest.componentIds,
      acceptanceCriteria: b3Approval.acceptanceCriteria,
      selectedDirectionId: pack.manifest.directionId,
      authority: { grantId: grant.id, implementationBranch: branch, effects: ['edit_checkout', 'run_local_tests'] },
      precisionApproval: {
        operationId,
        parent: selected.base,
        parentRunId: historical.manifest.producer.runId,
        parentBindingSha256: historical.manifest.revision.bindingSha256,
        approvedAt: b3Approval.approvedAt,
        directionEvidence: { selected: 'B', notSelected: ['A'] },
      },
    })
    assert.equal(transfer.manifest.nativeApproval, undefined)
    const transferPath = buildRoot + '/transfers/' + transfer.id
    const downloaded = await precisionRequest(transferPath + '/bundle')
    status(downloaded, 200)
    const bundleText = downloaded.rawPayload.toString('utf8')
    const precisionBundle = JSON.parse(bundleText) as {
      files: Record<FounderBuildTransferFileRole, string>
      manifest: unknown
    }
    assert.equal(canonicalJson(precisionBundle), bundleText)
    assert.equal(sha(bundleText), transfer.sha256)
    assert.equal(downloaded.rawPayload.length, transfer.byteCount)
    assert.deepEqual(precisionBundle.manifest, transfer.manifest)
    assert.equal(sha(canonicalJson(precisionBundle.manifest)), transfer.manifestSha256)
    assert.deepEqual(Object.keys(precisionBundle.files).toSorted(), [
      'behavior',
      'brief',
      'export',
      'instructions',
      'source',
      'vectors',
    ])
    assert.deepEqual(precisionBundle.files, {
      ...sourceFiles,
      brief: child.w.stored,
      instructions: precisionBundle.files.instructions,
    })
    assert.match(
      precisionBundle.files.instructions,
      /authenticated identities, server-enforced transitions and durable storage/u,
    )
    assert.match(precisionBundle.files.instructions, /fresh authorized session tests/u)
    assert.ok(!bundleText.includes('Newer Brief outside the precision transfer.'))
    for (const fileRole of Object.keys(transfer.manifest.files) as FounderBuildTransferFileRole[]) {
      const file = await precisionRequest(transferPath + '/files/' + fileRole)
      status(file, 200)
      assert.equal(file.body, precisionBundle.files[fileRole])
      assert.equal(sha(file.body), transfer.manifest.files[fileRole].sha256)
      assert.equal(file.rawPayload.length, transfer.manifest.files[fileRole].bytes)
    }
    const rediscovery = await precisionRequest(buildRoot + '/transfers')
    status(rediscovery, 200)
    status(await request(buildRoot + '/transfers'), 404)
    status(await request(transferPath + '/bundle'), 404)
    assert.deepEqual(rediscovery.json<FounderBuildTransferStatus>().transfer, transfer)
    status(await precisionRequest(transferPath.replace(b3Approval.id, b2Approval.id) + '/bundle'), 404)
    status(await precisionRequest(transferPath + '/bundle', { actor: admin }), 404)
    status(await precisionRequest(transferPath + '/verification'), 200)

    const tester = randomUUID()
    const implementationAuthor = randomUUID()
    await owner.query(
      `INSERT INTO sophia.project_members(project_id,actor_id,role,active)
       VALUES($1,$2,'viewer',true),($1,$3,'viewer',true)`,
      [projectId, tester, implementationAuthor],
    )
    const artifact = await readFile(new URL('./fixtures/finch-explore-source/full-verifier-app.ts', import.meta.url))
    const git = await prepareVerifierGitFixture(checkout, downloaded.rawPayload, branch, artifact)
    const serving = await createVerifierServing(checkout, owner)
    t.after(() => serving.close())
    const active = await serving.start(1)
    const reported = {
      transferSha256: transfer.sha256,
      evidence: {
        expectedRevision: 4,
        exportId: renderExport.id,
        exportSha256: renderExport.sha256,
        repositoryId: repo.repositoryId,
        candidateSha: git.candidateSha,
        mergeSha: git.mergeSha,
        deployedSha: git.mergeSha,
        deploymentReference: active.client.origin,
      },
    }
    status(
      await precisionRequest(transferPath + '/returns', {
        payload: { ...reported, transferSha256: renderExport.sha256 },
      }),
      409,
    )
    const returnKey = randomUUID()
    const report = () => precisionRequest(transferPath + '/returns', { key: returnKey, payload: reported })
    const returnedResponse = await report()
    status(returnedResponse, 200)
    const returned = returnedResponse.json<FounderBuildTransferReturn>()
    assert.equal(returned.return.status, 'reported')
    assert.equal((await report()).body, returnedResponse.body)
    await exerciseFullVerifier(
      {
        owner,
        request: (path, payload, actor, key) =>
          precisionRequest(path, {
            ...(actor ? { actor } : {}),
            ...(key ? { key } : {}),
            ...(payload ? { payload } : {}),
          }),
        freshRead: (path, actor = author) => precisionRequest(path, { actor }),
        projectId,
        sessionId,
        founder: author,
        editor: admin,
        tester,
        author: implementationAuthor,
        otherApprovalId: b2Approval.id,
        approval: b3Approval,
        schema: 'installed',
      },
      buildRoot,
      transferPath,
      returned,
      { git, bundle: downloaded.rawPayload, serving, active },
    )
    await owner.query('UPDATE sophia.founder_build_grants SET enabled=false WHERE id=$1', [grant.id])
    status(await prepare(), 404)
    status(await precisionRequest(transferPath + '/bundle'), 404)
    await owner.query('UPDATE sophia.founder_build_grants SET enabled=true WHERE id=$1', [grant.id])
    assert.equal((await prepare()).body, sealed.body)
    assert.deepEqual((await precisionRequest(transferPath + '/bundle')).rawPayload, downloaded.rawPayload)
    await owner.query(
      'UPDATE sophia.native_interactive_revision_releases SET revoked_at=now() WHERE (project_id,id)=($1,$2)',
      [projectId, historical.manifest.revision.feedback.releaseId],
    )
    status(await precisionRequest(buildRoot), 404)
    status(await precisionRequest(transferPath + '/bundle'), 404)
    status(await prepare(), 404)
    assert.deepEqual((await transferRows()).rows, [{ id: transfer.id }])
    const transferEvidence = {
      transfer,
      returned,
      approved: b3Approval,
      parent: b2Approval,
      sealKey,
      beforeGrant: reopenedBeforeGrant.json<unknown>(),
    }
    t.diagnostic(JSON.stringify({ kind: 'A102 precision transfer', projectId, sessionId, transferEvidence }))
    const transferOutput = process.env.SOPHIA_TEST_PRECISION_BUILD_EVIDENCE
    if (transferOutput) {
      await writeFile(join(transferOutput, 'precision-transfer.json'), JSON.stringify(transferEvidence, null, 2) + '\n')
      await writeFile(join(transferOutput, 'precision-build-transfer.json'), downloaded.rawPayload)
    }

    const evidence = {
      projectId: child.w.projectId,
      sessionId: base.sessionId,
      base,
      receipt,
      b2Approval,
      b3Approval,
      selected,
      retainedMapping,
      legacyUpgrade: upgrade,
      scriptSha256: sha(authoredScript),
      changeSummary,
      approvalsBeforeSave: 1,
      versionsWhileSaveWasBlocked: 2,
      versionsAfterSave: 3,
      rejectedCompetingStatus: 409,
    }
    t.diagnostic(JSON.stringify(evidence))
    await recordPrecisionReceipts(alternate, {
      ...evidence,
      sourceFiles,
      servedHtml,
      baseHtml: child.html,
      b1Html: child.sample.result.export.text,
    })
  }

  it('saves one checked Finch precision version with an exact reopened view and independent approval', (t) =>
    exercisePrecisionLifecycle(t, false))

  it('saves a byte-different signed Finch B2 using its own published precision map', (t) =>
    exercisePrecisionLifecycle(t, true))

  for (const { name, mutate, captureGeometry } of [
    {
      name: 'overriding declaration',
      mutate: (html: string) => html.replace('</style>', 'label{margin-bottom:0!important}</style>'),
    },
    {
      name: 'additional handler',
      mutate: (html: string) => html.replace('<textarea ', '<textarea oninput="this.value=this.value" '),
    },
    {
      name: 'plain helper text between the label and textarea',
      mutate: (html: string) => explanationSeparator(html, 'Please include the voyage number.'),
      captureGeometry: true,
    },
    {
      name: 'nonbreaking space between the label and textarea',
      mutate: (html: string) => explanationSeparator(html, '&nbsp;'),
    },
  ]) {
    it(`retains a signed Finch B2 with ${name} for viewing without a precision map`, async (t) => {
      const { child, base, version, edit } = await openPrecisionBase((html) => mutate(authoredFinchB2(html)))
      const sourcePackage = await request(version + '/source-package')
      status(sourcePackage, 200)
      const pack = sourcePackage.json<NativeInteractiveRevisionExploreSourcePackage>()
      const retained = await request(version + '/source-package/files/' + pack.manifest.files.source.sourceId)
      status(retained, 200)
      const { text } = retained.json<ManagedExploreSourcePackageContent>()
      assert.equal(text, child.html)
      const selection = await request(edit)
      status(selection, 404)
      if (captureGeometry) {
        const { rows } = await owner.query<{ mapped: boolean }>(
          `SELECT EXISTS(SELECT 1 FROM sophia.managed_explore_precision_maps
            WHERE (project_id,session_id,version_id)=($1,$2,$3)) AS mapped`,
          [child.w.projectId, base.sessionId, base.versionId],
        )
        assert.deepEqual(rows, [{ mapped: false }])
        await recordFinchSeparatorGeometry(base, version, text)
      }
      t.diagnostic(
        JSON.stringify({
          name,
          base,
          sourcePackageStatus: sourcePackage.statusCode,
          selectionStatus: selection.statusCode,
        }),
      )
    })
  }

  for (const { field, nextProperties, summary, from, to } of [
    {
      field: 'text only',
      nextProperties: { text: 'Explain this handoff', spacingPx: alternateSpacing },
      summary: 'Edit the explanation label text.',
      from: `>${alternateLabel}</label>`,
      to: '>Explain this handoff</label>',
    },
    {
      field: 'spacing only',
      nextProperties: { text: alternateLabel, spacingPx: 16 },
      summary: 'Edit the local spacing after the explanation label.',
      from: `margin-block-end:${alternateSpacing}px`,
      to: 'margin-block-end:16px',
    },
  ]) {
    it(`describes a signed Finch precision save that changes ${field}`, async (t) => {
      const { child, session, edit } = await openPrecisionBase((html) =>
        explanationSeparator(authoredFinchB2(html), '<!-- Keep this authored comment. -->'),
      )
      const original = await request(session)
      status(original, 200)
      const inspect = await request(edit)
      status(inspect, 200)
      const { base } = inspect.json<ManagedExplorePrecisionSelection>()
      const patch = { base, after: nextProperties }
      const preview = await request(edit + '/preview', { payload: patch })
      status(preview, 200)
      const draft = preview.json<ManagedExplorePrecisionDraft>()
      assert.equal(draft.html, child.html.replace(from, to))

      const key = randomUUID()
      const payload = { patch, previewEntrySha256: draft.entrySha256, confirmed: true }
      const save = () => request(edit + '/save', { key, payload })
      const saved = await save()
      status(saved, 200)
      const receipt = saved.json<ManagedExplorePrecisionReceipt>()
      assert.equal(receipt.entrySha256, sha(draft.html))
      const replay = await save()
      status(replay, 200)
      assert.deepEqual(replay.json<unknown>(), receipt)

      const readback = await request(session)
      status(readback, 200)
      const { versions } = readback.json<NativeInteractiveExploreSession>()
      assert.deepEqual(versions.slice(0, 2), original.json<NativeInteractiveExploreSession>().versions)
      assert.equal(versions.length, 3)
      assert.partialDeepStrictEqual(versions[2], {
        id: receipt.versionId,
        parentVersionId: base.versionId,
        entrySha256: draft.entrySha256,
        changeSummary: summary,
      })
      const b3 = `${session}/versions/${receipt.versionId}/source-package`
      const retained = await request(b3)
      status(retained, 200)
      const pack = retained.json<ManagedExplorePrecisionSourcePackage>()
      assert.deepEqual(pack.manifest.edit, {
        base,
        before: { text: alternateLabel, spacingPx: alternateSpacing },
        after: nextProperties,
        entrySha256: receipt.entrySha256,
      })
      const reopened = await request(b3 + '/files/' + pack.manifest.files.source.sourceId)
      status(reopened, 200)
      assert.equal(reopened.json<ManagedExploreSourcePackageContent>().text, draft.html)
      t.diagnostic(
        JSON.stringify({
          field,
          versionId: receipt.versionId,
          entrySha256: receipt.entrySha256,
          changeSummary: summary,
        }),
      )
    })
  }

  it('rechecks authority for a pending Finch precision save and leaves no retained write', async () => {
    const { child, session, edit } = await openPrecisionBase()
    const read = await request(edit)
    status(read, 200)
    const { base } = read.json<ManagedExplorePrecisionSelection>()
    const patch = { base, after: { text: 'Explain this handoff', spacingPx: 16 } }
    const preview = await request(edit + '/preview', { payload: patch })
    status(preview, 200)
    const effectsBeforeSave = await revisionEffects(child.sample)
    const fence = await owner.connect()
    let save: ReturnType<typeof request>
    const key = randomUUID()
    try {
      await fence.query('BEGIN')
      await fence.query('SELECT id FROM sophia.projects WHERE id=$1 FOR UPDATE', [child.w.projectId])
      save = request(edit + '/save', {
        key,
        payload: {
          patch,
          previewEntrySha256: preview.json<ManagedExplorePrecisionDraft>().entrySha256,
          confirmed: true,
        },
      })
      await awaitProjectFence(fence, 1, '^SELECT sophia.save_managed_explore_precision\\(')
      await fence.query('UPDATE sophia.project_members SET active=false WHERE (project_id,actor_id)=($1,$2)', [
        child.w.projectId,
        author,
      ])
      await fence.query('COMMIT')
    } finally {
      await fence.query('ROLLBACK')
      fence.release()
    }
    status(await save, 404)
    status(await request(session), 404)
    assert.deepEqual(await revisionEffects(child.sample), effectsBeforeSave)
    const requests = await owner.query(
      'SELECT 1 FROM sophia.managed_explore_requests WHERE project_id=$1 AND request_key=$2',
      [child.w.projectId, key],
    )
    assert.equal(requests.rowCount, 0)
  })

  const approvalBrowser = process.env.SOPHIA_TEST_FINCH_APPROVAL_BROWSER?.trim()
  for (const { width, lateSuccess } of [
    { width: 1440, lateSuccess: false },
    { width: 390, lateSuccess: false },
    { width: 1440, lateSuccess: true },
    { width: 390, lateSuccess: true },
  ]) {
    it(
      lateSuccess
        ? `preserves newer native Finch recovery after late signed success in Studio at ${String(width)} px`
        : `approves and reopens the exact served native Finch child in Studio at ${String(width)} px`,
      { skip: !approvalBrowser, timeout: 240_000 },
      async (t) => {
        assert.ok(approvalBrowser)
        const tlsDir = process.env.SOPHIA_TEST_FINCH_APPROVAL_TLS_DIR?.trim()
        assert.ok(tlsDir, 'The Studio approval test needs an isolated localhost TLS fixture')
        const browser = await startFinchFeedbackBrowser(t, tlsDir)
        const b2 = await openFinchChild()
        const { projectId } = b2.w
        status(await b2.deliver(), 204)
        const { result } = await (await b2.child.resultTransport()).interactiveRevisionResult(b2.result)
        status(await b2.terminal(), 204)
        const sessionPath = `/api/v1/projects/${projectId}/explore/sessions/${result.sessionId}`
        const opened = await request(sessionPath)
        status(opened, 200)
        const session = opened.json<NativeInteractiveExploreSession>()
        assert.deepEqual(session.approvals, [])
        const source = await request(`${sessionPath}/versions/${result.versionId}/source-package`)
        status(source, 200)
        const { manifest } = source.json<NativeInteractiveRevisionExploreSourcePackage>()
        const beforeEffects = await revisionEffects(b2.sample)
        const childBefore = await childResultLedger(b2)
        const runner = new URL('../../studio/e2e-served/native-finch-approval.ts', import.meta.url)
        const { exerciseNativeFinchApproval } = (await import(runner.href)) as {
          exerciseNativeFinchApproval: (
            executable: string,
            fixture: typeof browser & {
              projectId: string
              token: string
              parentNumber: number
              child: NativeInteractiveRevisionResultReceipt['result']
              revision: number
              expireView: (viewId: string) => Promise<() => Promise<void>>
              revokeChild: () => Promise<void>
            },
            width: number,
            lateSuccess: boolean,
          ) => Promise<{
            width: number
            body: ManagedExploreApprovalRequest
            key: string
            staleKey: string
            earlierStatus: number
            droppedReplyRecovered: boolean
          }>
        }
        const evidence = await exerciseNativeFinchApproval(
          approvalBrowser,
          {
            ...browser,
            projectId,
            token: await signedActor(author),
            parentNumber: 1,
            child: result,
            revision: session.revision,
            expireView: async (viewId) => {
              const at = [projectId, viewId, author, result.versionId]
              const updated = await owner.query<{ issued: string; served: string; expires: string }>(
                `WITH previous AS MATERIALIZED (
                  SELECT issued_at::text AS issued, served_at::text AS served, expires_at::text AS expires
                  FROM sophia.managed_explore_preview_permits
                  WHERE (project_id,token_sha256,actor_id,version_id)=($1,$2,$3,$4) AND served_at IS NOT NULL
                  FOR UPDATE
                ) UPDATE sophia.managed_explore_preview_permits p SET issued_at=now()-interval '11 minutes',
                  served_at=now()-interval '3 minutes',expires_at=now()-interval '2 minutes'
                FROM previous WHERE (p.project_id,p.token_sha256,p.actor_id,p.version_id)=($1,$2,$3,$4)
                RETURNING previous.*`,
                at,
              )
              const previous = updated.rows[0]
              assert.ok(previous)
              return async () => {
                const restored = await owner.query(
                  `UPDATE sophia.managed_explore_preview_permits
                   SET issued_at=$5, served_at=$6, expires_at=$7
                   WHERE (project_id,token_sha256,actor_id,version_id)=($1,$2,$3,$4)`,
                  [...at, previous.issued, previous.served, previous.expires],
                )
                assert.equal(restored.rowCount, 1)
              }
            },
            revokeChild: async () => {
              const updated = await owner.query(
                'UPDATE sophia.native_interactive_revision_releases SET revoked_at=now() WHERE (project_id,id)=($1,$2)',
                [projectId, manifest.revision.feedback.releaseId],
              )
              assert.equal(updated.rowCount, 1)
            },
          },
          width,
          lateSuccess,
        )

        const stored = await owner.query(
          `SELECT a.id,a.actor_id,a.version_id,a.manifest_sha256,a.acceptance_criteria,
            a.native_authority->>'viewId' AS view_id,
            a.native_authority->>'entrySha256' AS entry_sha256,
            a.native_authority->>'packageSha256' AS package_sha256,
            a.native_authority->>'sessionRevision' AS session_revision
           FROM sophia.managed_explore_approvals a WHERE (project_id,session_id)=($1,$2)`,
          [projectId, result.sessionId],
        )
        assert.deepEqual(stored.rows, [
          {
            id: stored.rows[0]?.id,
            actor_id: author,
            version_id: result.versionId,
            manifest_sha256: result.manifestSha256,
            acceptance_criteria: evidence.body.acceptanceCriteria,
            view_id: evidence.body.viewId,
            entry_sha256: result.entrySha256,
            package_sha256: result.packageSha256,
            session_revision: String(session.revision),
          },
        ])
        assert.ok(stored.rows[0]?.id)
        const downstream = await owner.query(
          `SELECT
           (SELECT count(*)::int FROM sophia.founder_build_grants WHERE project_id=$1) AS grants,
           (SELECT count(*)::int FROM sophia.founder_build_bindings WHERE project_id=$1) AS bindings,
           (SELECT count(*)::int FROM sophia.founder_build_transfer_grants WHERE project_id=$1) AS "transferGrants",
           (SELECT count(*)::int FROM sophia.founder_build_transfers WHERE project_id=$1) AS transfers,
           (SELECT count(*)::int FROM sophia.founder_build_transfer_returns WHERE project_id=$1) AS returns`,
          [projectId],
        )
        assert.deepEqual(downstream.rows, [{ grants: 0, bindings: 0, transferGrants: 0, transfers: 0, returns: 0 }])
        const final = await revisionEffects(b2.sample)
        assert.deepEqual(final, { ...beforeEffects, approvals: 1, permits: final.permits })
        assert.deepEqual(await childResultLedger(b2), childBefore)
        const closed = await request(sessionPath)
        status(closed, 200)
        assert.deepEqual(closed.json<NativeInteractiveExploreSession>().approvals, [])
        t.diagnostic(
          JSON.stringify({
            kind: 'A94 signed native Studio approval',
            ...evidence,
            projectId,
            actorId: author,
            sessionId: result.sessionId,
            parentVersionId: result.parentVersionId,
            childNativeSessionId: b2.at.nativeSessionId,
            receipt: stored.rows[0],
            downstream: downstream.rows[0],
          }),
        )
      },
    )
  }

  it('seals an explicitly approved native Finch child and verifies only its independent returned input', async (t) => {
    const child = await openFinchChild()
    status(await child.deliver(), 204)
    const { result } = await (await child.child.resultTransport()).interactiveRevisionResult(child.result)
    status(await child.terminal(), 204)
    const { projectId } = child.w
    const { sessionId, versionId, manifestSha256, entrySha256 } = result
    const session = `/api/v1/projects/${projectId}/explore/sessions/${sessionId}`
    const item = `${session}/versions/${versionId}`
    const sourcePath = item + '/source-package'
    const retained = await request(sourcePath)
    status(retained, 200)
    const pack = retained.json<NativeInteractiveRevisionExploreSourcePackage>()
    assert.equal(pack.sha256, result.packageSha256)

    const permit = await request(item + '/feedback/preview-permits', { payload: { manifestSha256, entrySha256 } })
    status(permit, 200)
    const { viewId, url } = parseManagedExploreFeedbackPreviewPermit(permit.json<unknown>())
    const document = await previewContent()(
      new Request(new URL('document.html', url), {
        headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
      }),
    )
    assert.equal(document.status, 200)
    const approve = {
      prototypeVersionId: versionId,
      expectedManifestDigest: manifestSha256,
      expectedSessionRevision: 1,
      acceptanceCriteria: ['Only the chief engineer can submit a nonblank explanation before shore assigns.'],
      viewId,
    }
    const approvalKey = randomUUID()
    const approved = await request(session + '/approvals', { key: approvalKey, payload: approve })
    status(approved, 200)
    const approval = approved.json<ManagedExploreApproval>()
    assert.equal(approval.versionId, versionId)

    const root = session + '/handoff/' + approval.id
    const handoff = await request(root)
    status(handoff, 200)
    assert.deepEqual(handoff.json(), {
      approvalId: approval.id,
      versionId,
      manifestSha256,
      seedText: child.w.stored,
      acceptanceCriteria: approve.acceptanceCriteria,
      mockReplacements: child.result.mockReplacements,
      limitations: child.result.limitations,
      files: [
        { path: 'index.html', mime: 'text/html', byteCount: pack.manifest.files.export.bytes, sha256: entrySha256 },
      ],
    })
    status(await request(root, { actor: admin }), 404)
    status(await request(root.replace(approval.id, child.target.binding.parent.versionId)), 404)
    assert.deepEqual((await request(root + '/transfers')).json(), { transfer: null })

    const checkout = await createVerifierCheckout()
    t.after(() => checkout.close())
    const repo = {
      repositoryId: '6800840164',
      repository: 'FictionalTeam/Finch-Transfer',
      defaultBranch: 'main',
      seedCommit: checkout.seedCommit,
      privateConfirmed: true,
    }
    const destination = { ...repo, expectedRevision: 1 }
    const bindingKey = randomUUID()
    const bind = (payload = destination, actor = author) =>
      request(root + '/repository-binding', { payload, key: bindingKey, actor })
    status(await bind(), 404)
    const {
      rows: [grant],
    } = await owner.query<{ id: string }>(
      `INSERT INTO sophia.founder_build_grants
       (project_id,session_id,approval_id,founder_id,recipient_id,repository_id,repository,default_branch,seed_commit,
        private_confirmed,provenance,authority_ref,enabled,expires_at)
       VALUES($1,$2,$3,$4,$4,$5,$6,$7,$8,true,'reported','disposable native fixture',true,now()+interval '1 hour') RETURNING id`,
      [
        projectId,
        sessionId,
        approval.id,
        author,
        repo.repositoryId,
        repo.repository,
        repo.defaultBranch,
        repo.seedCommit,
      ],
    )
    assert.ok(grant)
    status(await bind({ ...destination, repositoryId: '6800840999' }), 404)
    status(await bind(destination, admin), 404)
    const binding = await bind()
    status(binding, 200)
    assert.equal((await bind()).body, binding.body)
    const bindingId = binding.json<{ id: string }>().id
    const exportKey = randomUUID()
    const renderExport = () =>
      request(root + '/exports', { key: exportKey, payload: { expectedRevision: 2, bindingId } })
    const exported = await renderExport()
    status(exported, 200)
    const render = exported.json<FounderBuildExport>()
    assert.equal(render.manifest.versionId, versionId)
    assert.equal(render.manifest.approvalId, approval.id)
    assert.equal(render.sha256, sha(canonicalJson(render.manifest)))

    const newBrief = await accepted(child.w.mission, 'Replacement Brief must stay outside the native B2 transfer.')
    assert.notEqual(newBrief.sourceId, pack.manifest.brief.sourceId)
    assert.notEqual(newBrief.missionRevision, pack.manifest.brief.missionRevision)
    assert.equal((await request(root)).body, handoff.body)
    const transferKey = randomUUID()
    const begin = { expectedRevision: 3, exportId: render.id, exportSha256: render.sha256 }
    const prepare = (payload = begin, actor = author) =>
      request(root + '/transfers', { payload, key: transferKey, actor })
    status(await prepare(), 404)
    const branch = 'Finch/Local-Review'
    await owner.query(
      `INSERT INTO sophia.founder_build_transfer_grants
       (project_id,session_id,approval_id,grant_id,source_package_sha256,behavior_sha256,test_vectors_sha256,
        implementation_branch,run_local_tests,enabled,expires_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,true,true,now()+interval '1 hour')`,
      [
        projectId,
        sessionId,
        approval.id,
        grant.id,
        child.target.binding.parent.packageSha256,
        pack.manifest.files.behavior.sha256,
        pack.manifest.files.vectors.sha256,
        branch,
      ],
    )
    status(await prepare(), 404)
    await owner.query('UPDATE sophia.founder_build_transfer_grants SET source_package_sha256=$2 WHERE grant_id=$1', [
      grant.id,
      pack.sha256,
    ])
    status(await prepare({ ...begin, exportId: randomUUID() }), 404)
    status(await prepare(begin, admin), 404)
    const storedTransfers = () =>
      owner.query<{ id: string }>(
        'SELECT id FROM sophia.founder_build_transfers WHERE (project_id,session_id,approval_id)=($1,$2,$3)',
        [projectId, sessionId, approval.id],
      )
    await assert.rejects(
      withActor(pool, author, 'write', (c) =>
        c.query('SELECT sophia.write_founder_build_transfer($1,$2,$3,NULL,$4,$5)', [
          projectId,
          sessionId,
          approval.id,
          transferKey,
          JSON.stringify(begin),
        ]),
      ),
      (error: unknown) => {
        const failure = error as { code?: string; cause?: { code?: string } }
        assert.equal(failure.code, 'not_found')
        assert.equal(failure.cause?.code, '22023')
        return true
      },
    )
    assert.equal((await storedTransfers()).rowCount, 0)
    const bearer = await signedActor(author)
    await losePostAcknowledgement(root + '/transfers', (origin) =>
      fetch(new URL(root + '/transfers', origin), {
        method: 'POST',
        headers: {
          authorization: `Bearer ${bearer}`,
          'content-type': 'application/json',
          'idempotency-key': transferKey,
        },
        body: JSON.stringify(begin),
      }),
    )
    const sealed = await prepare()
    status(sealed, 200)
    const transfer = sealed.json<FounderBuildTransferReceipt>()
    assert.deepEqual((await storedTransfers()).rows, [{ id: transfer.id }])
    assert.equal((await prepare()).body, sealed.body)
    assert.equal(transfer.manifest.sourcePackageSha256, pack.sha256)
    assert.equal(transfer.manifest.approvedPrototypeManifestSha256, manifestSha256)
    assert.equal(transfer.manifest.versionId, versionId)
    assert.equal(transfer.manifest.approvalId, approval.id)
    assert.equal(transfer.manifest.parentVersionId, result.parentVersionId)
    assert.equal(transfer.manifest.assetProfile, 'native_self_contained')
    assert.deepEqual(transfer.manifest.brief, pack.manifest.brief)
    assert.deepEqual(transfer.manifest.componentIds, pack.manifest.componentIds)
    assert.deepEqual(transfer.manifest.acceptanceCriteria, approve.acceptanceCriteria)
    assert.equal(transfer.manifest.selectedDirectionId, result.directionId)
    assert.deepEqual(
      transfer.manifest.directions.map((direction) => direction.id),
      [result.directionId],
    )
    assert.deepEqual(transfer.manifest.nativeApproval, {
      runId: child.receipt.id,
      bindingSha256: pack.manifest.revision.bindingSha256,
      approvedAt: approval.approvedAt,
      directionEvidence: { selected: 'B', notSelected: ['A'] },
    })
    assert.deepEqual(transfer.manifest.authority, {
      grantId: grant.id,
      implementationBranch: branch,
      writeScope: 'local_implementation_branch',
      effects: ['edit_checkout', 'run_local_tests'],
      allowance: 'unknown',
    })

    const transferPath = root + '/transfers/' + transfer.id
    const download = await request(transferPath + '/bundle')
    status(download, 200)
    const transferBytes = download.rawPayload
    const actual = JSON.parse(transferBytes.toString('utf8')) as {
      manifest: FounderBuildTransferReceipt['manifest']
      files: Record<FounderBuildTransferFileRole, string>
    }
    assert.equal(transferBytes.toString('utf8'), canonicalJson(actual))
    assert.deepEqual(actual.manifest, transfer.manifest)
    assert.equal(sha(canonicalJson(actual.manifest)), transfer.manifestSha256)
    assert.equal(sha(transferBytes.toString('utf8')), transfer.sha256)
    assert.equal(transferBytes.length, transfer.byteCount)
    const comparison = {
      source: child.result.source.text,
      export: child.result.export.text,
      behavior: child.result.behaviorContract,
      vectors: child.result.testVectors,
      brief: child.w.stored,
    }
    for (const [fileRole, text] of Object.entries(actual.files)) {
      const key = fileRole as FounderBuildTransferFileRole
      const descriptor = transfer.manifest.files[key]
      const raw = await request(transferPath + '/files/' + key)
      status(raw, 200)
      assert.deepEqual(raw.rawPayload, Buffer.from(text, 'utf8'))
      assert.equal(descriptor.sha256, sha(text))
      assert.equal(descriptor.bytes, Buffer.byteLength(text, 'utf8'))
      if (key !== 'instructions') assert.equal(text, comparison[key])
      if (key !== 'brief' && key !== 'instructions') {
        const source = pack.manifest.files[key]
        const original = await request(sourcePath + '/files/' + source.sourceId)
        status(original, 200)
        assert.deepEqual(original.json(), { file: source, text })
      }
    }
    assert.match(actual.files.instructions, /not selected: Shore queue first/u)
    assert.match(
      actual.files.instructions,
      /git symbolic-ref --quiet HEAD returns exactly refs\/heads\/Finch\/Local-Review/u,
    )
    assert.ok(!transferBytes.includes(Buffer.from('Replacement Brief must stay outside')))
    assert.deepEqual(Object.keys(actual.files).toSorted(), [
      'behavior',
      'brief',
      'export',
      'instructions',
      'source',
      'vectors',
    ])
    assert.ok(!transferBytes.includes(Buffer.from(child.feedback.id)))
    const discovery = await request(root + '/transfers')
    status(discovery, 200)
    assert.deepEqual(discovery.json<FounderBuildTransferStatus>().transfer, transfer)
    status(await request(root + '/transfers', { actor: admin }), 404)
    assert.equal((await renderExport()).body, exported.body)

    const tester = randomUUID()
    const implementationAuthor = randomUUID()
    await owner.query(
      `INSERT INTO sophia.project_members(project_id,actor_id,role,active)
       VALUES($1,$2,'viewer',true),($1,$3,'viewer',true)`,
      [projectId, tester, implementationAuthor],
    )
    const artifact = await readFile(new URL('./fixtures/finch-explore-source/full-verifier-app.ts', import.meta.url))
    const git = await prepareVerifierGitFixture(checkout, transferBytes, branch, artifact)
    const serving = await createVerifierServing(checkout, owner)
    t.after(() => serving.close())
    const active = await serving.start(1)
    const report = {
      transferSha256: transfer.sha256,
      evidence: {
        expectedRevision: 4,
        exportId: render.id,
        exportSha256: render.sha256,
        repositoryId: repo.repositoryId,
        candidateSha: git.candidateSha,
        mergeSha: git.mergeSha,
        deployedSha: git.mergeSha,
        deploymentReference: active.client.origin,
      },
    }
    const returnKey = randomUUID()
    const submitReturn = (payload = report, actor = author) =>
      request(transferPath + '/returns', { payload, key: returnKey, actor })
    status(await request(root + '/returns', { payload: report.evidence }), 409)
    status(await submitReturn({ ...report, transferSha256: render.sha256 }), 409)
    status(await submitReturn(report, admin), 404)
    const returnedResponse = await submitReturn()
    status(returnedResponse, 200)
    const returned = returnedResponse.json<FounderBuildTransferReturn>()
    assert.equal(returned.return.status, 'reported')
    assert.equal((await submitReturn()).body, returnedResponse.body)
    const signedRequest = (path: string, payload?: object, actor: string = author, key: string = randomUUID()) =>
      request(path, { actor, key, ...(payload ? { payload } : {}) })
    await exerciseFullVerifier(
      {
        owner,
        request: signedRequest,
        freshRead: (path, actor: string = author) => request(path, { actor }),
        projectId,
        sessionId,
        founder: author,
        editor: admin,
        tester,
        author: implementationAuthor,
        otherApprovalId: randomUUID(),
        approval,
        schema: 'installed',
      },
      root,
      transferPath,
      returned,
      { git, bundle: transferBytes, serving, active },
    )

    await owner.query('UPDATE sophia.founder_build_grants SET enabled=false WHERE id=$1', [grant.id])
    status(await request(transferPath + '/bundle'), 404)
    status(await prepare(), 404)
    status(await submitReturn(), 404)
    await owner.query('UPDATE sophia.founder_build_grants SET enabled=true WHERE id=$1', [grant.id])
    assert.deepEqual((await request(transferPath + '/bundle')).rawPayload, transferBytes)
    assert.equal((await prepare()).body, sealed.body)
    assert.equal((await submitReturn()).body, returnedResponse.body)
    await owner.query(
      'UPDATE sophia.native_interactive_revision_releases SET revoked_at=now() WHERE (project_id,id)=($1,$2)',
      [projectId, pack.manifest.revision.feedback.releaseId],
    )
    for (const path of [
      root,
      root + '/destination',
      root + '/transfers',
      transferPath + '/bundle',
      transferPath + '/verification',
    ]) {
      status(await request(path), 404)
    }
    status(await prepare(), 404)
    status(await submitReturn(), 404)
    status(await request(child.versionPath + '/source-package'), 200)
    const ledger = await childResultLedger(child)
    assert.deepEqual(
      [ledger.command, ledger.dispatch, ledger.reserved, ledger.held, ledger.spent, ledger.reservation],
      [1, 1, '0.000000', '0.000000', '0.000000', []],
    )
    const persisted = await owner.query<{ sha256: string }>(
      'SELECT sha256 FROM sophia.founder_build_transfers WHERE id=$1',
      [transfer.id],
    )
    assert.deepEqual(persisted.rows, [{ sha256: transfer.sha256 }])
    const evidence = process.env.SOPHIA_TEST_FOUNDER_TRANSFER_EVIDENCE
    if (evidence) {
      await writeFile(join(evidence, 'finch-native-B2.sophia-build-transfer.json'), transferBytes)
      await writeFile(join(evidence, 'finch-native-B2.build-brief.txt'), actual.files.instructions)
    }
    t.diagnostic(
      JSON.stringify({
        kind: 'A95 signed native owner transfer',
        projectId,
        approval,
        transfer,
        returned,
        newBrief,
        measuredFiles: Object.keys(actual.files).length,
        ledger,
        sourceRevocation: 404,
        providerCalls: 0,
      }),
    )
  })

  it('writes and replays feedback on the original served native B1 without admitting work', async (t) => {
    const sample = await openFinch()
    const { w, grantId } = sample
    const transport = await w.runtime.resultTransport()
    const { result } = await transport.interactiveResult(sample.result)
    const { sessionId, versionId, manifestSha256, entrySha256 } = result
    const path = `/api/v1/projects/${w.projectId}/explore/sessions/${sessionId}/versions/${versionId}/feedback`
    const minted = await request(`${path}/preview-permits`, { payload: { manifestSha256, entrySha256 } })
    status(minted, 200)
    const permit = parseManagedExploreFeedbackPreviewPermit(minted.json<unknown>())
    assert.equal(permit.versionId, versionId)
    const { viewId } = permit
    const payload = {
      text: 'Keep vessel acknowledgement before the shore assignment.',
      target: { scope: 'version', viewId, manifestSha256, entrySha256 },
    }
    const key = randomUUID()
    const submit = (body: object = payload, requestKey = key) => request(path, { payload: body, key: requestKey })
    const beforeEffects = await feedbackEffects(sample)

    await t.test('refuses a HEAD-only proof, changed identity and a different actor', async () => {
      const content = previewContent()
      const head = await content(new Request(permit.url, { method: 'HEAD', headers: { origin: studioOrigin } }))
      assert.equal(head.status, 200)
      status(await submit(), 409)
      status(await request(path, { actor: admin, key, payload }), 404)
      status(await request(path, { actor: unrelated }), 404)
      status(await submit({ ...payload, target: { ...payload.target, entrySha256: sha('wrong native entry') } }), 409)
      const unknownVersion = path.replace(versionId, randomUUID())
      status(await request(unknownVersion, { key, payload }), 404)
      assert.deepEqual((await request(path)).json<unknown>(), [])

      const frame = await content(
        new Request(new URL('document.html', permit.url), {
          headers: { 'sec-fetch-dest': 'iframe', 'sec-fetch-mode': 'navigate', 'sec-fetch-site': 'same-origin' },
        }),
      )
      assert.equal(frame.status, 200)
    })

    const saved = await submit()
    status(saved, 202)
    const receipt = parseManagedExploreFeedback(saved.json<unknown>())
    assert.deepEqual(receipt, {
      id: receipt.id,
      projectId: w.projectId,
      sessionId,
      artifactId: sessionId,
      versionId,
      actorId: author,
      target: payload.target,
      text: payload.text,
      operation: 'comment',
      status: 'submitted',
      servedAt: receipt.servedAt,
      createdAt: receipt.createdAt,
    })
    await t.test('reads the original receipt, replays after proof expiry, and still rechecks access', async () => {
      assert.deepEqual((await request(path, { server: paused })).json<unknown>(), [receipt])
      const retry = await submit()
      status(retry, 202)
      assert.deepEqual(retry.json<unknown>(), receipt)
      status(await submit({ ...payload, text: 'Changed note.' }), 409)
      await owner.query(
        `UPDATE sophia.managed_explore_preview_permits SET issued_at=clock_timestamp()-interval '11 minutes',
           expires_at=clock_timestamp()-interval '2 minutes', served_at=clock_timestamp()-interval '3 minutes'
         WHERE token_sha256=$1`,
        [viewId],
      )
      status(await submit(payload, randomUUID()), 409)
      assert.deepEqual((await submit()).json<unknown>(), receipt)
      status(await request(path, { actor: admin, payload, key }), 404)
      await owner.query(
        'UPDATE sophia.native_interactive_source_releases SET revoked_at=now() WHERE (project_id,grant_id,source_id)=($1,$2,$3)',
        [w.projectId, grantId, w.note.sourceId],
      )
      status(await request(path), 404)
      status(await submit(), 404)
      status(await submit(payload, randomUUID()), 404)
    })
    const retained = await owner.query('SELECT id FROM sophia.managed_explore_feedback WHERE project_id=$1', [
      w.projectId,
    ])
    assert.deepEqual(retained.rows, [{ id: receipt.id }])
    const afterEffects = await feedbackEffects(sample)
    assert.deepEqual(afterEffects, beforeEffects)
    t.diagnostic(
      JSON.stringify({
        kind: 'A81 native B1 feedback',
        versionId,
        manifestSha256,
        entrySha256,
        count: retained.rowCount,
        state: afterEffects,
        providerCalls: 0,
      }),
    )
  })

  it('preflights the exact saved Finch revision on the signed read path without admitting work', async (t) => {
    const { sample, result, versionPath, path, feedback, payload } = await saveFinchRevisionFeedback()
    const { w, run } = sample
    const fetched = await request(`${versionPath}/source-package`)
    status(fetched, 200)
    const pack = fetched.json<NativeInteractiveExploreSourcePackage>()
    const { files, releases } = pack.manifest
    assert.equal(files.behavior.sha256, '1d61cb3670a866e1663d67f7dba58abc46190737c3d14250a27e39f20b9fc506')
    assert.equal(files.vectors.sha256, '2e832f542ff102f43615fa60dce862b22caddc29070e0e32c85340558747de86')
    const effects = await revisionEffects(sample)
    const progress = await sample.progress()
    const fetch = t.mock.method(globalThis, 'fetch', () => {
      throw new Error('Revision preflight must not make external requests')
    })

    status(await app.inject({ method: 'POST', url: path, payload }), 401)
    const first = await app.inject({
      method: 'POST',
      url: path,
      headers: { authorization: `Bearer ${await signedActor(author)}` },
      payload,
    })
    status(first, 200)
    assert.equal(first.headers['cache-control'], 'private, no-store')
    const view = first.json<NativeInteractiveRevisionPreflight>()
    const binding = {
      projectId: w.projectId,
      actorId: author,
      lineageRevision: 1,
      brief: run.brief,
      briefSourceReleases: releases,
      parent: { ...result, artifactId: result.sessionId, runId: run.id, files },
      feedback,
      feedbackBodySha256: sha(feedback.text),
    }
    assert.deepEqual(view, {
      state: 'target_ready',
      binding,
      bindingSha256: sha(canonicalJson(['sophia.native-interactive-revision-preflight.v1', binding])),
      admission: { state: 'unavailable', reason: 'child_execution_authority_unavailable' },
    })
    const sameKey = randomUUID()
    for (const repeat of await Promise.all([
      request(path, { payload, key: sameKey }),
      request(path, { payload, key: sameKey }),
      request(path, { payload, server: paused }),
    ])) {
      status(repeat, 200)
      assert.equal(repeat.body, first.body)
    }
    for (const actor of [admin, unrelated]) status(await request(path, { payload, actor }), 422)
    status(await request(path.replace(w.projectId, w.otherProject), { payload }), 422)
    status(await request(path.replace(result.versionId, randomUUID()), { payload }), 422)
    status(await request(path, { payload: { ...payload, feedbackId: randomUUID() } }), 422)
    status(await request(path, { payload: { ...payload, text: 'Replace the saved comment' } }), 422)
    status(await request(path, { payload: { ...payload, grantId: sample.grantId, termsId: run.termsId } }), 422)
    for (const stale of [
      { missionRevision: payload.missionRevision + 1 },
      { decisionId: randomUUID() },
      { decisionRevision: payload.decisionRevision + 1 },
      { manifestSha256: sha('wrong manifest') },
      { entrySha256: sha('wrong rendition') },
      { expectedLineageRevision: 2 },
    ]) {
      status(await request(path, { payload: { ...payload, ...stale }, key: sameKey }), 409)
    }
    const b1 = await quote(w)
    assert.equal(b1.state, 'ready')
    status(await request(w.path, { payload: { ...confirmed(b1), termsId: view.bindingSha256 } }), 409)
    status(
      await request(path.replace('/revision-preflight', '/revisions'), {
        payload: { ...payload, bindingSha256: view.bindingSha256, grantId: sample.grantId, termsId: run.termsId },
      }),
      503,
    )
    assert.equal((await request(`${versionPath}/source-package`)).body, fetched.body)
    assert.deepEqual(await sample.progress(), progress)
    assert.deepEqual(await revisionEffects(sample), effects)
    assert.equal(fetch.mock.callCount(), 0)
    t.diagnostic(
      JSON.stringify({
        kind: 'A91 signed read-only B2 preflight',
        parent: result,
        feedbackId: feedback.id,
        feedbackBodySha256: view.binding.feedbackBodySha256,
        briefingSourceSha256: view.binding.brief.sha256,
        releaseCount: releases.length,
        bindingSha256: view.bindingSha256,
        admission: view.admission,
        effects,
        providerCalls: fetch.mock.callCount(),
      }),
    )
  })

  it('rechecks accepted Brief releases independently of the original served view', async () => {
    const { sample, path, feedback, payload } = await saveFinchRevisionFeedback()
    const { w, grantId } = sample
    const first = await request(path, { payload })
    status(first, 200)
    await owner.query(
      `UPDATE sophia.managed_explore_preview_permits SET issued_at=clock_timestamp()-interval '11 minutes',
          expires_at=clock_timestamp()-interval '2 minutes', served_at=clock_timestamp()-interval '3 minutes'
        WHERE token_sha256=$1`,
      [feedback.target.viewId],
    )
    const afterExpiry = await request(path, { payload })
    status(afterExpiry, 200)
    assert.equal(afterExpiry.body, first.body)
    const { missionRevision, decisionId, decisionRevision, sourceId } = await accepted(
      w.mission,
      'Current Finch handoff Brief, after the B1 publication.',
    )
    const current = { ...payload, missionRevision, decisionId, decisionRevision }
    status(await request(path, { payload }), 409)
    status(await request(path, { payload: current }), 409)
    await release(w.projectId, grantId, sourceId)
    const resolved = await request(path, { payload: current })
    status(resolved, 200)
    const { binding, admission } = resolved.json<NativeInteractiveRevisionPreflight>()
    assert.equal(binding.brief.sourceId, sourceId)
    assert.deepEqual(
      binding.briefSourceReleases.map((item) => item.sourceId),
      [sourceId],
    )
    assert.deepEqual(binding.feedback, feedback)
    assert.equal(admission.state, 'unavailable')
    await owner.query(
      'UPDATE sophia.native_interactive_source_releases SET revoked_at=now() WHERE (project_id,grant_id,source_id)=($1,$2,$3)',
      [w.projectId, grantId, sourceId],
    )
    const effects = await revisionEffects(sample)
    status(await request(path, { payload: current }), 409)
    assert.deepEqual(await revisionEffects(sample), effects)
  })

  it('refuses an advanced lineage, an ineligible parent file, a revoked parent release and a removed actor', async () => {
    const { sample, result, path, versionPath, payload } = await saveFinchRevisionFeedback()
    const { w, grantId } = sample
    const proof = await request(path, { payload })
    status(proof, 200)
    const { binding } = proof.json<NativeInteractiveRevisionPreflight>()
    const file = binding.parent.files.source.sourceId
    const setFileEligibility = (eligible: boolean) =>
      owner.query('UPDATE sophia.source_objects SET eligible=$3 WHERE (project_id,id)=($1,$2)', [
        w.projectId,
        file,
        eligible,
      ])
    await setFileEligibility(false)
    status(await request(path, { payload }), 422)
    await setFileEligibility(true)
    status(await request(path, { payload }), 200)
    const newVersion = await retainNewerFinchFixture(w.projectId, result)
    const effects = await revisionEffects(sample)
    status(await request(path, { payload }), 409)
    status(await request(path, { payload: { ...payload, expectedLineageRevision: 2 } }), 409)
    status(await request(path.replace(result.versionId, newVersion), { payload }), 422)
    status(await request(`${versionPath}/feedback`), 200)
    assert.deepEqual(await revisionEffects(sample), effects)
    await owner.query(
      'UPDATE sophia.native_interactive_source_releases SET revoked_at=now() WHERE (project_id,grant_id,source_id)=($1,$2,$3)',
      [w.projectId, grantId, w.brief.sourceId],
    )
    status(await request(path, { payload }), 422)

    const active = await saveFinchRevisionFeedback()
    status(await request(active.path, { payload: { ...active.payload, feedbackId: payload.feedbackId } }), 422)
    await owner.query('UPDATE sophia.project_members SET active=false WHERE (project_id,actor_id)=($1,$2)', [
      active.sample.w.projectId,
      author,
    ])
    status(await request(active.path, { payload: active.payload }), 422)
  })

  it('requires a separately installed, released Finch child for a read-only quote and one concurrent admission', async (t) => {
    const b2 = await childRevisionFixture()
    assert.deepEqual(await b2.childQuote(), { state: 'unavailable' })
    await b2.child.hello(installationFingerprint(resultToolDigest))
    await b2.releaseInputs()
    await b2.releaseFeedback()
    assert.deepEqual(await b2.childQuote(), { state: 'unavailable' })
    await b2.child.hello(installationFingerprint(toolDigest))
    assert.deepEqual(await b2.childQuote(), { state: 'unavailable' })
    await b2.child.hello(digest('wrong child closure'), childRole, childRoute)
    assert.deepEqual(await b2.childQuote(), { state: 'unavailable' })
    await b2.ready()
    const initial = await revisionEffects(b2.sample)
    assert.deepEqual(await b2.childQuote(app), { state: 'unavailable' })
    assert.equal(
      (await request(b2.path, { payload: b2.payload, server: childAdmission })).body,
      b2.confirmedTarget.body,
    )
    const shown = await b2.childQuote()
    assert.equal(shown.state, 'ready')
    assert.deepEqual(await b2.childQuote(), shown)
    assert.deepEqual(await revisionEffects(b2.sample), initial)
    assert.equal(shown.resource.grantId, b2.childGrant)
    assert.equal(shown.resource.toolDigest, childTools)
    assert.equal(shown.resource.provider, provider)
    assert.equal(shown.resource.capUsd, '0.400000')
    const root = await quote(b2.w)
    assert.equal(root.state, 'ready')
    assert.equal(root.resource.grantId, b2.sample.grantId)
    assert.equal(root.resource.payerLabel, shown.resource.payerLabel)
    const start = await b2.confirmation()
    const fetch = t.mock.method(globalThis, 'fetch', () => {
      throw new Error('B2 admission fixture must not call a provider')
    })
    status(await b2.start(start, randomUUID(), app), 503)
    status(await b2.start({ ...start, bindingSha256: sha('substitution') }, randomUUID()), 409)
    status(await b2.start({ ...start, grantId: b2.sample.grantId, termsId: root.termsId }, randomUUID()), 409)
    status(await b2.start(start, b2.sample.key), 409)
    status(
      await request(b2.w.path, { payload: { ...confirmed(root), grantId: start.grantId, termsId: start.termsId } }),
      409,
    )
    status(await request(b2.startPath, { payload: start, actor: admin, server: childAdmission }), 422)
    status(
      await request(b2.startPath.replace(b2.w.projectId, b2.w.otherProject), {
        payload: start,
        server: childAdmission,
      }),
      422,
    )
    const keys = [randomUUID(), randomUUID()]
    const submits = await Promise.all(keys.map((key) => b2.start(start, key)))
    assert.deepEqual(
      submits.map((res) => res.statusCode).toSorted((a, b) => a - b),
      [202, 409],
    )
    const winner = submits.findIndex((res) => res.statusCode === 202)
    const acceptedStart = submits[winner]
    const key = keys[winner]
    assert.ok(acceptedStart && key)
    const receipt = acceptedStart.json<NativeInteractiveRevisionReceipt>()
    assert.equal(receipt.sessionId, b2.result.sessionId)
    assert.equal(receipt.parentVersionId, b2.result.versionId)
    assert.equal(receipt.directionId, b2.result.directionId)
    assert.equal(receipt.bindingSha256, b2.target.bindingSha256)
    assert.notEqual(receipt.id, b2.sample.run.id)
    assert.notEqual(receipt.attemptId, b2.sample.run.attemptId)
    assert.equal((await b2.start(start, key, paused)).body, acceptedStart.body)
    status(await b2.start({ ...start, termsId: sha('changed replay terms') }, key), 409)
    status(
      await request(b2.w.path, {
        payload: { ...confirmed(root), grantId: start.grantId, termsId: start.termsId },
        key,
      }),
      409,
    )
    assert.deepEqual(await b2.childQuote(), { state: 'unavailable' })
    const queued = await request(`${b2.w.path}/${receipt.id}/progress`)
    status(queued, 200)
    assert.equal(queued.json<NativeInteractiveProgress>().stage, 'queued')
    status(await request(`${b2.w.path}/${receipt.id}`), 422)
    const effects = await revisionEffects(b2.sample)
    assert.equal(effects.runs, initial.runs + 1)
    assert.equal(effects.attempts, initial.attempts + 1)
    assert.equal(effects.allowances, initial.allowances + 1)
    assert.equal(effects.versions, initial.versions)
    assert.equal(effects.feedback, initial.feedback)
    assert.equal((await dispatch()).outcomes.filter((o) => o.result === 'enqueued').length, 1)
    await verifyChildRuntime(b2, receipt)
    assert.equal(fetch.mock.callCount(), 0)
    t.diagnostic(
      JSON.stringify({ kind: 'A92 signed disposable child', receipt, providerCalls: fetch.mock.callCount() }),
    )
  })

  it('requires exact child releases, rechecks capacity, and denies a revoked child before dispatch', async (t) => {
    const b2 = await childRevisionFixture(0.35)
    const { w } = b2
    await b2.ready()
    assert.deepEqual(await b2.childQuote(), { state: 'unavailable' })
    await b2.releaseInputs()
    assert.deepEqual(await b2.childQuote(), { state: 'unavailable' })
    await b2.releaseFeedback()
    const available = await b2.childQuote()
    assert.equal(available.state, 'ready')
    assert.equal(available.resource.capUsd, '0.250000')
    const initial = await b2.confirmation()
    await owner.query('UPDATE sophia.research_grants SET task_cap_usd=0.475,total_cap_usd=0.475 WHERE project_id=$1', [
      w.projectId,
    ])
    const smaller = await b2.childQuote()
    assert.equal(smaller.state, 'ready')
    assert.equal(smaller.resource.capUsd, '0.125000')
    assert.notEqual(smaller.termsId, initial.termsId)
    status(await b2.start(initial, randomUUID()), 409)
    const current = await b2.confirmation()
    const key = randomUUID()
    const admission = await b2.start(current, key)
    status(admission, 202)
    const receipt = admission.json<NativeInteractiveRevisionReceipt>()
    const changed = await owner.query(
      'UPDATE sophia.native_interactive_revision_releases SET revoked_at=now() WHERE (project_id,grant_id)=($1,$2)',
      [w.projectId, b2.childGrant],
    )
    assert.equal(changed.rowCount, 1)
    const denied = await dispatch()
    assert.equal(denied.outcomes.filter((o) => o.result === 'denied').length, 1)
    const queue = await b2.child.call('commands?after=0&waitMs=0')
    status(queue, 200)
    assert.deepEqual(queue.json<{ commands: unknown[] }>().commands, [])
    const progress = await request(`${w.path}/${receipt.id}/progress`)
    status(progress, 200)
    assert.equal(progress.json<NativeInteractiveProgress>().stage, 'stopped')
    assert.equal((await b2.start(current, key, paused)).body, admission.body)
    assert.deepEqual(await b2.childQuote(), { state: 'unavailable' })
    await owner.query('UPDATE sophia.project_members SET active=false WHERE (project_id,actor_id)=($1,$2)', [
      w.projectId,
      author,
    ])
    status(await b2.start(current, key), 403)
    t.diagnostic(JSON.stringify({ kind: 'A92 capacity and revocation', receipt, dispatch: 'denied', replay: 202 }))
  })

  it('refuses a stale Finch target and keeps a queued revision fenced across an installation change', async () => {
    const b2 = await childRevisionFixture()
    await b2.ready()
    await b2.releaseInputs()
    await b2.releaseFeedback()
    const previouslyQuoted = await b2.confirmation()
    const stale = await b2.start({ ...previouslyQuoted, expectedLineageRevision: 2 }, randomUUID())
    status(stale, 409)
    const key = randomUUID()
    const admitted = await b2.start(previouslyQuoted, key)
    status(admitted, 202)
    await b2.child.hello(installationFingerprint(resultToolDigest))
    assert.equal((await dispatch()).outcomes.filter((o) => o.result === 'denied').length, 1)
    await retainNewerFinchFixture(b2.w.projectId, b2.result)
    assert.equal((await b2.start(previouslyQuoted, key)).body, admitted.body)
    status(await b2.start(previouslyQuoted, randomUUID()), 409)
    await owner.query(
      'UPDATE sophia.native_interactive_source_releases SET revoked_at=now() WHERE (project_id,grant_id,source_id)=($1,$2,$3)',
      [b2.w.projectId, b2.sample.grantId, b2.w.brief.sourceId],
    )
    status(await b2.start(previouslyQuoted, key), 422)
  })

  const feedbackBrowser = process.env.SOPHIA_TEST_FINCH_FEEDBACK_BROWSER?.trim()
  it(
    'saves exact native B1 feedback through normal Studio Tasks at both widths',
    { skip: !feedbackBrowser },
    async (t) => {
      assert.ok(feedbackBrowser)
      const tlsDir = process.env.SOPHIA_TEST_FINCH_FEEDBACK_TLS_DIR?.trim()
      assert.ok(tlsDir, 'The local Chromium test needs an isolated localhost TLS fixture')
      const browser = await startFinchFeedbackBrowser(t, tlsDir)
      const saved = await saveFinchRevisionFeedback()
      const { sample, commit, feedback } = saved
      const { w } = sample
      const beforeEffects = await feedbackEffects(sample)
      const runner = new URL('../../studio/e2e-served/native-finch-feedback.ts', import.meta.url)
      const { exerciseNativeFinchFeedback } = (await import(runner.href)) as {
        exerciseNativeFinchFeedback: (
          executablePath: string,
          fixture: {
            apiOrigin: string
            projectId: string
            token: string
            actorId: string
            previewOrigin: string
            commit: NativeInteractiveResultReceipt
            bindStudioOrigin: (host: string) => void
            retainFixtureVersion: () => Promise<string>
          },
        ) => Promise<Array<{ versionId: string; receiptId: string; fixtureVersionId: string; width: number }>>
      }
      let retainedVersion: Promise<string> | undefined
      const publishChild = async () => {
        const child = await openFinchChild(saved)
        status(await child.deliver(), 204)
        const runtime = await child.child.resultTransport()
        const published = await runtime.interactiveRevisionResult(child.result)
        assert.equal(published.result.parentVersionId, commit.result.versionId)
        status(await child.terminal(), 204)
        return published.result.versionId
      }
      const results = await exerciseNativeFinchFeedback(feedbackBrowser, {
        ...browser,
        projectId: w.projectId,
        token: await signedActor(author),
        actorId: author,
        commit,
        retainFixtureVersion: () => (retainedVersion ??= publishChild()),
      })
      const stored = await owner.query(
        'SELECT id,version_id,actor_id FROM sophia.managed_explore_feedback WHERE project_id=$1 ORDER BY created_at',
        [w.projectId],
      )
      assert.deepEqual(stored.rows, [
        { id: feedback.id, version_id: commit.result.versionId, actor_id: author },
        ...results.map(({ receiptId, versionId }) => ({
          id: receiptId,
          version_id: versionId,
          actor_id: author,
        })),
      ])
      assert.deepEqual(await feedbackEffects(sample), { ...beforeEffects, versions: beforeEffects.versions + 1 })
      t.diagnostic(
        JSON.stringify({
          kind: 'signed Tasks native B1 feedback after retained B2',
          results,
          retainedB2: true,
          providerCalls: 0,
        }),
      )
    },
  )

  for (const { width, retry } of [
    { width: 390, retry: true },
    { width: 1440, retry: false },
    { width: 390, retry: false },
  ]) {
    const scenario = retry ? 'after a terminal child without a preview' : 'from earlier saved feedback'
    it(
      `checks and recovers Finch B2 ${scenario} at ${String(width)} px`,
      { skip: !feedbackBrowser, timeout: 270_000 },
      async (t) => {
        assert.ok(feedbackBrowser)
        const tlsDir = process.env.SOPHIA_TEST_FINCH_FEEDBACK_TLS_DIR?.trim()
        assert.ok(tlsDir)
        const browser = await startFinchFeedbackBrowser(t, tlsDir, true)
        const runner = new URL('../../studio/e2e-served/native-finch-revision.ts', import.meta.url)
        const runnerModule: unknown = await import(runner.href)
        const { sample, commit } = await retainFinchRoot()
        const { w } = sample
        let child: Awaited<ReturnType<typeof childRevisionFixture>> | undefined
        const baseline = await revisionEffects(sample)
        const verifyUnstarted = async () => {
          const effects = await revisionEffects(sample)
          for (const key of ['runs', 'attempts', 'allowances', 'versions', 'results'] as const) {
            assert.equal(effects[key], baseline[key], key)
          }
        }
        const browserFixture = {
          ...browser,
          projectId: w.projectId,
          token: await signedActor(author),
          actorId: author,
          commit,
          ...finchRevisionScenario(sample.result),
          briefRevision: sample.run.brief.missionRevision,
          verifyUnstarted,
          prepare: async (feedback: ReturnType<typeof parseManagedExploreFeedback>) => {
            child = await childRevisionFixture(undefined, savedFinchTarget(sample, commit, feedback))
            await child.ready()
            await child.releaseInputs()
            await child.releaseFeedback()
          },
          demote: async () => {
            await owner.query("UPDATE sophia.project_members SET role='viewer' WHERE (project_id,actor_id)=($1,$2)", [
              w.projectId,
              author,
            ])
          },
          reduceCap: async () => {
            await owner.query('UPDATE sophia.research_grants SET task_cap_usd=0.125 WHERE project_id=$1', [w.projectId])
          },
          ...(retry
            ? {
                finishWithoutResult: async (receipt: FinchChildReference) => {
                  assert.ok(child)
                  const admitted = await prepareFinchChild(child, receipt)
                  status(await admitted.deliver(), 204)
                  status(await admitted.terminal(), 204)
                  assert.equal((await child.childQuote()).state, 'ready')
                  const effects = await revisionEffects(sample)
                  assert.equal(effects.attempts, baseline.attempts + 1)
                  assert.equal(effects.versions, baseline.versions)
                },
              }
            : {}),
          publish: async (receipt: FinchChildReference) => {
            assert.ok(child)
            const admitted = await prepareFinchChild(child, receipt)
            status(await admitted.deliver(), 204)
            const runtime = await admitted.child.resultTransport()
            const published = await runtime.interactiveRevisionResult(admitted.result)
            status(await admitted.terminal(), 204)
            await verifyFinchChildReadback(admitted, published)
            const ledger = await childResultLedger(admitted)
            assert.deepEqual(ledger, {
              reserved: '0.000000',
              held: '0.000000',
              spent: '0.000000',
              versions: 2,
              results: 2,
              command: 1,
              dispatch: 1,
              reservation: [],
            })
            return published
          },
        }
        const { exerciseNativeFinchRevision } = runnerModule as {
          exerciseNativeFinchRevision: (
            browserPath: string,
            fixture: typeof browserFixture,
            width: number,
          ) => Promise<{
            original: ReturnType<typeof parseManagedExploreFeedback>
            other: ReturnType<typeof parseManagedExploreFeedback> | null
            terminalRunId: string | null
            later: ReturnType<typeof parseManagedExploreFeedback> | null
            publication: NativeInteractiveRevisionResultReceipt
            startStatuses: number[]
          }>
        }
        const result = await exerciseNativeFinchRevision(feedbackBrowser, browserFixture, width)
        const effects = await revisionEffects(sample)
        const childCount = retry ? 2 : 1
        assert.equal(effects.runs, baseline.runs + childCount)
        assert.equal(effects.attempts, baseline.attempts + childCount)
        assert.equal(effects.allowances, baseline.allowances + childCount)
        assert.equal(effects.versions, baseline.versions + 1)
        assert.equal(effects.feedback, baseline.feedback + (retry ? 1 : 3))
        assert.equal(result.original.versionId, commit.result.versionId)
        const expectedOtherVersion = retry ? undefined : commit.result.versionId
        assert.deepEqual(
          [result.other?.versionId, result.later?.versionId],
          [expectedOtherVersion, expectedOtherVersion],
        )
        t.diagnostic(
          JSON.stringify({
            kind: 'signed Studio Finch B2, scripted result transport',
            width,
            startStatuses: result.startStatuses,
            sessionId: commit.result.sessionId,
            b1: commit.result.versionId,
            b1EntrySha256: commit.result.entrySha256,
            originalFeedbackId: result.original.id,
            otherFeedbackId: result.other?.id ?? null,
            terminalRunId: result.terminalRunId,
            laterFeedbackId: result.later?.id ?? null,
            child: result.publication,
            providerCalls: 0,
          }),
        )
      },
    )
  }

  it('retains identity export as two files and refuses a late or stale result', async () => {
    const identity = await openFinch()
    const transport = await identity.w.runtime.resultTransport()
    const { result } = await transport.interactiveResult(identity.result)
    const path = `/api/v1/projects/${identity.w.projectId}/explore/sessions/${result.sessionId}/versions/${result.versionId}/source-package`
    const response = await request(path)
    status(response, 200)
    const { files, profile } = response.json<NativeInteractiveExploreSourcePackage>().manifest
    assert.equal(profile, 'standalone-html-v1')
    assert.equal(files.source.sha256, files.export.sha256)
    assert.notEqual(files.source.sourceId, files.export.sourceId)
    const withdrawal = `${identity.w.mission}/entries/${identity.w.note.entryId}/withdrawal`
    const view = await request(withdrawal, { actor: admin })
    status(view, 200)
    const confirmedWithdrawal = view.json<MissionWithdrawalPreview>()
    await mutation(withdrawal, {
      previewToken: confirmedWithdrawal.previewToken,
      expectedAffected: {
        entryIds: confirmedWithdrawal.entries.map(({ id }) => id),
        decisions: confirmedWithdrawal.decisions.map(({ id, revision }) => ({ id, revision })),
      },
    })
    status(await request(identity.progressPath), 422)
    status(await request(path), 404)
    status(await identity.w.runtime.call(resultCommand, identity.result), 409)

    const missing = await openFinch()
    const reserve = await missing.w.runtime.call('native-interactive/reserve', {
      ...missing.attempt,
      callId: 'offline-uncertain-publication',
      provider,
      kind: 'model',
      amountUsd: 0.05,
    })
    status(reserve, 200)
    status(await missing.w.runtime.call(resultCommand, missing.result), 409)
    status(await missing.terminal(), 204)
    const progress = await missing.progress()
    assert.equal(progress.stage, 'ended_without_result')
    assert.equal(progress.reason, 'completed_without_result')
    status(await missing.w.runtime.call(resultCommand, missing.result), 409)
    const { rows } = await owner.query(
      `SELECT g.status,a.uncertain_usd::text,
       (SELECT count(*)::int FROM sophia.managed_explore_versions WHERE project_id=$1) AS versions
     FROM sophia.native_interactive_runs r JOIN sophia.goals g ON (g.project_id,g.id)=(r.project_id,r.goal_id)
     JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
     WHERE (r.project_id,r.id)=($1,$2)`,
      [missing.w.projectId, missing.run.id],
    )
    assert.deepEqual(rows[0], { status: 'stopped', uncertain_usd: '0.050000', versions: 0 })
    const stale = await openFinch()
    await stale.w.runtime.hello()
    status(await stale.w.runtime.call(resultCommand, stale.result), 409)
    assert.equal((await stale.progress()).stage, 'outcome_unknown')
  })
  it('requires exactly one canonical behavior and vectors pin at the signed A90 writer', async () => {
    const exact = await openFinch({ tools: resultToolDigest })
    const retained = await exact.w.runtime.call(resultCommand, exact.result)
    status(retained, 200)
    assert.equal(retained.json<NativeInteractiveResultReceipt>().stage, 'draft_ready')
    const legacy = await openFinch({ evidence: { field: 'behavior', kind: 'conflict' } })
    status(await legacy.w.runtime.call(resultCommand, legacy.result), 200)

    for (const field of ['behavior', 'vectors'] as const) {
      for (const kind of ['omission', 'conflict', 'duplicate', 'noncanonical'] as const) {
        const sample = await openFinch({ tools: resultToolDigest, evidence: { field, kind } })
        const reserved = await reserveFinch(sample, 'finch-rejected-pins')
        status(reserved, 200)
        const reservationId = reserved.json<ResearchReservation>().reservationId
        status(
          await sample.w.runtime.call('native-interactive/settle', {
            ...sample.attempt,
            reservationId,
            outcome: 'uncertain',
          }),
          200,
        )
        const ledgerBefore = await finchLedger(sample)
        assert.equal(ledgerBefore.held, '0.050000')
        assert.equal(ledgerBefore.versions, 0)
        status(await sample.w.runtime.call(resultCommand, sample.result), 422)
        assert.deepEqual(await finchLedger(sample), ledgerBefore, field + ' ' + kind)
        assert.equal((await sample.progress()).stage, 'running')
      }
    }
  })

  it('replays an exact historical A90 receipt under the stricter publication rule', async () => {
    const sample = await openFinch({ tools: resultToolDigest, evidence: { field: 'vectors', kind: 'conflict' } })
    const reserved = await reserveFinch(sample, 'finch-historical-hold')
    status(reserved, 200)
    const reservationId = reserved.json<ResearchReservation>().reservationId
    status(
      await sample.w.runtime.call('native-interactive/settle', {
        ...sample.attempt,
        reservationId,
        outcome: 'uncertain',
      }),
      200,
    )
    const ledgerBefore = await finchLedger(sample)
    const {
      rows: [strict],
    } = await owner.query<{ definition: string }>(
      "SELECT pg_get_functiondef('sophia.native_interactive_finch_declarations_unique(text[])'::regprocedure) AS definition",
    )
    assert.ok(strict)

    // The superseded candidate accepted the canonical pin even when another declaration conflicted.
    // Reproduce that rule in this disposable database only, then restore the strict gate before retry.
    let first
    try {
      await owner.query(
        "CREATE OR REPLACE FUNCTION sophia.native_interactive_finch_declarations_unique(lines text[]) RETURNS boolean LANGUAGE sql IMMUTABLE AS 'SELECT true'",
      )
      first = await sample.w.runtime.call(resultCommand, sample.result)
      status(first, 200)
    } finally {
      await owner.query(strict.definition)
    }
    const replay = await sample.w.runtime.call(resultCommand, sample.result)
    status(replay, 200)
    assert.equal(replay.body, first.body)
    assert.equal(replay.json<NativeInteractiveResultReceipt>().submissionId, sample.result.submissionId)
    assert.deepEqual(replay.json<NativeInteractiveResultReceipt>().accounting, {
      state: 'unverified',
      heldUsd: '0.050000',
    })
    status(await sample.w.runtime.call(resultCommand, { ...sample.result, submissionId: randomUUID() }), 409)
    assert.deepEqual(await finchLedger(sample), { ...ledgerBefore, versions: 1 })
    assert.equal((await request(`${sample.w.path}/${sample.run.id}`)).body, sample.admission.body)
  })

  it('retains an exact draft with a terminal full hold after a lost acknowledgement', async (t) => {
    const held = await openFinch()
    const reservation = await reserveFinch(held, 'finch-held')
    status(reservation, 200)
    const reservationId = reservation.json<ResearchReservation>().reservationId
    status(await held.w.runtime.call(resultCommand, held.result), 409)
    const settle = { ...held.attempt, reservationId }
    status(await held.w.runtime.call('native-interactive/settle', { ...settle, outcome: 'settled', costUsd: 0 }), 422)
    status(await held.w.runtime.call('native-interactive/settle', { ...settle, outcome: 'uncertain' }), 200)
    const ledgerBefore = await finchLedger(held)
    assert.equal(ledgerBefore.held, '0.050000')
    assert.equal(ledgerBefore.reserved, '0.000000')
    assert.equal(ledgerBefore.spent, '0.000000')
    assert.equal(ledgerBefore.cap, '0.400000')
    assert.deepEqual(ledgerBefore.reservations, [
      { id: reservationId, state: 'uncertain', amount: '0.050000', actual: null },
    ])

    // The local proxy forwards the signed request, consumes the committed response, then closes the downstream socket.
    // The runtime has to recover with its original submission ID and exact bytes.
    await losePostAcknowledgement(`/v1/runtime/${resultCommand}`, async (origin) =>
      (await held.w.runtime.resultTransport(origin)).interactiveResult(held.result),
    )
    const runtime = await held.w.runtime.resultTransport()
    const [replay, duplicate] = await Promise.all([
      runtime.interactiveResult(held.result),
      runtime.interactiveResult(held.result),
    ])
    assert.deepEqual(duplicate, replay)
    assert.deepEqual(replay.accounting, { state: 'unverified', heldUsd: '0.050000' })
    status(await reserveFinch(held, 'after-draft-ready'), 409)
    status(await held.terminal(), 204)
    const { submissionId: _submissionId, ...projection } = replay
    assert.deepEqual(await held.progress(), projection)
    const session = `/api/v1/projects/${held.w.projectId}/explore/sessions/${replay.result.sessionId}`
    const reopened = await request(session)
    status(reopened, 200)
    assert.equal(reopened.json<NativeInteractiveExploreSession>().versions[0]?.id, replay.result.versionId)
    status(
      await request(`${session}/versions/${replay.result.versionId}/preview-permits`, {
        payload: { manifestSha256: replay.result.manifestSha256, entrySha256: replay.result.entrySha256 },
      }),
      200,
    )
    assert.equal((await request(`${held.w.path}/${held.run.id}`)).body, held.admission.body)
    const ledgerAfter = await finchLedger(held)
    assert.deepEqual(ledgerAfter, { ...ledgerBefore, versions: 1 })
    t.diagnostic(
      JSON.stringify({
        retainedAccounting: replay.accounting,
        fullHoldAfterReopen: ledgerAfter,
        lostAcknowledgement: true,
      }),
    )
  })

  for (const winner of ['result', 'reserve'] as const) {
    it(`serializes publication and a competing reservation when ${winner} takes the project fence first`, async () => {
      const sample = await openFinch()
      const contend = {
        result: () => sample.w.runtime.call(resultCommand, sample.result),
        reserve: () => reserveFinch(sample, 'finch-reserve-race'),
      }
      const loser = winner === 'result' ? 'reserve' : 'result'
      const [first, second] = await fenceRace(sample.w.projectId, contend[winner], contend[loser])
      status(first, 200)
      status(second, 409)
      const ledgerBefore = await finchLedger(sample)
      assert.equal(ledgerBefore.commands, 1)
      assert.equal(ledgerBefore.dispatches, 1)
      if (winner === 'result') {
        assert.deepEqual(first.json<NativeInteractiveResultReceipt>().accounting, {
          state: 'no_unverified_usage',
          heldUsd: '0.000000',
        })
        assert.deepEqual(ledgerBefore.reservations, [])
        assert.equal(ledgerBefore.versions, 1)
        return
      }
      assert.equal(ledgerBefore.reserved, '0.050000')
      assert.equal(ledgerBefore.versions, 0)
      const reservationId = first.json<ResearchReservation>().reservationId
      status(
        await sample.w.runtime.call('native-interactive/settle', {
          ...sample.attempt,
          reservationId,
          outcome: 'uncertain',
        }),
        200,
      )
      status(await contend.result(), 200)
      assert.equal((await finchLedger(sample)).held, '0.050000')
      status(await reserveFinch(sample, 'finch-after-reserve-race'), 409)
    })
  }

  it('refuses an unbacked hold, unreconciled overrun and cap drift without changing the ledger', async () => {
    for (const anomaly of ['uncertain_usd', 'overrun_usd', 'cap_usd'] as const) {
      const sample = await openFinch()
      await owner.query(
        `UPDATE sophia.research_allowances a
        SET ${anomaly}=0.01 FROM sophia.native_interactive_runs r
        WHERE (r.project_id,r.id)=($1,$2) AND (a.project_id,a.id)=(r.project_id,r.allowance_id)`,
        [sample.w.projectId, sample.run.id],
      )
      const ledgerBefore = await finchLedger(sample)
      status(await sample.w.runtime.call(resultCommand, sample.result), 409)
      assert.deepEqual(await finchLedger(sample), ledgerBefore)
      assert.equal((await sample.progress()).stage, 'running')
    }
  })
})

it('A103 upgrade preserves recorded and admitted legacy Work packets and their original receipts', async (t) => {
  db = await createTestDatabase(undefined, { throughMigration: '0185' })
  owner = createPool(db.ownerUrl)
  t.after(async () => {
    await app?.close()
    await paused?.close()
    await childAdmission?.close()
    await owner.end()
    await worker?.end()
    await pool?.end()
    await db.drop()
  })
  await openInteractiveFixtureServers()
  const admit = async (key: string) => {
    const f = await interactiveWorkFixture()
    await f.qualifyWork()
    const first = await f.ask(f.addressed, key)
    status(first, 202)
    const { reply } = first.json<ConversationMessageSent>()
    assert.ok(reply)
    return { f, first, replyId: reply.id, key }
  }
  const issued = await admit('a103-issued-before-upgrade')
  const issuedBeforeUpgrade = await issued.f.readCreate(issued.replyId)
  assert.ok(issuedBeforeUpgrade.command.payload.text?.includes('Phase: running'))
  assert.ok(!issuedBeforeUpgrade.command.payload.text?.includes(relatedRevisionLine))
  const pending = await admit('a103-admitted-before-upgrade')
  const compiled = await owner.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM sophia.conversation_reply_contexts WHERE reply_id=$1',
    [pending.replyId],
  )
  assert.deepEqual(compiled.rows, [{ count: 0 }])

  await owner.query(await readFile('db/migrations/0186_interactive_work_revision_projection.sql', 'utf8'))
  for (const prior of [issued, pending]) {
    const replay = await prior.f.ask(prior.f.addressed, prior.key, paused)
    status(replay, 202)
    assert.equal(replay.body, prior.first.body)
  }
  const stillIssued = await issued.f.poll()
  assert.deepEqual(
    stillIssued.find(({ commandId }) => commandId === issuedBeforeUpgrade.command.commandId),
    issuedBeforeUpgrade.command,
  )
  const afterwards = await pending.f.readCreate(pending.replyId)
  assert.ok(afterwards.command.payload.text?.includes('Phase: running'))
  assert.ok(!afterwards.command.payload.text?.includes(relatedRevisionLine))
  const { rows } = await owner.query<{ revision: number; body: string; hasRelation: boolean }>(
    `SELECT q.projection_revision AS revision,x.body,
      x.fragments @> '[{"kind":"template","id":"interactive.related-revision"}]' AS "hasRelation"
     FROM sophia.interactive_work_questions q JOIN sophia.conversation_reply_contexts x USING(project_id,reply_id)
     WHERE q.reply_id = ANY($1::uuid[])`,
    [[issued.replyId, pending.replyId]],
  )
  assert.equal(rows.length, 2)
  assert.ok(rows.every(({ revision, hasRelation }) => revision === 1 && !hasRelation))
  assert.deepEqual(
    new Set(rows.map(({ body }) => body)),
    new Set([issuedBeforeUpgrade.command.payload.text, afterwards.command.payload.text]),
  )
  const fresh = await issued.f.ask(issued.f.addressed, 'a103-fresh-after-upgrade')
  status(fresh, 202)
  const { reply } = fresh.json<ConversationMessageSent>()
  assert.ok(reply)
  const freshPacket = await issued.f.readCreate(reply.id)
  assert.ok(freshPacket.command.payload.text?.includes(relatedRevisionLine))
  const [original, revised] = [
    issuedBeforeUpgrade.command.payload.text,
    freshPacket.command.payload.text?.replace(`\n${relatedRevisionLine}`, ''),
  ].map((text) => text?.replace(/^## Work observed at .+$/m, '## Work observed at the recorded time'))
  assert.equal(revised, original)
  t.diagnostic(
    JSON.stringify({
      kind: 'A103 legacy packet across real migration',
      recorded: issuedBeforeUpgrade.command.payload.text,
      admittedBeforeUpgrade: afterwards.command.payload.text,
      freshAfterUpgrade: freshPacket.command.payload.text,
      sameKeyReceipts: 2,
      providerCalls: 0,
    }),
  )
})

it('keeps pre-0168 readiness and worker dispatch on their original catalog path', async (t) => {
  const old = await createTestDatabase(undefined, { assembler: false, throughMigration: '0166' })
  const oldOwner = createPool(old.ownerUrl)
  const oldWorker = createPool(old.workerUrl)
  const oldPool = createPool(old.apiUrl)
  const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
  const off = buildApp({ pool: oldPool, verifyActor })
  const on = buildApp({ pool: oldPool, verifyActor, nativeInteractive: true })
  t.after(async () => {
    await off.close()
    await on.close()
    await oldOwner.end()
    await oldWorker.end()
    await oldPool.end()
    await old.drop()
  })
  status(await off.inject('/ready'), 200)
  status(await on.inject('/ready'), 503)
  const { projectId } = await seedProject(old.ownerUrl, { admin, editors: [author] })
  status(await request(`/api/v1/projects/${projectId}/native-interactive-runs/preflight`, { server: off }), 503)
  const oldRuntime = await runtimeFixture(projectId, old.ownerUrl, off)
  const specialist = { role: 'sophia-research-md-v1', route: 'research-sol-medium-v1' }
  await oldRuntime.hello(digest('fixture ordinary research'), specialist.role, specialist.route)
  await oldOwner.query("SELECT sophia.set_research_grant($1,'enabled',1,5,'web-pilot-v1','approval:older-catalog')", [
    projectId,
  ])
  const admitted = await withActor(oldPool, author, 'write', (c) =>
    admitResearchTask(c, projectId, {
      key: 'older-catalog',
      exchangeId: null,
      request: { question: 'Research in the old catalog.', outputs: ['markdown'] },
      specialist,
    }),
  )
  assert.ok('admitted' in admitted)
  const output = await dispatchOnce(oldWorker, { workerId: 'native-interactive-old-catalog', batchSize: 10 })
  assert.equal(output.outcomes.filter((item) => item.result === 'enqueued').length, 1)
  const result = await oldRuntime.call('commands?after=0&waitMs=0')
  status(result, 200)
  const command = result.json<{ commands: { command: RuntimeCommand }[] }>().commands[0]?.command
  assert.ok(command?.kind === 'create')
  assert.equal(command.payload.role, specialist.role)
  assert.equal(command.payload.route, specialist.route)
  t.diagnostic(
    JSON.stringify({ catalog: '0166', disabledReady: 200, enabledReady: 503, dispatchedRole: specialist.role }),
  )
})
