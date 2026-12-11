import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { after, before, describe, it } from 'node:test'
import type { StreamChunk } from '@deepseek-ai/dsh-llm'
import type { FastifyInstance } from 'fastify'
import { SignJWT } from 'jose'
import type pg from 'pg'
import type {
  MissionContext,
  MissionReceipt,
  MissionWithdrawalPreview,
  NativeInteractiveContextReply,
  NativeInteractivePreflight,
  NativeInteractiveReceipt,
  NativeInteractiveSettlementRequest,
  NativeInteractiveStart,
  ResearchReservation,
  ResearchReserveRequest,
  ResearchSettlement,
  ResearchSourcePage,
  RuntimeCommand,
} from '@sophia/contracts'
import {
  admitResearchTask,
  claimRuntimeOutbox,
  contributionWrite,
  createPool,
  dispatchRuntimeOutbox,
  withActor,
} from '@sophia/persistence'
import { createTestDatabase, registerRuntime, seedProject, type TestDatabase } from '@sophia/test-support'
import { dispatchOnce } from '@sophia/worker'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'
import { composePersonalLlm } from './companion-dsh.ts'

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
const fingerprint = digest(
  [
    'sophia.native-interactive-profile.v1',
    preset,
    closure,
    routeDigest,
    toolDigest,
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

async function request(
  url: string,
  opts: { actor?: string; payload?: object; key?: string; server?: FastifyInstance } = {},
) {
  const jwt = await new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setSubject(opts.actor ?? author)
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(secret))
  return (opts.server ?? app).inject({
    method: opts.payload ? 'POST' : 'GET',
    url,
    headers: { authorization: `Bearer ${jwt}`, 'idempotency-key': opts.key ?? randomUUID() },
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

async function runtimeFixture(projectId: string, ownerUrl = db.ownerUrl, server = app) {
  const runtime = await registerRuntime(ownerUrl, { projectId, admin })
  let lease = ''
  const call = (path: string, payload?: object) =>
    server.inject({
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
  return { ...runtime, call, hello }
}

async function qualify(projectId: string, runtimeId: string, budgetId: string, cap = '0.400000') {
  const id = randomUUID()
  const { rowCount } = await owner.query(
    `INSERT INTO sophia.native_interactive_grants(id,project_id,budget_id,actor_id,resource_id,resource_revision,
      runtime_id,runtime_unit_id,project_grant_revision,project_approval_ref,payer_label,cap_usd,provider,model,
      bundle,dsh_version,executor_digest,preset_digest,route_digest,sandbox_digest,egress_digest,
      install_evidence_ref,egress_evidence_ref,expires_at)
     SELECT $1,r.project_id,$2,$3,e.id,e.revision,r.id,r.runtime_unit_id,g.revision,g.approval_ref,'Synthetic Finch payer',
      $4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'fixture:install:'||($1::uuid)::text,'fixture:egress:'||($1::uuid)::text,now()+interval '10 minutes'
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
      routeDigest,
      sandbox,
      egress,
      projectId,
      runtimeId,
    ],
  )
  assert.equal(rowCount, 1)
  return id
}

async function fixture() {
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
    'Finch — design a weekly energy exception simulation for the vessel and shore.',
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

async function fund(w: Fixture, cap = '0.600000') {
  await owner.query(
    "SELECT sophia.set_research_grant($1,'enabled',5,20,'web-pilot-v1','approval:synthetic-interactive')",
    [w.projectId],
  )
  await owner.query(
    `INSERT INTO sophia.native_interactive_budgets(id,project_id,payer_ref,provider_budget_ref,hard_limit_evidence_ref,cap_usd)
     VALUES($1,$2,'fixture:finch-payer','fixture:budget:'||($1::uuid)::text,'fixture:hard-limit:'||($1::uuid)::text,$3)`,
    [w.budgetId, w.projectId, cap],
  )
  return qualify(w.projectId, w.runtime.runtimeId, w.budgetId)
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

describe('signed native interactive admission', () => {
  before(async () => {
    db = await createTestDatabase(undefined, { assembler: false })
    owner = createPool(db.ownerUrl)
    worker = createPool(db.workerUrl)
    pool = createPool(db.apiUrl)
    const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
    app = buildApp({ pool, verifyActor, nativeInteractive: true })
    paused = buildApp({ pool, verifyActor })
  })
  after(async () => {
    await app?.close()
    await paused?.close()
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
