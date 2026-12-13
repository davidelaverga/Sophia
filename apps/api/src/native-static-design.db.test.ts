// Real API and PostgreSQL. Runtime and renderer bindings are synthetic, with no external requests.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { after, before, describe, it } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { SignJWT } from 'jose'
import pg from 'pg'
import type {
  MissionContext,
  MissionReceipt,
  MissionWithdrawalPreview,
  NativeStaticDesignStart,
  RuntimeCommand,
} from '@sophia/contracts'
import { parseNativeStaticDesignPreflight, parseNativeStaticDesignReceipt } from '@sophia/contracts/validate'
import { createPool, runtimeTokenHash } from '@sophia/persistence'
import { createTestDatabase, registerRuntime, seedProject, type TestDatabase } from '@sophia/test-support'
import { dispatchOnce } from '@sophia/worker'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'

const ownerId = randomUUID()
const viewerId = randomUUID()
const secret = 'fixture-native-static-design-secret-32-bytes'
const issuer = 'https://synthetic.supabase.test/auth/v1'
const renderer = 'fixture-native-static-design-renderer'
const route = 'research-sol-medium-v1'
const replyRoute = 'fixture-local-design-work'
const replyCredential = 'fixture:work-key'
const replyResource = 'fixture:work-owner'
const roles = ['sophia-research-md-v1', 'sophia-static-design-v1', 'sophia-static-review-v1'] as const
const presets = {
  'sophia-research-md-v1': '176822469ce68829c75e9bc94cbb05911965b5ccfa33f1b80d856ec30cbff14c',
  'sophia-static-design-v1': 'b641633f6c6bb4a59a4d53b5f8c69626ebf0425887cde04aef320d9e73daa1f2',
  'sophia-static-review-v1': 'cf841af06087d0c658730e9a2729087182e9bd539062ca2acfa0cf7d0dc82de0',
}
const advertisedPreset = (id: (typeof roles)[number]) => ({ id, route, presetDigest: `sha256:${presets[id]}` })
const bundleName = '@sophia/dsh-bundle@0.1.0'
const producerDigest = 'sha256:9747664825e8927db0210d3b27f9208d800cf311d3791f1657a3e32ce4d5848e'
const unconfirmed = '0'.repeat(64)

// Original Finch brief in the mission package. Work in this suite is synthetic and source-only.
const finch =
  'Help a fleet team decide who acts first on a weekly energy exception. Show two visibly different workflow directions using only this synthetic example, then build the one I select.'

let db: TestDatabase
let owner: pg.Pool
let pool: pg.Pool
let worker: pg.Pool
let app: FastifyInstance
let paused: FastifyInstance

function openServers() {
  pool = createPool(db.apiUrl)
  worker = createPool(db.workerUrl)
  const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
  app = buildApp({ pool, verifyActor, nativeStaticDesign: true, conversations: true })
  paused = buildApp({ pool, verifyActor })
}

before(async () => {
  db = await createTestDatabase()
  owner = createPool(db.ownerUrl)
  openServers()
  await owner.query("SELECT sophia.register_render_runner('static-design-fixture', $1)", [runtimeTokenHash(renderer)])
})

after(async () => {
  await app.close()
  await paused.close()
  await owner.end()
  await pool.end()
  await worker.end()
  await db.drop()
})

const dispatch = () => dispatchOnce(worker, { workerId: 'native-design-fixture', batchSize: 50 })

async function token(actorId: string): Promise<string> {
  return new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(actorId)
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(secret))
}

interface RequestOptions {
  readonly actor?: string
  readonly key?: string
  readonly payload?: object
  readonly server?: FastifyInstance
}

async function request(url: string, opts: RequestOptions = {}) {
  return (opts.server ?? app).inject({
    method: opts.payload ? 'POST' : 'GET',
    url,
    headers: {
      authorization: `Bearer ${await token(opts.actor ?? ownerId)}`,
      'idempotency-key': opts.key ?? randomUUID(),
    },
    ...(opts.payload ? { payload: opts.payload } : {}),
  })
}

async function missionWrite(path: string, payload: object): Promise<MissionReceipt> {
  const response = await request(path, { payload })
  assert.equal(response.statusCode, 202, response.body)
  return response.json<MissionReceipt>()
}

/** The actual Save Brief and Accept commands used by MissionPanel. No supporting note is required. */
async function acceptBrief(projectId: string, statement = finch, supportingEntryIds?: string[]) {
  const path = `/api/v1/projects/${projectId}/mission`
  const proposal = await missionWrite(`${path}/proposals`, {
    kind: 'mission',
    statement,
    ...(supportingEntryIds ? { supportingEntryIds } : {}),
  })
  assert.ok(proposal.decisionId && proposal.decisionRevision)
  const decision = await missionWrite(`${path}/proposals/${proposal.decisionId}/decision`, {
    decision: 'accept',
    expectedRevision: proposal.decisionRevision,
  })
  assert.equal(decision.decision, 'accepted')
  const response = await request(path)
  assert.equal(response.statusCode, 200, response.body)
  const { mission } = response.json<MissionContext>()
  assert.ok(mission && mission.decisionId === proposal.decisionId, response.body)
  const { revision, decisionId, sourceId, sha256 } = mission
  return { revision, decisionId, sourceId, sha256 }
}

async function readyRuntime(
  projectId: string,
  advertised: readonly (typeof roles)[number][],
  spoof = false,
  withWork = false,
) {
  const rt = await registerRuntime(db.ownerUrl, { projectId, admin: ownerId })
  const headers = {
    authorization: `Bearer ${rt.token}`,
    'x-sophia-runtime-unit': rt.runtimeUnitId,
    'x-sophia-bridge-instance': randomUUID(),
    'x-sophia-bridge-protocol': '1',
  }
  const runtime = (url: string, payload?: object) =>
    app.inject({ method: payload ? 'POST' : 'GET', url, headers, ...(payload ? { payload } : {}) })
  const hello = await runtime('/v1/runtime/hello', {
    roles: [
      ...advertised.map((id) => (spoof ? { id, route, presetDigest: `sha256:${id}` } : advertisedPreset(id))),
      ...(withWork
        ? [{ id: 'sophia-conversation-v1', route: replyRoute, presetDigest: `sha256:${'a'.repeat(64)}` }]
        : []),
    ],
    bundle: bundleName,
    protocolVersion: 1,
    dshVersion: '0.2.0-rc.2',
  })
  assert.equal(hello.statusCode, 200, hello.body)
  const ready = await runtime('/v1/runtime/ready', { state: 'ready', reason: null, unrecovered: [] })
  assert.equal(ready.statusCode, 204, ready.body)
  const capture = await app.inject({
    method: 'POST',
    url: '/v1/renderer/claim',
    headers: { authorization: `Bearer ${renderer}` },
    payload: { formats: ['png'] },
  })
  assert.equal(capture.statusCode, 200, capture.body)
  return { ...rt, runtime, bridge: headers['x-sophia-bridge-instance'] }
}

async function grant(projectId: string, runtimeId: string, cap = 1, approvalRef = 'approval:fixture') {
  await owner.query("SELECT sophia.set_research_grant($1,'enabled',5,40,'web-pilot-v1',$2)", [projectId, approvalRef])
  const evidenceId = randomUUID()
  const { rows } = await owner.query<{ id: string }>(
    `INSERT INTO sophia.native_static_design_grants(project_id,actor_id,resource_id,resource_revision,runtime_id,runtime_unit_id,
       native_grant_revision,native_approval_ref,payer_ref,payer_revision,payer_label,provider_budget_ref,egress_policy_digest,egress_revision,
       runtime_install_ref,producer_bundle_digest,funding_evidence_ref,enforcement_mode,enforcement_evidence_ref,currency,cap_usd,expires_at)
      SELECT g.project_id,$3,r.resource_id,e.revision,r.id,r.runtime_unit_id,g.revision,g.approval_ref,
       'fixture:project-payer',1,'Fixture native project payer','fixture:hard-meter','sha256:'||repeat('5',64),1,
       'fixture:verified-install:'||$5,$4,'fixture:payer:'||$5,'hard_spend_limit','fixture:hard-cap-egress:'||$5,'USD',$6,now()+interval '10 minutes'
      FROM sophia.research_grants g JOIN sophia.runtime_instances r ON r.project_id=g.project_id AND r.id=$2
       JOIN sophia.executor_resources e ON e.project_id=r.project_id AND e.id=r.resource_id
      WHERE g.project_id=$1 RETURNING id`,
    [projectId, runtimeId, ownerId, producerDigest, evidenceId, cap],
  )
  const q = rows[0]
  assert.ok(q)
  return q.id
}

async function quoted(path: string) {
  const response = await request(`${path}/preflight`)
  assert.equal(response.statusCode, 200, response.body)
  return parseNativeStaticDesignPreflight(response.json())
}

async function setup(
  advertised: readonly (typeof roles)[number][] = roles,
  grantEnabled = true,
  spoof = false,
  withWork = false,
) {
  const { projectId } = await seedProject(db.ownerUrl, { admin: ownerId, viewers: [viewerId] })
  const source = withWork
    ? await missionWrite(`/api/v1/projects/${projectId}/mission/entries`, {
        kind: 'blocker',
        epistemic: 'reported',
        text: 'Approved Finch note: A assigns on shore immediately. B1 requires vessel acknowledgement first.',
      })
    : null
  assert.ok(!withWork || source?.entryId)
  const brief = await acceptBrief(projectId, finch, source?.entryId ? [source.entryId] : undefined)
  const rt = await readyRuntime(projectId, advertised, spoof, withWork)
  const grantId = grantEnabled ? await grant(projectId, rt.runtimeId) : randomUUID()
  const path = `/api/v1/projects/${projectId}/native-static-designs`
  const quote = await quoted(path)
  const payload: NativeStaticDesignStart = {
    briefRevision: brief.revision,
    decisionId: brief.decisionId,
    grantId,
    termsId: quote.state === 'ready' ? quote.termsId : unconfirmed,
  }
  return { projectId, brief, rt, payload, path }
}

async function queue(runtime: Awaited<ReturnType<typeof readyRuntime>>['runtime'], role: string) {
  await dispatch()
  const response = await runtime('/v1/runtime/commands?after=0&waitMs=0')
  assert.equal(response.statusCode, 200, response.body)
  const command = response
    .json<{ commands: Array<{ command: RuntimeCommand }> }>()
    .commands.find((entry) => entry.command.kind === 'create' && entry.command.payload.role === role)?.command
  assert.ok(command?.binding.attemptId)
  return { attemptId: command.binding.attemptId, nativeSessionId: `sophia-${command.binding.attemptId}` }
}

async function waitForWorkerBlock(pid: number) {
  const deadline = Date.now() + 5000
  for (;;) {
    const { rows } = await owner.query<{ blocking: boolean }>(
      'SELECT cardinality(pg_blocking_pids($1))>0 AS blocking',
      [pid],
    )
    if (rows[0]?.blocking) return
    assert.ok(Date.now() < deadline, 'the checked worker waits for the egress decision')
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}

// A77 authority is deliberately insufficient to admit an interactive Explore session.
it('keeps accepted-Brief static authority out of the legacy interactive admission paths', async (t) => {
  const { projectId } = await seedProject(db.ownerUrl, { admin: ownerId, viewers: [viewerId] })
  const { projectId: otherProject } = await seedProject(db.ownerUrl, { admin: ownerId })
  const project = `/api/v1/projects/${projectId}`
  const mission = `${project}/mission`
  const staticPath = `${project}/native-static-designs`
  const explorePath = `${project}/explore`
  const noteText = 'Fictional Finch supporting evidence. The vessel acknowledges the event before the shore handoff.'
  const noteInput = { kind: 'blocker', epistemic: 'reported', text: noteText }
  const note = await missionWrite(`${mission}/entries`, noteInput)
  assert.ok(note.entryId && note.sourceId && note.ledgerRevision)
  const brief = await acceptBrief(projectId, finch, [note.entryId])
  const {
    rows: [accepted],
  } = await owner.query<{ body: string }>('SELECT body FROM sophia.source_texts WHERE project_id=$1 AND source_id=$2', [
    projectId,
    brief.sourceId,
  ])
  assert.ok(accepted)
  assert.ok(accepted.body.includes(finch))
  assert.equal(createHash('sha256').update(accepted.body).digest('hex'), brief.sha256)
  const equalBytes = await missionWrite(`${mission}/entries`, { ...noteInput, text: accepted.body })
  assert.ok(equalBytes.entryId && equalBytes.sourceId && equalBytes.ledgerRevision)
  assert.notEqual(equalBytes.sourceId, brief.sourceId)
  const {
    rows: [duplicate],
  } = await owner.query<{ body: string }>('SELECT body FROM sophia.source_texts WHERE project_id=$1 AND source_id=$2', [
    projectId,
    equalBytes.sourceId,
  ])
  assert.equal(duplicate?.body, accepted.body)

  const rt = await readyRuntime(projectId, roles)
  assert.equal((await quoted(staticPath)).state, 'unavailable')
  const grantId = await grant(projectId, rt.runtimeId)
  const quote = await quoted(staticPath)
  assert.equal(quote.state, 'ready')
  const payload = { briefRevision: brief.revision, decisionId: brief.decisionId, grantId, termsId: quote.termsId }

  const explore = buildApp({
    pool,
    verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }),
    managedExplore: true,
  })
  t.after(() => explore.close())

  const cases = [
    { label: 'accepted decision', id: brief.decisionId, revision: brief.revision },
    { label: 'accepted source', id: brief.sourceId, revision: brief.revision },
    { label: 'cited note', id: note.entryId, revision: note.ledgerRevision },
    { label: 'uncited byte-identical note', id: equalBytes.entryId, revision: equalBytes.ledgerRevision },
  ]
  for (const { label, id, revision } of cases) {
    const preflight = await request(`${explorePath}/preflight?seedEntryId=${id}&expectedSeedRevision=${revision}`, {
      server: explore,
    })
    const start = await request(`${explorePath}/sessions`, {
      server: explore,
      payload: { seedEntryId: id, expectedSeedRevision: revision, routeId: route },
    })
    for (const res of [preflight, start]) {
      assert.equal(res.statusCode, 503, res.body)
      assert.equal(res.json<{ code: string }>().code, 'unavailable')
    }
    t.diagnostic(`${label}: legacy preflight and start 503 unavailable`)
  }
  const typed = await request(`${explorePath}/sessions`, { server: explore, payload })
  assert.equal(typed.statusCode, 422, typed.body)
  assert.equal(typed.json<{ code: string }>().code, 'invalid_request')
  const generic = await request(`${project}/native-tasks`, { payload: { kind: 'prototype', ...payload } })
  assert.equal(generic.statusCode, 410, generic.body)
  assert.equal(generic.json<{ code: string }>().code, 'native_task_retired')

  const key = randomUUID()
  const [first, concurrent] = await Promise.all([
    request(staticPath, { payload, key }),
    request(staticPath, { payload, key }),
  ])
  assert.equal(first.statusCode, 202, first.body)
  assert.equal(concurrent.statusCode, 202, concurrent.body)
  assert.equal(concurrent.body, first.body)
  const receipt = parseNativeStaticDesignReceipt(first.json())
  const {
    rows: [frozen],
  } = await owner.query<{ frozenSources: unknown; decisionRevision: number; outputs: unknown }>(
    `SELECT r.frozen_sources AS "frozenSources", r.decision_revision::int AS "decisionRevision",
            t.body::jsonb->'outputs' AS outputs
       FROM sophia.native_static_design_requests r
       JOIN sophia.jobs j ON (j.project_id,j.id)=(r.project_id,r.task_id)
       JOIN sophia.source_texts t ON (t.project_id,t.source_id)=(j.project_id,j.input_source_id)
      WHERE r.project_id=$1 AND r.id=$2`,
    [projectId, receipt.id],
  )
  assert.ok(frozen)
  assert.deepEqual(frozen.outputs, ['markdown'])
  assert.deepEqual(
    frozen.frozenSources,
    [
      { sourceId: note.sourceId, sha256: createHash('sha256').update(noteText).digest('hex') },
      { sourceId: brief.sourceId, sha256: brief.sha256 },
    ].toSorted((a, b) => a.sourceId.localeCompare(b.sourceId)),
  )

  const wrongActor = await request(`${staticPath}/${receipt.id}`, { actor: viewerId })
  const wrongProject = await request(`/api/v1/projects/${otherProject}/native-static-designs/${receipt.id}`)
  assert.equal(wrongActor.statusCode, 422, wrongActor.body)
  assert.equal(wrongProject.statusCode, 422, wrongProject.body)
  for (const res of [wrongActor, wrongProject]) assert.equal(res.json<{ code: string }>().code, 'not_found')

  const corrected = await missionWrite(`${mission}/entries/${note.entryId}/correction`, {
    ...noteInput,
    text: 'Corrected fictional Finch evidence. Hold the handoff for the next watch.',
  })
  assert.ok(corrected.entryId)
  const afterCorrection = await request(staticPath, { payload })
  assert.equal(afterCorrection.statusCode, 409, afterCorrection.body)
  assert.equal(afterCorrection.json<{ code: string }>().code, 'native_design_terms_changed')
  const historyAfterCorrection = await request(`${staticPath}/${receipt.id}`)
  assert.equal(historyAfterCorrection.statusCode, 200, historyAfterCorrection.body)
  assert.equal(historyAfterCorrection.body, first.body)

  const newer = await acceptBrief(projectId, 'Updated fictional Finch decision. Hold the handoff for the next watch.')
  assert.ok(newer.revision > brief.revision)
  const stale = await request(staticPath, { payload })
  assert.equal(stale.statusCode, 409, stale.body)
  assert.equal(stale.json<{ code: string }>().code, 'native_design_terms_changed')
  const historical = await request(staticPath, { payload, key, server: paused })
  assert.equal(historical.statusCode, 202, historical.body)
  assert.equal(historical.body, first.body)

  const withdrawal = `${mission}/entries/${corrected.entryId}/withdrawal`
  const preview = await request(withdrawal)
  assert.equal(preview.statusCode, 200, preview.body)
  const plan = preview.json<MissionWithdrawalPreview>()
  await missionWrite(withdrawal, {
    previewToken: plan.previewToken,
    expectedAffected: {
      entryIds: plan.entries.map(({ id }) => id),
      decisions: plan.decisions.map(({ id, revision }) => ({ id, revision })),
    },
  })
  const withdrawnRead = await request(`${staticPath}/${receipt.id}`)
  const withdrawnReplay = await request(staticPath, { payload, key, server: paused })
  for (const res of [withdrawnRead, withdrawnReplay]) {
    assert.equal(res.statusCode, 422, res.body)
    assert.equal(res.json<{ code: string }>().code, 'not_found')
  }

  const {
    rows: [effects],
  } = await owner.query(
    `SELECT
       (SELECT count(*)::int FROM sophia.managed_explore_sessions WHERE project_id=$1) AS explore_sessions,
       (SELECT count(*)::int FROM sophia.managed_explore_versions WHERE project_id=$1) AS explore_versions,
       (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1 AND destination='managed_explore.turn') AS explore_outbox,
       (SELECT count(*)::int FROM sophia.runtime_commands WHERE project_id=$1) AS runtime_commands,
       (SELECT count(*)::int FROM sophia.research_reservations WHERE project_id=$1) AS reservations,
       (SELECT count(*)::int FROM sophia.native_static_design_requests WHERE project_id=$1) AS static_requests`,
    [projectId],
  )
  assert.deepEqual(effects, {
    explore_sessions: 0,
    explore_versions: 0,
    explore_outbox: 0,
    runtime_commands: 0,
    reservations: 0,
    static_requests: 1,
  })
  t.diagnostic(
    JSON.stringify({
      projectId,
      brief,
      decisionRevision: frozen.decisionRevision,
      sourceBytes: Buffer.byteLength(accepted.body),
      frozenSources: frozen.frozenSources,
      excludedSourceId: equalBytes.sourceId,
      legacyTyped: typed.statusCode,
      generic: generic.statusCode,
      static: {
        receipt: receipt.id,
        sourceDigest: receipt.sourceDigest,
        outputs: frozen.outputs,
        concurrent: concurrent.statusCode,
        wrongActor: wrongActor.statusCode,
        wrongProject: wrongProject.statusCode,
        staleAfterCorrection: afterCorrection.statusCode,
        historyAfterCorrection: historyAfterCorrection.statusCode,
        stale: stale.statusCode,
        historical: historical.statusCode,
        withdrawnRead: withdrawnRead.statusCode,
        withdrawnReplay: withdrawnReplay.statusCode,
      },
      effects,
    }),
  )
})

describe('M3 native static design admission', () => {
  it('binds the ordinary accepted Brief, matches exact replays and reaches the scoped native design worker', async () => {
    const w = await setup()
    const ready = await request(`${w.path}/preflight`)
    assert.equal(ready.statusCode, 200, ready.body)
    const preflight = parseNativeStaticDesignPreflight(ready.json())
    assert.equal(preflight.state, 'ready')
    assert.equal(preflight.resource.capUsd, '1.000000')
    assert.equal(preflight.resource.currency, 'USD')
    assert.equal(preflight.resource.payerLabel, 'Fixture native project payer')
    assert.deepEqual(preflight.brief, w.brief)
    assert.equal(preflight.termsId, w.payload.termsId)
    const sent = await Promise.all([
      request(w.path, { payload: w.payload, key: 'start' }),
      request(w.path, { payload: w.payload, key: 'start' }),
    ])
    assert.equal(sent[0].statusCode, 202, sent[0].body)
    assert.equal(sent[1].body, sent[0].body)
    const receipt = parseNativeStaticDesignReceipt(sent[0].json())
    assert.equal(receipt.termsId, w.payload.termsId)
    assert.deepEqual(receipt.brief, w.brief)
    assert.deepEqual(receipt.resource, preflight.resource)
    assert.deepEqual(receipt.policies, { craft: 'static-workflow-directions-v1', review: 'static-workflow-review-v1' })
    assert.equal((await request(`${w.path}/${receipt.id}`, { server: paused })).body, sent[0].body)
    assert.equal((await request(w.path, { payload: w.payload, server: paused, key: 'start' })).body, sent[0].body)
    assert.equal((await request(w.path, { payload: w.payload, server: paused })).statusCode, 503)
    assert.equal((await request(`${w.path}/${receipt.id}`, { actor: viewerId })).statusCode, 422)
    assert.equal(
      (await request(w.path, { payload: { ...w.payload, briefRevision: w.brief.revision + 1 }, key: 'start' }))
        .statusCode,
      409,
    )
    const at = await queue(w.rt.runtime, roles[0])
    await publishResearch(w, at)
    const design = await queue(w.rt.runtime, roles[1])
    const context = await w.rt.runtime('/v1/runtime/design/context', design)
    assert.equal(context.statusCode, 200, context.body)
    assert.match(context.body, /representative ready, waiting and eligible-after-handover frames/)
    const { rows: goals } = await owner.query<{ id: string; revision: number; epoch: number }>(
      `SELECT g.id,g.revision::int AS revision,g.authority_epoch::int AS epoch FROM sophia.goals g
       JOIN sophia.native_static_design_requests d ON d.project_id=g.project_id AND d.goal_id=g.id
       WHERE d.project_id=$1 AND d.id=$2`,
      [w.projectId, receipt.id],
    )
    const goal = goals[0]
    assert.ok(goal)
    const steer = await request(`/api/v1/projects/${w.projectId}/commands`, {
      payload: {
        kind: 'steer',
        goalId: goal.id,
        expectedGoalRevision: goal.revision,
        expectedAuthorityEpoch: goal.epoch,
        bodySourceId: w.brief.sourceId,
      },
    })
    assert.equal(steer.statusCode, 409, steer.body)
    assert.match(steer.body, /a static design needs a new accepted Brief/)
    const revised = await acceptBrief(w.projectId, 'Updated Brief: hand over at the next watch.')
    assert.ok(revised.revision > w.brief.revision)
    assert.equal((await request(w.path, { payload: w.payload })).statusCode, 409)
    assert.equal((await request(w.path, { payload: w.payload, key: 'start' })).body, sent[0].body)
    assert.equal((await request(`${w.path}/${receipt.id}`)).body, sent[0].body)
    const stored = await owner.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM sophia.native_static_design_requests WHERE project_id=$1',
      [w.projectId],
    )
    assert.equal(stored.rows[0]?.count, 1)
  })

  it('refuses stale, unqualified and spoofed starts and records a later grant denial through the worker', async () => {
    const noGrant = await setup(roles, false)
    assert.equal((await request(noGrant.path, { payload: noGrant.payload })).statusCode, 409)
    const noReviewer = await setup(roles.slice(0, 2))
    assert.deepEqual((await request(`${noReviewer.path}/preflight`)).json(), { state: 'unavailable' })
    assert.equal((await request(noReviewer.path, { payload: noReviewer.payload })).statusCode, 409)
    const spoof = await setup(roles, true, true)
    assert.deepEqual(await quoted(spoof.path), { state: 'unavailable' })
    assert.equal((await request(spoof.path, { payload: spoof.payload })).statusCode, 409)
    const w = await setup()
    assert.equal(
      (await request(w.path, { payload: { ...w.payload, briefRevision: w.brief.revision + 1 } })).statusCode,
      409,
    )
    assert.equal((await request(w.path, { payload: { ...w.payload, decisionId: randomUUID() } })).statusCode, 409)
    assert.equal((await request(w.path, { payload: { ...w.payload, resourceId: randomUUID() } })).statusCode, 422)
    assert.equal((await request(w.path, { payload: w.payload, actor: viewerId })).statusCode, 403)
    const sent = await request(w.path, { payload: w.payload, key: 'old-grant' })
    assert.equal(sent.statusCode, 202, sent.body)
    await owner.query("SELECT sophia.set_research_grant($1,'enabled',5,40,'web-pilot-v1','approval:replaced')", [
      w.projectId,
    ])
    const stale = await request(w.path, { payload: w.payload })
    assert.equal(stale.statusCode, 409, stale.body)
    assert.equal(stale.json<{ code: string }>().code, 'native_design_terms_changed')
    assert.equal((await request(w.path, { payload: w.payload, key: 'old-grant' })).body, sent.body)
    await dispatch()
    const effects = await owner.query<{ state: string; commands: number }>(
      `SELECT o.state,(SELECT count(*)::int FROM sophia.runtime_commands WHERE project_id=o.project_id) AS commands
       FROM sophia.outbox o WHERE o.project_id=$1 AND o.destination='native.create'`,
      [w.projectId],
    )
    assert.deepEqual(effects.rows, [{ state: 'denied', commands: 0 }])
  })

  it('never applies an undisplayed cap or payer and requires new terms after authorization rotation', async () => {
    const w = await setup()
    const displayed = await quoted(w.path)
    assert.equal(displayed.state, 'ready')
    assert.equal(displayed.resource.capUsd, '1.000000')
    await assert.rejects(
      owner.query('UPDATE sophia.native_static_design_grants SET cap_usd=3 WHERE id=$1', [w.payload.grantId]),
      /qualification can only be revoked/,
    )
    const updatedGrant = await grant(w.projectId, w.rt.runtimeId, 3, 'approval:new-payer-terms')
    const replacement = await quoted(w.path)
    assert.equal(replacement.state, 'ready')
    assert.equal(replacement.resource.capUsd, '3.000000')
    assert.equal(replacement.resource.grantId, updatedGrant)
    assert.notEqual(replacement.termsId, displayed.termsId)
    for (const grantId of [w.payload.grantId, updatedGrant]) {
      const denied = await request(w.path, { payload: { ...w.payload, grantId } })
      assert.equal(denied.statusCode, 409, denied.body)
      assert.equal(denied.json<{ code: string }>().code, 'native_design_terms_changed')
    }
    const existing = await owner.query('SELECT 1 FROM sophia.native_static_design_requests WHERE project_id=$1', [
      w.projectId,
    ])
    assert.equal(existing.rowCount, 0)
    const accepted = await request(w.path, {
      payload: { ...w.payload, grantId: updatedGrant, termsId: replacement.termsId },
    })
    assert.equal(accepted.statusCode, 202, accepted.body)
    assert.deepEqual(parseNativeStaticDesignReceipt(accepted.json()).resource, replacement.resource)
  })

  it('denies a queued command when the runtime advertises a different preset for a pinned role', async () => {
    const w = await setup()
    const sent = await request(w.path, { payload: w.payload })
    assert.equal(sent.statusCode, 202, sent.body)
    const hello = await w.rt.runtime('/v1/runtime/hello', {
      roles: roles.map((id) =>
        id === roles[2] ? { id, route, presetDigest: 'sha256:replaced' } : advertisedPreset(id),
      ),
      bundle: bundleName,
      protocolVersion: 1,
      dshVersion: '0.2.0-rc.2',
    })
    assert.equal(hello.statusCode, 200, hello.body)
    const ready = await w.rt.runtime('/v1/runtime/ready', { state: 'ready', reason: null, unrecovered: [] })
    assert.equal(ready.statusCode, 204, ready.body)
    await dispatch()
    const polled = await w.rt.runtime('/v1/runtime/commands?after=0&waitMs=0')
    assert.equal(polled.statusCode, 200, polled.body)
    assert.deepEqual(polled.json<{ commands: unknown[] }>().commands, [])
  })

  it('binds the admitted runtime instance even when the new token reports the same approved producer', async () => {
    const w = await setup()
    const sent = await request(w.path, { payload: w.payload, key: 'before-runtime-rotation' })
    assert.equal(sent.statusCode, 202, sent.body)
    const rotated = await readyRuntime(w.projectId, roles)
    assert.equal(rotated.runtimeUnitId, w.rt.runtimeUnitId)
    assert.notEqual(rotated.runtimeId, w.rt.runtimeId)
    assert.deepEqual(await quoted(w.path), { state: 'unavailable' })
    const stale = await request(w.path, { payload: w.payload })
    assert.equal(stale.statusCode, 409, stale.body)
    assert.equal(stale.json<{ code: string }>().code, 'native_design_terms_changed')
    await dispatch()
    const polled = await rotated.runtime('/v1/runtime/commands?after=0&waitMs=0')
    assert.equal(polled.statusCode, 200, polled.body)
    assert.deepEqual(polled.json<{ commands: unknown[] }>().commands, [])
    assert.equal((await request(w.path, { payload: w.payload, key: 'before-runtime-rotation' })).body, sent.body)
  })

  it('resolves linked eligible notes itself, and refuses retained receipts after a frozen source is withdrawn', async () => {
    const { projectId } = await seedProject(db.ownerUrl, { admin: ownerId })
    const mission = `/api/v1/projects/${projectId}/mission`
    const note = await missionWrite(`${mission}/entries`, {
      kind: 'blocker',
      epistemic: 'reported',
      text: 'Weekend coverage is the synthetic case for the two alternatives.',
    })
    assert.ok(note.entryId)
    const brief = await acceptBrief(projectId, finch, [note.entryId])
    const rt = await readyRuntime(projectId, roles)
    const grantId = await grant(projectId, rt.runtimeId)
    const path = `/api/v1/projects/${projectId}/native-static-designs`
    const quote = await quoted(path)
    assert.equal(quote.state, 'ready')
    const payload = { briefRevision: brief.revision, decisionId: brief.decisionId, grantId, termsId: quote.termsId }
    const sent = await request(path, { payload, key: 'with-note' })
    assert.equal(sent.statusCode, 202, sent.body)
    const receipt = parseNativeStaticDesignReceipt(sent.json())
    const { rows } = await owner.query<{ frozen: { sourceId: string; sha256: string }[]; encoded: string }>(
      `SELECT frozen_sources AS frozen,frozen_sources::text AS encoded FROM sophia.native_static_design_requests
       WHERE project_id=$1 AND id=$2`,
      [projectId, receipt.id],
    )
    const frozen = rows[0]
    assert.ok(frozen)
    assert.equal(frozen.frozen.length, 2)
    assert.ok(frozen.frozen.some((source) => source.sourceId === brief.sourceId && source.sha256 === brief.sha256))
    assert.equal(receipt.sourceDigest, createHash('sha256').update(frozen.encoded).digest('hex'))
    const corrected = await missionWrite(`${mission}/entries/${note.entryId}/correction`, {
      kind: 'blocker',
      epistemic: 'reported',
      text: 'Night coverage is the corrected synthetic case.',
    })
    assert.ok(corrected.entryId)
    const afterCorrection = await request(path, { payload })
    assert.equal(afterCorrection.statusCode, 409, afterCorrection.body)
    assert.equal(afterCorrection.json<{ code: string }>().code, 'native_design_terms_changed')
    assert.equal((await request(`${path}/${receipt.id}`)).body, sent.body)
    await dispatch()
    const queueAfterCorrection = await rt.runtime('/v1/runtime/commands?after=0&waitMs=0')
    assert.equal(queueAfterCorrection.statusCode, 200, queueAfterCorrection.body)
    assert.deepEqual(queueAfterCorrection.json<{ commands: unknown[] }>().commands, [])
    const withdrawal = `${mission}/entries/${corrected.entryId}/withdrawal`
    const preview = await request(withdrawal)
    assert.equal(preview.statusCode, 200, preview.body)
    const shown = preview.json<MissionWithdrawalPreview>()
    await missionWrite(withdrawal, {
      previewToken: shown.previewToken,
      expectedAffected: {
        entryIds: shown.entries.map(({ id }) => id),
        decisions: shown.decisions.map(({ id, revision }) => ({ id, revision })),
      },
    })
    assert.equal((await request(`${path}/${receipt.id}`)).statusCode, 422)
    assert.equal((await request(path, { payload, key: 'with-note' })).statusCode, 422)
  })

  it('records a queued Design denial when egress revocation commits during checked worker dispatch', async () => {
    const w = await setup()
    const start = await request(w.path, { payload: w.payload })
    assert.equal(start.statusCode, 202, start.body)
    await publishResearch(w, await queue(w.rt.runtime, roles[0]))
    const operator = await owner.connect()
    const dispatcher = new pg.Pool({ connectionString: db.workerUrl, max: 1 })
    try {
      const {
        rows: [backend],
      } = await dispatcher.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
      assert.ok(backend)
      await operator.query('BEGIN')
      await operator.query('UPDATE sophia.native_static_design_grants SET egress_revoked_at=now() WHERE id=$1', [
        w.payload.grantId,
      ])
      const dispatching = dispatchOnce(dispatcher, { workerId: 'native-design-revocation-race', batchSize: 50 })
      try {
        await waitForWorkerBlock(backend.pid)
      } finally {
        await operator.query('COMMIT')
        await dispatching
      }
    } finally {
      operator.release()
      await dispatcher.end()
    }
    const { rows } = await owner.query(
      `SELECT o.state AS delivery,d.state AS design,
          EXISTS(SELECT 1 FROM sophia.runtime_commands r WHERE (r.project_id,r.outbox_id)=(o.project_id,o.id)) AS sent
       FROM sophia.design_tasks d JOIN sophia.jobs j ON (j.project_id,j.id)=(d.project_id,d.job_id)
       JOIN sophia.outbox o ON (o.project_id,o.command_id)=(j.project_id,j.command_id)
       WHERE d.project_id=$1 AND o.destination='native.create'`,
      [w.projectId],
    )
    assert.deepEqual(rows, [{ delivery: 'denied', design: 'failed', sent: false }])
  })

  it('fences active model reservations and their replay after the approved egress is revoked', async () => {
    const w = await setup()
    const sent = await request(w.path, { payload: w.payload })
    assert.equal(sent.statusCode, 202, sent.body)
    const at = await queue(w.rt.runtime, roles[0])
    const reserve = (callId: string, provider = 'openai-research') =>
      w.rt.runtime('/v1/runtime/research/reserve', {
        ...at,
        callId,
        kind: 'model',
        provider,
        amountUsd: 0.01,
      })
    assert.equal((await reserve('wrong-provider', 'openai-other')).statusCode, 503)
    const initial = await reserve('live')
    assert.equal(initial.statusCode, 200, initial.body)
    assert.equal((await reserve('live')).body, initial.body)
    const lower = await quoted(w.path)
    assert.equal(lower.state, 'ready')
    assert.equal(lower.resource.grantId, w.payload.grantId)
    assert.equal(lower.resource.capUsd, '0.990000')
    assert.notEqual(lower.termsId, w.payload.termsId)
    const unchanged = await request(w.path, { payload: w.payload })
    assert.equal(unchanged.statusCode, 409, unchanged.body)
    assert.equal(unchanged.json<{ code: string }>().code, 'native_design_terms_changed')
    await owner.query('UPDATE sophia.native_static_design_grants SET egress_revoked_at=clock_timestamp() WHERE id=$1', [
      w.payload.grantId,
    ])
    for (const key of ['live', 'new']) {
      const denied = await reserve(key)
      assert.equal(denied.statusCode, 503, denied.body)
    }
    const release = await w.rt.runtime('/v1/runtime/research/settle', {
      ...at,
      reservationId: initial.json<{ reservationId: string }>().reservationId,
      outcome: 'released',
    })
    assert.equal(release.statusCode, 200, release.body)
  })
})

async function publishResearch(
  w: Awaited<ReturnType<typeof setup>>,
  at: { attemptId: string; nativeSessionId: string },
) {
  const version = await w.rt.runtime('/v1/runtime/research/context', at)
  assert.equal(version.statusCode, 200, version.body)
  assert.match(version.body, new RegExp(w.brief.sha256))
  const reserve = (amountUsd: number, callId: string) =>
    w.rt.runtime('/v1/runtime/research/reserve', {
      ...at,
      callId,
      kind: 'model',
      provider: 'openai-research',
      amountUsd,
    })
  assert.equal((await reserve(1.1, 'over-cap')).statusCode, 409)
  const reserved = await reserve(0.01, 'fixture-model')
  assert.equal(reserved.statusCode, 200, reserved.body)
  const reserveId = reserved.json<{ reservationId: string }>().reservationId
  const settle = await w.rt.runtime('/v1/runtime/research/settle', {
    ...at,
    reservationId: reserveId,
    outcome: 'settled',
    costUsd: 0.01,
  })
  assert.equal(settle.statusCode, 200, settle.body)
  const text = `# Two workflows\n\nShore assigns immediately [${w.brief.sourceId}].\n\nThe vessel acknowledges first [${w.brief.sourceId}].\n`
  const draft = await w.rt.runtime('/v1/runtime/research/draft', { ...at, callId: 'draft', expectedSha256: null, text })
  assert.equal(draft.statusCode, 200, draft.body)
  const submit = await w.rt.runtime('/v1/runtime/research/submit', {
    ...at,
    callId: 'submit',
    result: {
      draftSha256: draft.json<{ sha256: string }>().sha256,
      title: 'Two workflows',
      summary: 'Two alternatives.',
      resultSummary: 'The actors differ.',
      limitations: ['Fictional Finch example.'],
      citations: [w.brief.sourceId],
    },
  })
  assert.equal(submit.statusCode, 200, submit.body)
}

async function workFixture() {
  const w = await setup(roles, true, false, true)
  const admitted = await request(w.path, { payload: w.payload })
  assert.equal(admitted.statusCode, 202, admitted.body)
  const receipt = parseNativeStaticDesignReceipt(admitted.json())
  await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','fixture:design-work')", [w.projectId])
  await owner.query('SELECT sophia.conversation_new_lineage($1,$2::jsonb)', [
    w.projectId,
    {
      unit: 'calls_tokens',
      routeId: replyRoute,
      credentialRef: replyCredential,
      ownerResourceRef: replyResource,
      approvalRef: 'fixture:ordinary-work',
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
      maxCallsPerReply: 1,
      totalCallCap: 4,
      replyTokenCap: 12000,
      totalTokenCap: 48000,
      subjects: [ownerId],
    },
  ])
  const conversations = `/api/v1/projects/${w.projectId}/conversations`
  const started = await request(conversations, {
    payload: { title: 'Finch Work', text: 'The accepted design is in progress.', askSophia: false },
  })
  assert.equal(started.statusCode, 202, started.body)
  const conversationId = started.json<{ conversation: { id: string } }>().conversation.id
  const path = `${w.path}/${receipt.id}/question`
  return {
    ...w,
    receipt,
    path,
    conversationId,
    answerable: (version?: string) =>
      request(`${path}?conversationId=${conversationId}${version ? `&viewedVersionId=${version}` : ''}`),
    ask: (viewedVersionId: string | null, key: string = randomUUID(), server = app) =>
      request(path, {
        payload: {
          conversationId,
          viewedVersionId,
          relatedRevisionId: null,
          text: 'Who acts first on Finch, what is displayed, and which work is running?',
        },
        key,
        server,
      }),
    qualify: async (viewedVersionId: string | null = null) => {
      const { rows } = await owner.query<{ id: string }>(
        `INSERT INTO sophia.static_design_work_egress(project_id,actor_id,design_request_id,grant_lineage,grant_revision,
          runtime_id,route_id,owner_resource_ref,approval_ref,expires_at,viewed_version_id)
         SELECT g.project_id,$2,$3,g.lineage_id,g.grant_revision,$4,g.route_id,g.owner_resource_ref,'fixture:scoped-design-work',
           now()+interval '10 minutes',$5 FROM sophia.conversation_grants g WHERE g.project_id=$1 AND g.current RETURNING id`,
        [w.projectId, ownerId, receipt.id, w.rt.runtimeId, viewedVersionId],
      )
      assert.ok(rows[0])
      return rows[0].id
    },
  }
}

async function collectWork(w: Awaited<ReturnType<typeof workFixture>>) {
  const collected = await w.rt.runtime('/v1/runtime/commands?after=0&waitMs=0')
  assert.equal(collected.statusCode, 200, collected.body)
  return collected
    .json<{ commands: Array<{ command: RuntimeCommand }> }>()
    .commands.map(({ command }) => command)
    .filter((command) => command.kind === 'create' && command.payload.role === 'sophia-conversation-v1')
}

function dispatchWork(assemblyMode: 'login' | 'fixed' = 'login') {
  const assemblerUrl = assemblyMode === 'fixed' ? db.workerUrl : db.assemblerUrl
  assert.ok(assemblerUrl)
  return dispatchOnce(worker, { workerId: 'native-design-work-fixture', batchSize: 50, assemblerUrl, assemblyMode })
}

async function waitForWork(w: Awaited<ReturnType<typeof workFixture>>, assemblyMode: 'login' | 'fixed' = 'login') {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await dispatchWork(assemblyMode)
    const commands = await collectWork(w)
    if (commands.length > 0) return commands
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error('The real Work dispatcher did not produce a command')
}

interface WorkFragment {
  kind: string
  item?: string
  id: string
  role?: string
  sha256?: string
  value?: { taskId: string; designStage?: string }
}

async function workContextProof(projectId: string, replyId: string) {
  const { rows } = await owner.query<{
    body: string
    renderer: string
    earlierCount: string
    validatedEarlier: string
    included: number
    fromSeq: string | null
    coverage: { messages: { included: number }; sources?: { included: number } }
    fragments: WorkFragment[]
    sources: Array<{ kind: string; sourceId: string; sha256: string }>
    messages: Array<{ id: string; role: string; sha256: string }>
    contextHash: string
    recomputedHash: string
  }>(
    `SELECT x.body,x.renderer,x.earlier_count AS "earlierCount",k.earlier_count AS "validatedEarlier",
      x.included,x.from_seq AS "fromSeq",x.coverage,x.fragments,x.context_hash AS "contextHash",
      evidence.sources,evidence.messages,encode(sha256(convert_to(h.value::text,'UTF8')),'hex') AS "recomputedHash"
     FROM sophia.conversation_reply_contexts x
     JOIN sophia.conversation_assembly_claims k USING (project_id,reply_id,attempt)
     CROSS JOIN LATERAL (SELECT
       (SELECT jsonb_agg(jsonb_build_object('kind',kind,'sourceId',source_id,'sha256',sha256) ORDER BY source_id)
        FROM sophia.conversation_reply_sources WHERE (project_id,reply_id,attempt)=(x.project_id,x.reply_id,x.attempt)) AS sources,
       (SELECT jsonb_agg(jsonb_build_object('id',message_id,'role',role,'sha256',body_sha256) ORDER BY seq)
        FROM sophia.conversation_reply_messages WHERE (project_id,reply_id,attempt)=(x.project_id,x.reply_id,x.attempt)) AS messages) evidence
     CROSS JOIN LATERAL (SELECT jsonb_build_object('replyId',x.reply_id,'attempt',x.attempt,
      'compiler',x.compiler,'renderer',x.renderer,'predicate',x.predicate,
      'textSha256',encode(sha256(convert_to(x.body,'UTF8')),'hex'),'byteLength',octet_length(convert_to(x.body,'UTF8')),
      'revisions',jsonb_build_object('mission',x.mission_revision,'ledger',x.ledger_revision,
       'eligibility',x.eligibility_revision,'audience',x.audience_revision,'erasure',x.erasure_revision),
      'cutoffSeq',x.cutoff_seq,'earlierCount',x.earlier_count,
      'sources',(SELECT coalesce(jsonb_agg(jsonb_build_array(kind,ref_id,source_id,sha256,eligibility_revision)
         ORDER BY kind,ref_id),'[]') FROM sophia.conversation_reply_sources WHERE (project_id,reply_id,attempt)=(x.project_id,x.reply_id,x.attempt)),
      'messages',(SELECT jsonb_agg(jsonb_build_array(message_id,seq,role,body_sha256) ORDER BY seq)
        FROM sophia.conversation_reply_messages WHERE (project_id,reply_id,attempt)=(x.project_id,x.reply_id,x.attempt)))
      || CASE WHEN x.renderer='sophia.static-design-work-context.v1' THEN jsonb_build_object('coverage',x.coverage,'fragments',x.fragments)
       ELSE '{}'::jsonb END AS value) h
     WHERE (x.project_id,x.reply_id)=($1,$2) AND x.state='recorded'`,
    [projectId, replyId],
  )
  const record = rows[0]
  assert.ok(record)
  return record
}

async function assertScopedContext(
  w: Awaited<ReturnType<typeof workFixture>>,
  saved: { reply: { id: string }; message: { id: string; text: string } },
  packet: string,
  version: { id: string; artifact_id: string; source_id: string; source_hash: string },
  designTaskId: string,
) {
  const recorded = await workContextProof(w.projectId, saved.reply.id)
  assert.equal(recorded.body, packet)
  assert.equal(recorded.contextHash, recorded.recomputedHash)
  assert.equal(recorded.renderer, 'sophia.static-design-work-context.v1')
  assert.deepEqual(
    [recorded.validatedEarlier, recorded.earlierCount, recorded.included, recorded.fromSeq],
    ['1', '0', 0, null],
  )
  assert.deepEqual(recorded.coverage.messages, {
    read: 0,
    included: 0,
    omitted: 0,
    fromSeq: null,
    cutoffSeq: 2,
    askIncluded: 1,
  })
  assert.deepEqual(recorded.messages, [
    { id: saved.message.id, role: 'ask', sha256: createHash('sha256').update(saved.message.text).digest('hex') },
  ])
  const { rows } = await owner.query<{ frozen_sources: Array<{ sourceId: string; sha256: string }> }>(
    'SELECT frozen_sources FROM sophia.native_static_design_requests WHERE (project_id,id)=($1,$2)',
    [w.projectId, w.receipt.id],
  )
  assert.ok(rows[0])
  const sources = [...rows[0].frozen_sources, { sourceId: version.source_id, sha256: version.source_hash }]
    .map((source) => ({ ...source, kind: 'static_design' }))
    .toSorted((a, b) => a.sourceId.localeCompare(b.sourceId))
  assert.deepEqual(recorded.sources, sources)
  assert.deepEqual(recorded.coverage.sources, { included: sources.length })
  const included = recorded.fragments.filter((entry) => entry.item === 'static_design_source')
  assert.equal(included[0]?.id, version.source_id)
  assert.deepEqual(
    included
      .map(({ id, sha256 }) => ({ sourceId: id, sha256, kind: 'static_design' }))
      .toSorted((a, b) => a.sourceId.localeCompare(b.sourceId)),
    sources,
  )
  assert.deepEqual(
    recorded.fragments.find((entry) => entry.item === 'ask'),
    { kind: 'item', item: 'ask', id: saved.message.id },
  )
  assert.deepEqual(
    recorded.fragments.find((entry) => entry.item === 'static_design_selection'),
    {
      kind: 'item',
      item: 'static_design_selection',
      id: w.receipt.id,
      versionId: version.id,
      artifactId: version.artifact_id,
      sourceSha256: version.source_hash,
      versionNumber: 1,
    },
  )
  const stage = recorded.fragments.find((entry) => entry.item === 'static_design_stage')
  assert.equal(stage?.value?.taskId, designTaskId)
  assert.equal(stage?.value?.designStage, 'designing')
  assert.ok(
    recorded.fragments.every(
      (entry) => !('text' in entry) && !['message', 'mission', 'constraint', 'pending'].includes(entry.item ?? ''),
    ),
  )
}

describe('A80 explicit design questions in Work', () => {
  it('uses the exact older displayed version, approved note and linked current Design on the real Work dispatch path', async () => {
    const w = await workFixture()
    assert.deepEqual((await w.answerable()).json(), { available: false })
    assert.equal((await w.ask(null, 'before-approval')).statusCode, 403)

    const research = await queue(w.rt.runtime, roles[0])
    await publishResearch(w, research)
    const design = await queue(w.rt.runtime, roles[1])
    const detail = await w.rt.runtime('/v1/runtime/design/context', design)
    assert.equal(detail.statusCode, 200, detail.body)
    const designTaskId = detail.json<{ taskId: string }>().taskId
    const { rows } = await owner.query<{ id: string; artifact_id: string; source_id: string; source_hash: string }>(
      `SELECT v.id,v.artifact_id,v.source_id,v.source_hash FROM sophia.jobs j
       JOIN sophia.artifacts a ON (a.project_id,a.id)=(j.project_id,j.artifact_id)
       JOIN sophia.artifact_versions v ON (v.project_id,v.id)=(a.project_id,a.stable_version_id)
       WHERE j.project_id=$1 AND j.id=$2`,
      [w.projectId, w.receipt.taskId],
    )
    const old = rows[0]
    assert.ok(old)
    const newer = randomUUID()
    await owner.query(
      `INSERT INTO sophia.artifact_versions(project_id,id,artifact_id,parent_id,source_id,source_hash,goal_id,goal_revision,
        authority_epoch,state,version_number)
       SELECT v.project_id,$3,v.artifact_id,v.id,(s).id,(s).sha256,v.goal_id,v.goal_revision,v.authority_epoch,'stable',2
        FROM sophia.artifact_versions v CROSS JOIN LATERAL
          (SELECT sophia.put_text_source(v.project_id,$4,'text/markdown','# Newer B2 canary must not enter this packet') AS s) src
        WHERE v.project_id=$1 AND v.id=$2`,
      [w.projectId, old.id, newer, ownerId],
    )
    await owner.query("UPDATE sophia.artifact_versions SET state='superseded' WHERE project_id=$1 AND id=$2", [
      w.projectId,
      old.id,
    ])
    await owner.query('UPDATE sophia.artifacts SET stable_version_id=$3 WHERE project_id=$1 AND id=$2', [
      w.projectId,
      old.artifact_id,
      newer,
    ])
    await acceptBrief(w.projectId, 'Updated project mission outside the original scoped source qualification.')
    await w.qualify(old.id)
    assert.deepEqual((await w.answerable(old.id)).json(), { available: true })
    assert.deepEqual((await w.answerable(newer)).json(), { available: false })
    assert.deepEqual((await w.answerable(randomUUID())).json(), { available: false })
    const sent = await w.ask(old.id, 'older-selection')
    assert.equal(sent.statusCode, 202, sent.body)
    assert.equal((await w.ask(old.id, 'older-selection', paused)).body, sent.body)
    assert.equal((await w.ask(newer, 'older-selection')).statusCode, 409)
    const workPage = await request(`/api/v1/conversations/${w.conversationId}/messages`)
    assert.equal(workPage.statusCode, 200, workPage.body)
    assert.match(workPage.body, /Who acts first on Finch/)
    const commands = await waitForWork(w)
    assert.equal(commands.length, 1)
    const command = commands[0]!
    const packet = command.payload.text ?? ''
    assert.match(packet, /Explicit design question context/)
    assert.match(packet, /Approved Finch note/)
    assert.ok(packet.includes(old.id) && packet.includes(old.source_hash))
    assert.ok(packet.includes(designTaskId) && packet.includes('Phase: designing'))
    assert.match(packet, /## Project member question/)
    assert.match(packet, /### Source .* \(accepted_brief_source\)\nSHA-256 .*\n> Approved Finch note/)
    assert.doesNotMatch(
      packet,
      /What this reply may read|The accepted design is in progress|Updated project mission outside/,
    )
    assert.ok(!packet.includes(newer) && !packet.includes('Newer B2 canary'))
    await assertScopedContext(w, sent.json(), packet, old, designTaskId)
    assert.equal(command.payload.route, replyRoute)
    const lease = {
      attemptId: command.binding.attemptId,
      commandId: command.commandId,
      authorityEpoch: command.binding.authorityEpoch,
      leaseId: w.rt.bridge,
    }
    const claim = await w.rt.runtime('/v1/runtime/conversation/claim', lease)
    assert.equal(claim.statusCode, 200, claim.body)
    assert.deepEqual(claim.json(), { result: 'first' })
    await owner.query("UPDATE sophia.design_tasks SET state='reviewing' WHERE project_id=$1 AND job_id=$2", [
      w.projectId,
      designTaskId,
    ])
    const go = await w.rt.runtime('/v1/runtime/conversation/go', lease)
    assert.equal(go.statusCode, 403, go.body)
    const repeatedClaim = await w.rt.runtime('/v1/runtime/conversation/claim', lease)
    assert.equal(repeatedClaim.statusCode, 200, repeatedClaim.body)
    assert.deepEqual(repeatedClaim.json(), { result: 'refused', code: 'already_claimed' })
    const expiredPacket = await w.rt.runtime('/v1/runtime/commands?after=0&waitMs=0')
    assert.equal(expiredPacket.statusCode, 200, expiredPacket.body)
    const scrubbed = expiredPacket
      .json<{ commands: Array<{ command: { commandId: string; payload: unknown } }> }>()
      .commands.find((row) => row.command.commandId === command.commandId)
    assert.deepEqual(scrubbed?.command.payload, { scrubbed: true })
    const reservations = await owner.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM sophia.conversation_reservations WHERE project_id=$1',
      [w.projectId],
    )
    assert.equal(reservations.rows[0]?.count, 0)
  })

  it('does not attach the selected design evidence or live stage to an ordinary Work question', async () => {
    const w = await workFixture()
    await w.qualify()
    const sent = await request(`/api/v1/conversations/${w.conversationId}/messages`, {
      payload: { text: 'What is happening with the fictional Finch work?', askSophia: true },
    })
    assert.equal(sent.statusCode, 202, sent.body)
    const commands = await waitForWork(w)
    assert.equal(commands.length, 1)
    const packet = commands[0]?.payload.text ?? ''
    assert.match(packet, /What is happening with the fictional Finch work/)
    assert.match(packet, /The accepted design is in progress/)
    assert.doesNotMatch(packet, /Explicit design question context|Approved Finch note/)
    assert.ok(!packet.includes(w.receipt.taskId) && !packet.includes(w.receipt.id))
    const recorded = await workContextProof(w.projectId, sent.json<{ reply: { id: string } }>().reply.id)
    assert.equal(recorded.renderer, 'sophia.conversation-context.v1')
    assert.equal(recorded.body, packet)
    assert.equal(recorded.contextHash, recorded.recomputedHash)
    assert.equal(recorded.coverage.messages.included, 1)
    assert.deepEqual(
      recorded.messages.map(({ role }) => role),
      ['earlier', 'ask'],
    )
    assert.ok(recorded.sources.some((source) => source.kind === 'mission' && source.sourceId === w.brief.sourceId))
  })

  it('refuses a first claim for an authorized-polled create after a committed egress revocation', async () => {
    const w = await workFixture()
    const egress = await w.qualify()
    const sent = await w.ask(null, 'cached-create')
    assert.equal(sent.statusCode, 202, sent.body)
    const [cached] = await waitForWork(w)
    assert.ok(cached && cached.kind === 'create' && cached.payload.text?.includes('Approved Finch note'))
    const lease = {
      attemptId: cached.binding.attemptId,
      commandId: cached.commandId,
      authorityEpoch: cached.binding.authorityEpoch,
      leaseId: w.rt.bridge,
    }

    await owner.query('SELECT sophia.revoke_static_design_work_egress($1,$2)', [w.projectId, egress])
    assert.deepEqual((await w.answerable()).json(), { available: false })
    for (let replay = 0; replay < 2; replay += 1) {
      const claim = await w.rt.runtime('/v1/runtime/conversation/claim', lease)
      assert.equal(claim.statusCode, 403, claim.body)
      assert.doesNotMatch(claim.body, /Approved Finch note/)
    }
    const { rows } = await owner.query<{ claimed: boolean; reserved: boolean }>(
      `SELECT EXISTS(SELECT 1 FROM sophia.conversation_executions WHERE project_id=$1 AND attempt_id=$2) AS claimed,
        EXISTS(SELECT 1 FROM sophia.conversation_reservations WHERE project_id=$1) AS reserved`,
      [w.projectId, lease.attemptId],
    )
    assert.deepEqual(rows, [{ claimed: false, reserved: false }])
    const original = await w.ask(null, 'cached-create')
    assert.equal(original.statusCode, 202, original.body)
    assert.equal(original.body, sent.body)
  })

  it('refuses staged context after a source withdrawal or egress revocation and preserves the original send receipt', async () => {
    for (const cause of ['withdrawal', 'revoke'] as const) {
      const w = await workFixture()
      const egress = await w.qualify()
      const sent = await w.ask(null, 'original')
      assert.equal(sent.statusCode, 202, sent.body)
      await dispatchWork()
      if (cause === 'revoke') {
        await owner.query('SELECT sophia.revoke_static_design_work_egress($1,$2)', [w.projectId, egress])
      } else {
        const { rows } = await owner.query<{ id: string }>(
          `SELECT id FROM sophia.mission_entries WHERE project_id=$1 AND kind='blocker' LIMIT 1`,
          [w.projectId],
        )
        assert.ok(rows[0])
        const path = `/api/v1/projects/${w.projectId}/mission/entries/${rows[0].id}/withdrawal`
        const preview = await request(path)
        assert.equal(preview.statusCode, 200, preview.body)
        const found = preview.json<MissionWithdrawalPreview>()
        const withdrawn = await request(path, {
          payload: {
            previewToken: found.previewToken,
            expectedAffected: {
              entryIds: found.entries.map(({ id }) => id),
              decisions: found.decisions.map(({ id, revision }) => ({ id, revision })),
            },
          },
        })
        assert.equal(withdrawn.statusCode, 202, withdrawn.body)
      }
      const replyId = sent.json<{ reply: { id: string } }>().reply.id
      let dispatched: string | undefined
      for (let attempt = 0; attempt < 30; attempt += 1) {
        await dispatchWork()
        const outbox = await owner.query<{ state: string }>(
          "SELECT state FROM sophia.outbox WHERE project_id=$1 AND conversation_reply_id=$2 AND destination='native.create'",
          [w.projectId, replyId],
        )
        dispatched = outbox.rows[0]?.state
        if (dispatched === 'denied' || dispatched === 'superseded') break
        await new Promise((resolve) => setTimeout(resolve, 200))
      }
      assert.ok(dispatched === 'denied' || dispatched === 'superseded', dispatched)
      assert.deepEqual(await collectWork(w), [])
      assert.deepEqual((await w.answerable()).json(), { available: false })
      assert.equal((await w.ask(null, 'fresh')).statusCode, 403)
      assert.equal((await w.ask(null, 'original')).statusCode, 202)
    }
  })
})

describe('A80 explicit design questions with fixed assembly', () => {
  before(async () => {
    assert.ok(db.assemblerRole)
    await owner.query(`REVOKE sophia_conversation_assembler FROM ${db.assemblerRole}`)
    await Promise.all([app.close(), paused.close()])
    await Promise.all([pool.end(), worker.end()])
    openServers()
    await owner.query('SELECT sophia.conversation_mark_fixed_assembly_cutover()')
    assert.deepEqual((await owner.query('SELECT sophia.conversation_enable_fixed_assembly() AS enabled')).rows, [
      { enabled: true },
    ])
  })

  it('records and dispatches the authorized packet through the worker’s own login', async () => {
    const w = await workFixture()
    await w.qualify()
    assert.deepEqual((await w.answerable()).json(), { available: true })
    const sent = await w.ask(null, 'fixed-ask')
    assert.equal(sent.statusCode, 202, sent.body)
    const commands = await waitForWork(w, 'fixed')
    assert.equal(commands.length, 1)
    const packet = commands[0]?.payload.text ?? ''
    assert.match(packet, /## Project member question\n"Who acts first on Finch/)
    assert.match(packet, /### Original design\nTask: [^\n]+\nKind: research\nState: (pending|running)/)
    assert.ok(packet.includes(w.receipt.taskId))
    assert.match(packet, /Approved Finch note/)
    assert.doesNotMatch(packet, /The accepted design is in progress/)
    const recorded = await workContextProof(w.projectId, sent.json<{ reply: { id: string } }>().reply.id)
    assert.equal(recorded.body, packet)
    assert.equal(recorded.renderer, 'sophia.static-design-work-context.v1')
    assert.equal(recorded.contextHash, recorded.recomputedHash)
    assert.deepEqual(
      recorded.messages.map(({ role }) => role),
      ['ask'],
    )
    assert.ok(
      recorded.sources.some((source) => source.kind === 'static_design' && source.sourceId === w.brief.sourceId),
    )
  })
})
