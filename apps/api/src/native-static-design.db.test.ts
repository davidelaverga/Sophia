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

before(async () => {
  db = await createTestDatabase()
  owner = createPool(db.ownerUrl)
  pool = createPool(db.apiUrl)
  worker = createPool(db.workerUrl)
  const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
  app = buildApp({ pool, verifyActor, nativeStaticDesign: true })
  paused = buildApp({ pool, verifyActor })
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

async function readyRuntime(projectId: string, advertised: readonly (typeof roles)[number][], spoof = false) {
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
    roles: advertised.map((id) => (spoof ? { id, route, presetDigest: `sha256:${id}` } : advertisedPreset(id))),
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
  return { ...rt, runtime }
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

async function setup(advertised: readonly (typeof roles)[number][] = roles, grantEnabled = true, spoof = false) {
  const { projectId } = await seedProject(db.ownerUrl, { admin: ownerId, viewers: [viewerId] })
  const brief = await acceptBrief(projectId)
  const rt = await readyRuntime(projectId, advertised, spoof)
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
