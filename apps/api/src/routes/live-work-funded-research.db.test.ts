import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, it } from 'node:test'
import type { FastifyInstance } from 'fastify'
import pg from 'pg'
import { SignJWT } from 'jose'
import type { ResearchReservation, RuntimeCommand } from '@sophia/contracts'
import { parseLocalWorkResearchReceipt, parseMissionReceipt } from '@sophia/contracts/validate'
import {
  claimRuntimeOutbox,
  contributionWrite,
  createPool,
  dispatchRuntimeOutbox,
  startAddressedConversationInput,
  withActor,
} from '@sophia/persistence'
import { createTestDatabase, registerRuntime, seedProject, type TestDatabase } from '@sophia/test-support'
import { syntheticWorkAuth } from '../../scripts/synthetic-work-seed.ts'
import { buildApp } from '../app.ts'
import { stockRefuses, withStockServer } from '../stock-server.testing.ts'
import { liveWorkResearchRoutes } from './live-work-research.ts'

let db: TestDatabase
let app: FastifyInstance
let owner: pg.Pool
let pool: pg.Pool
let worker: pg.Pool
let bridge: string
let runtimeToken: string
let runtimeUnit: string
let auth: Awaited<ReturnType<typeof syntheticWorkAuth>>
let projectId: string
let conversationId: string
let decisionId: string

const accountId = randomUUID()
const resourceId = randomUUID()
const key = randomUUID()
const route = 'creative-flow-research-model-v1'
const provider = 'openai-creative-flow-research'
const executor = createHash('sha256').update('fictional Finch promotional executor qualification').digest('hex')
const researchQuestion = 'Where does the approved fictional example allow shore to assign first?'

function token(role: 'admin' | 'editor' | 'viewer') {
  const identity = auth.identities.find((item) => item.role === role)
  assert.ok(identity)
  return identity.token
}

async function mission(path: string, payload: object) {
  const response = await app.inject({
    method: 'POST',
    url: `/api/v1/projects/${projectId}/mission${path}`,
    headers: { authorization: `Bearer ${token('admin')}`, 'idempotency-key': randomUUID() },
    payload,
  })
  assert.equal(response.statusCode, 202, response.body)
  return parseMissionReceipt(response.json<unknown>())
}

async function acceptBrief() {
  const entry = await mission('/entries', {
    kind: 'observation',
    epistemic: 'observed',
    text: 'Fictional Finch evidence. Shore may assign first in the first workflow. The alternate workflow waits.',
  })
  assert.ok(entry.entryId && entry.sourceId)
  const proposed = await mission('/proposals', {
    kind: 'mission',
    statement: 'Use only reviewed fictional Finch evidence to compare the two workflows.',
    supportingEntryIds: [entry.entryId],
  })
  assert.ok(proposed.decisionId && proposed.decisionRevision)
  const accepted = await mission(`/proposals/${proposed.decisionId}/decision`, {
    decision: 'accept',
    expectedRevision: proposed.decisionRevision,
  })
  assert.equal(accepted.decision, 'accepted')
  decisionId = proposed.decisionId
}

async function qualifyPayer() {
  const expiry = new Date(Date.now() + 60 * 60_000).toISOString()
  const assurance = randomUUID()
  await owner.query(
    "INSERT INTO sophia.api_accounts(id,owner_id,provider,label,total_cap_usd) VALUES($1,$2,'openai','Fictional Finch',5)",
    [accountId, auth.actors.admin],
  )
  await owner.query(
    `INSERT INTO sophia.creative_flow_resources(id,project_id,owner_id,account_id,provider_org,provider_project,
       secret_ref,qualification_ref,no_cash_evidence_ref,expiry_evidence,funding_limit_micros)
     VALUES($1,$2,$3,$4,'org-finch-fictional','proj-finch-fictional',$5,$6,$7,$8,5000000)`,
    [resourceId, projectId, auth.actors.admin, accountId, randomUUID(), randomUUID(), assurance, expiry],
  )
  await owner.query(
    `INSERT INTO sophia.creative_flow_live_payer(resource_id,no_cash_evidence_ref,isolation_evidence_ref,
       external_limit_micros,attested_at,assurance_expiry,promotional_expiry)
     VALUES($1,$2,$3,2000000,clock_timestamp(),$4,$4)`,
    [resourceId, assurance, randomUUID(), expiry],
  )
  await owner.query(
    `INSERT INTO sophia.creative_flow_live_stage_grants(resource_id,stage,route_id,executor_digest,
       grant_limit_micros,operation_limit_micros,expiry) VALUES($1,'research',$2,$3,2000000,1000000,$4)`,
    [resourceId, route, executor, expiry],
  )
  await owner.query('INSERT INTO sophia.creative_flow_budget(singleton,limit_micros) VALUES(true,3000000)')
}

function runtime(path: string, payload?: object) {
  return app.inject({
    method: payload ? 'POST' : 'GET',
    url: '/v1/runtime/' + path,
    headers: {
      authorization: `Bearer ${runtimeToken}`,
      'x-sophia-runtime-unit': runtimeUnit,
      'x-sophia-bridge-instance': bridge,
      'x-sophia-bridge-protocol': '1',
    },
    ...(payload ? { payload } : {}),
  })
}

async function qualifyRuntime() {
  const instance = await registerRuntime(db.ownerUrl, {
    projectId,
    admin: auth.actors.admin,
    runtimeUnitId: 'fictional-isolated-research',
  })
  runtimeToken = instance.token
  runtimeUnit = instance.runtimeUnitId
  bridge = randomUUID()
  const hello = await runtime('hello', {
    roles: [{ id: 'sophia-research-md-v1', route, presetDigest: `sha256:${executor}` }],
    bundle: '@sophia/dsh-bundle@0.1.0',
    protocolVersion: 1,
    dshVersion: '0.2.0-rc.2',
  })
  assert.equal(hello.statusCode, 200, hello.body)
  assert.equal((await runtime('ready', { state: 'ready', reason: null, unrecovered: [] })).statusCode, 204)
  const qualified = await owner.query(
    `INSERT INTO sophia.creative_flow_research_executors(project_id,resource_id,owner_id,native_resource_id,runtime_id,
       runtime_unit_id,lease_id,native_resource_revision,executor_digest,vault_ref,installation_evidence_ref,
       model_only_evidence_ref,expires_at)
     SELECT i.project_id,r.id,r.owner_id,i.resource_id,i.id,i.runtime_unit_id,i.lease_id,n.revision,$3,r.secret_ref,
      $4,$5,clock_timestamp()+interval '30 minutes'
     FROM sophia.runtime_instances i JOIN sophia.executor_resources n ON (n.project_id,n.id)=(i.project_id,i.resource_id)
     JOIN sophia.creative_flow_resources r ON (r.project_id,r.id)=(i.project_id,$2) WHERE i.id=$1`,
    [instance.runtimeId, resourceId, executor, randomUUID(), randomUUID()],
  )
  assert.equal(qualified.rowCount, 1)
}

beforeEach(async () => {
  db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0200' })
  pool = createPool(db.apiUrl)
  worker = createPool(db.workerUrl)
  owner = new pg.Pool({ connectionString: db.ownerUrl })
  auth = await syntheticWorkAuth()
  const { admin, editor, viewer } = auth.actors
  ;({ projectId } = await seedProject(db.ownerUrl, { admin, editors: [editor], viewers: [viewer] }))
  await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','Fictional Finch Work')", [projectId])
  await owner.query("SELECT sophia.set_research_grant($1,'enabled',5,40,'web-pilot-v1','approval:fictional-finch')", [
    projectId,
  ])
  const { conversationId: workId } = await withActor(pool, admin, 'write', (client) =>
    startAddressedConversationInput(
      client,
      projectId,
      randomUUID(),
      {
        title: 'Fictional Finch Work',
        text: 'Review the fictional Finch data.',
        interactionContract: 'automatic_v1',
        addressingVersion: 1,
        mentions: [],
      },
      'Fictional Finch editor',
    ),
  )
  conversationId = workId
  app = buildApp({ pool, verifyActor: auth.verifyActor })
  liveWorkResearchRoutes(app, { pool, enabled: true })
  await acceptBrief()
  await qualifyPayer()
  await qualifyRuntime()
})

afterEach(async () => {
  await app?.close()
  await pool?.end()
  await worker?.end()
  await owner?.end()
  await db?.drop()
})

function send(role: 'admin' | 'editor' | 'viewer' = 'admin', question = researchQuestion) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/conversations/${conversationId}/research/qualified`,
    headers: { authorization: `Bearer ${token(role)}`, 'idempotency-key': key },
    payload: { briefDecisionId: decisionId, question },
  })
}

async function counts() {
  const { rows } = await owner.query<{ tasks: number; held: number; sends: number }>(
    `SELECT (SELECT count(*)::int FROM sophia.research_tasks WHERE project_id=$1) AS tasks,
      (SELECT model_micros::int FROM sophia.creative_flow_operations WHERE project_id=$1 AND stage='research') AS held,
      (SELECT count(*)::int FROM sophia.creative_flow_research_sends WHERE project_id=$1) AS sends`,
    [projectId],
  )
  return rows[0]
}

interface SendAuthority {
  projectId: string
  ownerId: string
  payerAccountId: string
  routeId: string
  boundMicros: number
}

async function claimSend(payload: object) {
  const { rows } = await owner.query<{ authority: SendAuthority | null }>(
    'SELECT sophia.claim_creative_flow_research_model_send($1,$2,$3,$4) AS authority',
    [createHash('sha256').update(runtimeToken).digest(), runtimeUnit, bridge, payload],
  )
  return rows[0]?.authority
}

async function dispatchCreate() {
  const outbox = await claimRuntimeOutbox(worker, 'fictional-funded-research', 10, 30)
  const item = outbox.find((row) => row.project_id === projectId && row.destination === 'native.create')
  assert.ok(item?.lease_token)
  const result = await dispatchRuntimeOutbox(worker, projectId, item.id, item.lease_token)
  assert.equal(result.result, 'enqueued', JSON.stringify(result))
  const poll = await runtime('commands?after=0&waitMs=0')
  assert.equal(poll.statusCode, 200, poll.body)
  const batch = poll.json<{ commands: ReadonlyArray<{ command: RuntimeCommand }> }>()
  const command = batch.commands.map((entry) => entry.command).find((entry) => entry.kind === 'create')
  assert.ok(command)
  assert.equal(command.payload.route, route)
  assert.doesNotMatch(JSON.stringify(command), /Shore may assign|Where does the approved/)
  return command
}

async function approveReview() {
  const review = await owner.query(
    `INSERT INTO sophia.creative_flow_live_research_reviews(project_id,resource_id,owner_id,brief_decision_id,
       scope_sha256,executor_digest,review_ref)
     VALUES($1,$2,$3,$4,sophia.creative_flow_live_research_scope($1,$4),$5,$6)`,
    [projectId, resourceId, auth.actors.admin, decisionId, executor, randomUUID()],
  )
  assert.equal(review.rowCount, 1)
}

it('serves funded admission and reauthorizes replay through the opted-in stock signed API', async () => {
  const issuer = 'http://127.0.0.1:9999/auth/v1'
  const secret = randomBytes(32).toString('base64url')
  const env = {
    SOPHIA_API_DATABASE_URL: db.apiUrl,
    SOPHIA_CONVERSATIONS: 'on',
    SUPABASE_JWT_ISSUER: issuer,
    SUPABASE_JWT_SECRET: secret,
  }
  const live = { ...env, SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH: 'on' }
  await stockRefuses(live, /require a configured signed pilot scope/)
  const pilot = {
    ...live,
    SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: auth.actors.admin,
    SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: projectId,
    SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: conversationId,
  }
  async function stockSend(base: string, actor?: string) {
    const bearer = actor
      ? await new SignJWT({ role: 'authenticated' })
          .setProtectedHeader({ alg: 'HS256' })
          .setIssuer(issuer)
          .setAudience('authenticated')
          .setSubject(actor)
          .setExpirationTime('5m')
          .sign(Buffer.from(secret))
      : null
    return fetch(`${base}/api/v1/conversations/${conversationId}/research/qualified`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'idempotency-key': key,
        ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
      },
      body: JSON.stringify({ briefDecisionId: decisionId, question: researchQuestion }),
      signal: AbortSignal.timeout(5000),
    })
  }
  const { admin, editor, viewer } = auth.actors
  await withStockServer(env, async (base) => assert.equal((await stockSend(base, admin)).status, 404))
  await withStockServer(pilot, async (base) => {
    assert.equal((await fetch(base + '/ready', { signal: AbortSignal.timeout(5000) })).status, 200)
    assert.equal((await stockSend(base)).status, 401)
    assert.equal((await stockSend(base, admin)).status, 503)
    await approveReview()
    assert.equal((await stockSend(base, editor)).status, 403)
    assert.equal((await stockSend(base, viewer)).status, 403)
    const first = await stockSend(base, admin)
    assert.equal(first.status, 202)
    assert.equal(first.headers.get('cache-control'), 'private, no-store')
    const receipt = parseLocalWorkResearchReceipt(await first.json())
    assert.equal(receipt.message.actorId, admin)
    const replay = await stockSend(base, admin)
    assert.equal(replay.status, 202)
    assert.deepEqual(await replay.json(), receipt)
    await owner.query(
      "SELECT sophia.set_research_grant($1,'disabled',5,40,'web-pilot-v1','approval:fictional-finch')",
      [projectId],
    )
    assert.equal((await stockSend(base, admin)).status, 503)
    assert.deepEqual(await counts(), { tasks: 1, held: 1000000, sends: 0 })
  })
})

it('refuses stock startup after the Research API grant is removed or the login gains worker authority', async () => {
  const live = {
    SOPHIA_API_DATABASE_URL: db.apiUrl,
    SOPHIA_CONVERSATIONS: 'on',
    SUPABASE_JWT_ISSUER: 'http://127.0.0.1:9999/auth/v1',
    SUPABASE_JWT_SECRET: randomBytes(32).toString('base64url'),
    SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH: 'on',
    SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: auth.actors.admin,
    SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: projectId,
    SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: conversationId,
  }
  const start = 'sophia.start_qualified_work_research(uuid,uuid,text,text)'
  await owner.query(`REVOKE EXECUTE ON FUNCTION ${start} FROM sophia_api`)
  await stockRefuses(live, /SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH requires the funded Research catalog and API grants/)
  await owner.query(`GRANT EXECUTE ON FUNCTION ${start} TO sophia_api`)
  assert.match(db.apiRole, /^[a-z0-9_]+$/)
  await owner.query(`GRANT sophia_worker TO ${db.apiRole}`)
  await stockRefuses(live, /Signed Creative Flow requires an API-only database login/)
})

it('admits through the signed Work route, dispatches once and keeps web and fallback reservations unavailable', async () => {
  const unreviewed = await send()
  assert.equal(unreviewed.statusCode, 503)
  assert.deepEqual(await counts(), { tasks: 0, held: null, sends: 0 })
  await approveReview()
  assert.equal((await send('editor')).statusCode, 503)
  assert.equal((await send('viewer')).statusCode, 403)
  const receipts = await Promise.all([send(), send()])
  for (const response of receipts) assert.equal(response.statusCode, 202, response.body)
  const receipt = parseLocalWorkResearchReceipt(receipts[0]?.json<unknown>())
  assert.deepEqual(receipts[0]?.json<unknown>(), receipts[1]?.json<unknown>())
  assert.equal((await send('admin', 'What else does the approved fictional evidence establish?')).statusCode, 409)
  assert.deepEqual(await counts(), { tasks: 1, held: 1000000, sends: 0 })
  const command = await dispatchCreate()
  assert.equal(command.binding.attemptId, receipt.task.attemptId)
  const scope = {
    attemptId: receipt.task.attemptId,
    nativeSessionId: `sophia-${receipt.task.attemptId}`,
  }
  const nativeReceipt = await runtime('receipts', {
    receipts: [
      {
        commandId: command.commandId,
        attemptId: scope.attemptId,
        stage: 'delivered',
        nativeSessionId: scope.nativeSessionId,
        nativeSequence: 1,
        evidenceRefs: [],
        observedAt: new Date().toISOString(),
        reason: null,
      },
    ],
  })
  assert.equal(nativeReceipt.statusCode, 204, nativeReceipt.body)
  const context = await runtime('research/context', scope)
  assert.equal(context.statusCode, 200, context.body)
  assert.match(context.body, /approved fictional example/)
  assert.deepEqual(context.json<{ roster: unknown }>().roster, [])
  const call = { ...scope, callId: 'cf-one', amountUsd: 0.1 }
  const search = await runtime('research/reserve', { ...call, kind: 'search', provider: 'tavily', query: 'fictional' })
  assert.equal(search.statusCode, 403, search.body)
  const fallback = await runtime('research/reserve', { ...call, kind: 'model', provider: 'openai-research' })
  assert.equal(fallback.statusCode, 403, fallback.body)
  const tooLarge = await runtime('research/reserve', { ...call, kind: 'model', provider, amountUsd: 1.01 })
  assert.equal(tooLarge.statusCode, 503)
  const reservation = await runtime('research/reserve', { ...call, kind: 'model', provider })
  assert.equal(reservation.statusCode, 200, reservation.body)
  const { reservationId } = reservation.json<ResearchReservation>()
  const repeated = await runtime('research/reserve', { ...call, kind: 'model', provider })
  assert.deepEqual(repeated.json<unknown>(), reservation.json<unknown>())
  const sendScope = { ...scope, reservationId }
  const settled = { ...sendScope, outcome: 'settled', costUsd: 0.025 }
  assert.equal((await runtime('research/settle', settled)).statusCode, 403)
  const authority = await claimSend(sendScope)
  assert.ok(authority)
  assert.equal(authority.projectId, projectId)
  assert.equal(authority.ownerId, auth.actors.admin)
  assert.equal(authority.payerAccountId, accountId)
  assert.equal(authority.routeId, route)
  assert.equal(authority.boundMicros, 100000)
  assert.equal(await claimSend(sendScope), null)
  const nextCall = { ...call, callId: 'cf-two', kind: 'model', provider }
  const next = await runtime('research/reserve', nextCall)
  assert.equal(next.statusCode, 200, next.body)
  const nextReservation = next.json<ResearchReservation>()
  await owner.query(
    "UPDATE sophia.creative_flow_live_stage_grants SET revoked_at=clock_timestamp() WHERE resource_id=$1 AND stage='research'",
    [resourceId],
  )
  assert.equal((await send()).statusCode, 503)
  assert.equal((await runtime('research/reserve', nextCall)).statusCode, 403)
  const fencedPoll = await runtime('commands?after=0&waitMs=0')
  assert.equal(fencedPoll.statusCode, 200, fencedPoll.body)
  assert.deepEqual(fencedPoll.json<{ commands: [{ command: RuntimeCommand }] }>().commands[0].command.payload, {
    scrubbed: true,
  })

  await assert.rejects(claimSend({ ...scope, reservationId: nextReservation.reservationId }), { code: '42501' })
  const late = await runtime('research/settle', settled)
  assert.equal(late.statusCode, 200, late.body)
  assert.match(late.body, /"settledUsd":0.025/)
  assert.deepEqual(await counts(), { tasks: 1, held: 1000000, sends: 1 })
})

it('fences queued dispatch after the native grant changes and releases the unclaimed promotional exposure', async () => {
  await approveReview()
  assert.equal((await send()).statusCode, 202)
  await owner.query("SELECT sophia.set_research_grant($1,'disabled',5,40,'web-pilot-v1','approval:fictional-finch')", [
    projectId,
  ])
  const outbox = await claimRuntimeOutbox(worker, 'fictional-funded-research', 10, 30)
  const item = outbox.find((row) => row.project_id === projectId && row.destination === 'native.create')
  assert.ok(item?.lease_token)
  const denied = await dispatchRuntimeOutbox(worker, projectId, item.id, item.lease_token)
  assert.equal(denied.result, 'denied', JSON.stringify(denied))
  const poll = await runtime('commands?after=0&waitMs=0')
  assert.equal(poll.statusCode, 200)
  assert.deepEqual(poll.json<{ commands: unknown[] }>().commands, [])
  const { rows } = await owner.query<{ state: string; reason: string }>(
    "SELECT state,reason FROM sophia.creative_flow_operations WHERE project_id=$1 AND stage='research'",
    [projectId],
  )
  assert.deepEqual(rows, [{ state: 'denied', reason: 'research_before_model' }])
  assert.equal((await send()).statusCode, 503)
  assert.deepEqual(await counts(), { tasks: 1, held: 1000000, sends: 0 })
})

it('rejects a qualified Work Research executor whose resource is also a member contribution', async () => {
  await approveReview()
  const executorCurrent = `SELECT sophia.creative_flow_research_executor_current(e) AS current
    FROM sophia.creative_flow_research_executors e WHERE e.resource_id=$1`
  assert.deepEqual((await owner.query(executorCurrent, [resourceId])).rows, [{ current: true }])

  const { connectionId } = await withActor(pool, auth.actors.editor, 'write', async (client) => {
    const contributionAccount = await contributionWrite<{ accountId: string }>(client, 'account_create', randomUUID(), {
      label: 'Fictional member account',
      totalCapUsd: 5,
    })
    return contributionWrite<{ connectionId: string }>(client, 'connection_create', randomUUID(), {
      accountId: contributionAccount.accountId,
      label: 'Fictional member contribution',
      custodianLabel: 'Fictional custodian',
    })
  })
  // Model an inconsistent installation record with the exact ready runtime and role still advertised.
  const marked = await owner.query(
    `INSERT INTO sophia.api_contribution_runtimes(project_id,resource_id,runtime_id,connection_id,credential_revision)
     SELECT project_id,native_resource_id,runtime_id,$2,1 FROM sophia.creative_flow_research_executors WHERE resource_id=$1`,
    [resourceId, connectionId],
  )
  assert.equal(marked.rowCount, 1)
  assert.deepEqual((await owner.query(executorCurrent, [resourceId])).rows, [{ current: false }])
  assert.equal((await send()).statusCode, 503)
  assert.deepEqual(await counts(), { tasks: 0, held: null, sends: 0 })
})
