import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { after, before, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import type { FastifyInstance } from 'fastify'
import pg from 'pg'
import { parseMissionReceipt } from '@sophia/contracts/validate'
import { createPool, startAddressedConversationInput, withActor } from '@sophia/persistence'
import { createTestDatabase, registerRuntime, seedProject, type TestDatabase } from '@sophia/test-support'
import { syntheticWorkAuth } from '../../scripts/synthetic-work-seed.ts'
import { buildApp } from '../app.ts'
import { liveWorkResearchRoutes } from './live-work-research.ts'

let db: TestDatabase
let app: FastifyInstance
let owner: pg.Pool
let pool: pg.Pool
let auth: Awaited<ReturnType<typeof syntheticWorkAuth>>
let projectId: string
let conversationId: string
let decisionId: string
let evidenceId: string

const accountId = randomUUID()
const resourceId = randomUUID()
const key = randomUUID()
const route = 'research-sol-medium-v1'
const executor = createHash('sha256').update('fictional Finch promotional executor qualification').digest('hex')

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
  evidenceId = entry.sourceId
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

async function readyOrdinaryRuntime() {
  const runtime = await registerRuntime(db.ownerUrl, { projectId, admin: auth.actors.admin })
  const headers = {
    authorization: `Bearer ${runtime.token}`,
    'x-sophia-runtime-unit': runtime.runtimeUnitId,
    'x-sophia-bridge-instance': randomUUID(),
    'x-sophia-bridge-protocol': '1',
  }
  const hello = await app.inject({
    method: 'POST',
    url: '/v1/runtime/hello',
    headers,
    payload: {
      roles: [{ id: 'sophia-research-md-v1', route, presetDigest: `sha256:${executor}` }],
      bundle: '@sophia/dsh-bundle@0.1.0',
      protocolVersion: 1,
      dshVersion: '0.2.0-rc.2',
    },
  })
  assert.equal(hello.statusCode, 200, hello.body)
  const ready = await app.inject({
    method: 'POST',
    url: '/v1/runtime/ready',
    headers,
    payload: { state: 'ready', reason: null, unrecovered: [] },
  })
  assert.equal(ready.statusCode, 204, ready.body)
}

before(async () => {
  db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0197' })
  pool = createPool(db.apiUrl)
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
  await readyOrdinaryRuntime()
})

after(async () => {
  await app?.close()
  await pool?.end()
  await owner?.end()
  await db?.drop()
})

function send(role: 'admin' | 'editor' | 'viewer' = 'admin', briefDecisionId = decisionId) {
  return app.inject({
    method: 'POST',
    url: `/api/v1/conversations/${conversationId}/research/qualified`,
    headers: { authorization: `Bearer ${token(role)}`, 'idempotency-key': key },
    payload: { briefDecisionId, question: 'Where does the approved fictional example allow shore to assign first?' },
  })
}

async function preflight(actorId = auth.actors.admin, change?: (client: pg.PoolClient) => Promise<unknown>) {
  const client = await owner.connect()
  try {
    await client.query('BEGIN')
    await client.query("SELECT set_config('sophia.actor_id',$1,true)", [actorId])
    await change?.(client)
    const { rows } = await client.query<{ reason: string | null }>(
      'SELECT sophia.creative_flow_live_research_preflight($1,$2) AS reason',
      [conversationId, decisionId],
    )
    assert.ok(rows[0])
    return rows[0].reason
  } finally {
    try {
      await client.query('ROLLBACK')
    } finally {
      client.release()
    }
  }
}

async function effects() {
  const { rows } = await owner.query<{
    inputs: number
    task: number
    allowance: number
    outbox: number
    operation: number
    connection: number
  }>(
    `SELECT (SELECT count(*)::int FROM sophia.saved_conversation_inputs WHERE project_id=$1) AS inputs,
       (SELECT count(*)::int FROM sophia.research_tasks WHERE project_id=$1) AS task,
       (SELECT count(*)::int FROM sophia.research_allowances WHERE project_id=$1) AS allowance,
       (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1) AS outbox,
       (SELECT count(*)::int FROM sophia.creative_flow_operations WHERE project_id=$1) AS operation,
       (SELECT count(*)::int FROM sophia.api_connections WHERE account_id=$2) AS connection`,
    [projectId, accountId],
  )
  return rows
}

it('requires a current recipient review, and denies native admission even after a valid model-only quote', async () => {
  const initialEffects = await effects()
  assert.equal(await preflight(), 'review_unavailable')
  const unreviewed = await send()
  assert.equal(unreviewed.statusCode, 503)
  assert.match(unreviewed.body, /"code":"native_capability_unavailable"/)
  const reviewed = await owner.query(
    `INSERT INTO sophia.creative_flow_live_research_reviews(project_id,resource_id,owner_id,brief_decision_id,
       scope_sha256,executor_digest,review_ref)
     VALUES($1,$2,$3,$4,sophia.creative_flow_live_research_scope($1,$4),$5,$6)`,
    [projectId, resourceId, auth.actors.admin, decisionId, executor, randomUUID()],
  )
  assert.equal(reviewed.rowCount, 1)
  assert.equal(await preflight(), null)
  for (const response of await Promise.all([send(), send()])) {
    assert.equal(response.statusCode, 503)
    assert.match(response.body, /No research runtime is bound to the qualified model-only payer/)
    assert.equal(response.headers['cache-control'], 'private, no-store')
  }
  assert.deepEqual(await effects(), initialEffects)
})

it('binds to the signed payer owner and keeps the preflight private', async () => {
  assert.equal(await preflight(auth.actors.editor), 'promotional_payer_unverified')
  assert.equal((await send('editor')).statusCode, 503)
  assert.equal((await send('viewer')).statusCode, 403)
  assert.equal((await send('admin', randomUUID())).statusCode, 503)
  await assert.rejects(
    pool.query('SELECT sophia.creative_flow_live_research_preflight($1,$2)', [conversationId, decisionId]),
    {
      code: '42501',
    },
  )
})

it('denies a spent-down shared cap and blocks attaching the same payer to the native contribution path', async () => {
  const initialEffects = await effects()
  const lowCap = await preflight(auth.actors.admin, (client) =>
    client.query('UPDATE sophia.creative_flow_budget SET limit_micros=500000 WHERE singleton'),
  )
  assert.equal(lowCap, 'shared_limit')
  await assert.rejects(
    owner.query(
      `INSERT INTO sophia.api_connections(owner_id,account_id,label,route_id,model,effort,credential_ref,custodian_label)
       VALUES($1,$2,'Fictional Finch native',$3,'gpt-6.1-sol','medium','OPENAI_RESEARCH_API_KEY','Fictional operator')`,
      [auth.actors.admin, accountId, route],
    ),
    { code: '55000', message: 'Contribution unavailable: creative_flow_payer_isolated' },
  )
  assert.equal(await preflight(), null)
  assert.deepEqual(await effects(), initialEffects)
})

async function awaitProjectLock() {
  const deadline = performance.now() + 3000
  while (performance.now() < deadline) {
    const { rows } = await owner.query<{ waiting: boolean }>(
      `SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock'
       AND query LIKE 'SELECT sophia.start_qualified_work_research%') AS waiting`,
    )
    if (rows[0]?.waiting) return
    await delay(20)
  }
  assert.fail('The signed request did not wait for the project lock')
}

async function revokeBeforeRetryGetsProject() {
  const locker = await owner.connect()
  let retry: ReturnType<typeof send> | undefined
  try {
    await locker.query('BEGIN')
    await locker.query('SELECT id FROM sophia.projects WHERE id=$1 FOR UPDATE', [projectId])
    retry = send()
    await awaitProjectLock()
    await locker.query('UPDATE sophia.source_objects SET eligible=false WHERE (project_id,id)=($1,$2)', [
      projectId,
      evidenceId,
    ])
    await locker.query('COMMIT')
    return await retry
  } finally {
    try {
      await locker.query('ROLLBACK')
    } finally {
      locker.release()
      await retry
    }
  }
}

it('reauthorizes the same signed key after a reviewed source becomes ineligible during the project lock wait', async () => {
  const initialEffects = await effects()
  const response = await send()
  assert.equal(response.statusCode, 503)
  assert.match(response.body, /No research runtime is bound to the qualified model-only payer/)
  const sameKey = await revokeBeforeRetryGetsProject()
  assert.equal(await preflight(), 'brief_unavailable')
  assert.equal(sameKey.statusCode, 503)
  assert.match(sameKey.body, /No research runtime can use the current Work Research approval/)
  assert.doesNotMatch(sameKey.body, /Shore may assign|Fictional Finch evidence/)
  assert.deepEqual(await effects(), initialEffects)
})
