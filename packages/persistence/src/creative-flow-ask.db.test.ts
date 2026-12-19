// Disposable PostgreSQL and a simulated provider. Finch content is the canonical fictional revisionRequest.
// Setting the saved reply to running is fixture setup. This suite never launches the conversation worker.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { afterEach, beforeEach, test } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import type pg from 'pg'
import { DomainError } from '@sophia/domain'
import { createTestDatabase, seedProject, type TestDatabase } from '@sophia/test-support'
import { startConversation } from './conversations.ts'
import {
  CREATIVE_FLOW_OPENAI_ROUTE,
  claimCreativeFlow,
  finishCreativeFlow,
  queueCreativeFlowAsk,
  queueCreativeFlowStageExposure,
  readCreativeFlow,
  readCreativeFlowResource,
  type CreativeFlowAskIntent,
  type CreativeFlowOutcome,
  type CreativeFlowReceipt,
} from './creative-flow-ask.ts'
import {
  claimCreativeFlowLive,
  finishCreativeFlowLive,
  queueCreativeFlowLive,
  readCreativeFlowLive,
  type CreativeFlowLiveIntent,
  type CreativeFlowLiveStage,
} from './creative-flow-live-funding.ts'
import { pgError } from './errors.ts'
import { createPool, withActor, withService } from './tx.ts'

const OWNER_A = 'cf000000-0000-4000-8000-000000000001'
const OWNER_B = 'cf000000-0000-4000-8000-000000000002'
const DRAFT =
  'Revise B1 to B2. Only the chief engineer can submit the vessel explanation. Shore assignment must wait for a non-blank explanation.'
const EXECUTOR = createHash('sha256').update('fictional CF-04C private executor').digest('hex')
const DIGEST = createHash('sha256').update(DRAFT).digest('hex')
const EXPIRY = '2027-01-11T11:24:00Z' // Fictional exact instant, never a claim about a real account.
const futureExpiry = () => new Date(Date.now() + 86_400_000).toISOString()

let db: TestDatabase
let store: pg.Pool
let api: pg.Pool

beforeEach(async () => {
  db = await createTestDatabase()
  store = createPool(db.ownerUrl)
  api = createPool(db.apiUrl)
})
afterEach(async () => {
  await Promise.all([store.end(), api.end()])
  await db.drop()
})

interface ResourceOptions {
  owner?: string
  accountId?: string
  expiry?: string | null
  hasAssurance?: boolean
  fundingLimit?: number
  executor?: string | null
}

async function fixture(options: ResourceOptions = {}) {
  const {
    owner = OWNER_A,
    accountId = randomUUID(),
    expiry = futureExpiry(),
    hasAssurance = true,
    fundingLimit = 150_000_000,
    executor = EXECUTOR,
  } = options
  const other = owner === OWNER_A ? OWNER_B : OWNER_A
  const { projectId } = await seedProject(db.ownerUrl, {
    title: 'MV Example Finch (fictional)',
    admin: owner,
    editors: [other],
  })
  const resourceId = randomUUID()
  const secretRef = randomUUID()
  await store.query(
    `INSERT INTO sophia.api_accounts(id,owner_id,provider,label,total_cap_usd)
       VALUES($1,$2,'openai','Fictional Finch payer',150) ON CONFLICT (id) DO NOTHING`,
    [accountId, owner],
  )
  await store.query(
    `INSERT INTO sophia.creative_flow_resources
       (id,project_id,owner_id,account_id,provider_org,provider_project,secret_ref,qualification_ref,
        no_cash_evidence_ref,expiry_evidence,funding_limit_micros)
       VALUES ($1,$2,$3,$4,'org-'||$4::uuid::text,'proj-'||$2::uuid::text,$5,$6,$7,$8,$9)`,
    [
      resourceId,
      projectId,
      owner,
      accountId,
      secretRef,
      randomUUID(),
      hasAssurance ? randomUUID() : null,
      expiry,
      fundingLimit,
    ],
  )
  await store.query(`SELECT sophia.set_conversation_settings($1,'enabled','Fictional local CF-01')`, [projectId])
  const spec = {
    unit: 'usd',
    routeId: CREATIVE_FLOW_OPENAI_ROUTE,
    credentialRef: `cf-vault:${secretRef}`,
    ownerResourceRef: resourceId,
    approvalRef: 'fictional-cf01',
    expiresAt: futureExpiry(),
    subjects: [owner],
    maxCallsPerReply: 1,
    totalCallCap: 20,
    replyPriceCapMicros: 150_000_000,
    totalPriceCapMicros: 150_000_000,
  }
  const grant = await store.query<{ id: string }>(`SELECT sophia.conversation_new_lineage($1,$2)->>'lineageId' AS id`, [
    projectId,
    spec,
  ])
  const grantLineage = grant.rows[0]?.id
  assert.ok(grantLineage)
  if (executor) {
    await store.query('SELECT sophia.conversation_pin_execution($1,$2)', [
      projectId,
      {
        lineageId: grantLineage,
        routeId: CREATIVE_FLOW_OPENAI_ROUTE,
        execution: 'service',
        approvalRef: 'fictional-cf04c-pin',
        executorArtifactDigest: executor,
      },
    ])
    await store.query(
      `INSERT INTO sophia.creative_flow_private_executors
       (project_id, resource_id, owner_id, lineage_id, grant_revision, artifact_digest) VALUES ($1,$2,$3,$4,1,$5)`,
      [projectId, resourceId, owner, grantLineage, EXECUTOR],
    )
  }
  const selection = {
    scope: 'project',
    resourceId,
    payerAccountId: accountId,
    routeId: CREATIVE_FLOW_OPENAI_ROUTE,
  } as const
  return { owner, other, projectId, secretRef, selection, grantLineage }
}

type Fixture = Awaited<ReturnType<typeof fixture>>

async function savedAsk(f: Fixture): Promise<CreativeFlowAskIntent> {
  const row = await withActor(api, f.owner, 'write', (client) =>
    startConversation(
      client,
      f.projectId,
      randomUUID(),
      { title: 'Finch B2', text: DRAFT, askSophia: true },
      'Fictional owner',
    ),
  )
  assert.ok(row.replyId)
  await store.query(`UPDATE sophia.conversation_replies SET state='running',reason=NULL,settled_at=NULL WHERE id=$1`, [
    row.replyId,
  ])
  return {
    ...f.selection,
    replyId: row.replyId,
    draftDigest: DIGEST,
    grantLineage: f.grantLineage,
    grantRevision: 1,
    modelMicros: 110,
    toolMicros: 0,
  }
}

async function enableBudget(cap = 150_000_000): Promise<void> {
  await store.query('INSERT INTO sophia.creative_flow_budget(limit_micros) VALUES ($1)', [cap])
}

function ask(f: Fixture, key: string, intent: CreativeFlowAskIntent): Promise<CreativeFlowReceipt> {
  return withActor(store, f.owner, 'write', (client) => queueCreativeFlowAsk(client, f.projectId, key, intent))
}

function stage(f: Fixture, key: string, modelMicros: number, toolMicros = 0): Promise<CreativeFlowReceipt> {
  return withActor(store, f.owner, 'write', (client) =>
    queueCreativeFlowStageExposure(client, f.projectId, key, {
      ...f.selection,
      stage: 'prototype',
      modelMicros,
      toolMicros,
    }),
  )
}

function operation(queued: CreativeFlowReceipt): string {
  assert.equal(queued.state, 'queued', queued.reason ?? '')
  assert.ok(queued.operationId)
  return queued.operationId
}

function claim(f: Fixture, id: string, executor: string | null = EXECUTOR) {
  return withService(store, (client) => claimCreativeFlow(client, f.projectId, id, executor ?? undefined))
}

function finish(f: Fixture, id: string, outcome: CreativeFlowOutcome) {
  return withService(store, (client) => finishCreativeFlow(client, f.projectId, id, outcome))
}

async function ledger(intent: CreativeFlowAskIntent) {
  return (
    await store.query<{ state: string; reserved: string; settled: string | null }>(
      `SELECT state,amount_price_micros AS reserved,used_price_micros AS settled
       FROM sophia.conversation_reservations WHERE reply_id=$1`,
      [intent.replyId],
    )
  ).rows
}

async function savedBody(intent: CreativeFlowAskIntent): Promise<string | undefined> {
  const { rows } = await store.query<{ body: string }>(
    `SELECT m.body FROM sophia.conversation_replies q
     JOIN sophia.conversation_messages m ON (m.project_id,m.id)=(q.project_id,q.message_id) WHERE q.id=$1`,
    [intent.replyId],
  )
  return rows[0]?.body
}

test('explicit owner, project, route and payer; the migration installs no budget or app access', async () => {
  const a = await fixture()
  const b = await fixture({ owner: OWNER_B })
  const d = await savedAsk(a)
  assert.equal((await ask(a, 'closed', d)).reason, 'funding_unavailable')
  await enableBudget()
  assert.equal((await ask({ ...a, owner: OWNER_B }, 'other-owner', d)).reason, 'resource_binding_required')
  assert.equal((await ask(b, 'other-project', d)).reason, 'resource_binding_required')
  assert.equal(
    (await ask(a, 'other-payer', { ...d, payerAccountId: b.selection.payerAccountId })).reason,
    'resource_binding_required',
  )
  const badIntent = { ...d, stage: 'ask' }
  for (const patch of [{ scope: 'personal' }, { scope: null }, { routeId: 'conversation-service-luna-high-v1' }]) {
    const { rows } = await withActor(store, a.owner, 'write', (client) =>
      client.query<{ receipt: CreativeFlowReceipt }>('SELECT sophia.queue_creative_flow($1,$2,$3) AS receipt', [
        a.projectId,
        'bad-scope-or-route',
        { ...badIntent, ...patch },
      ]),
    )
    assert.match(rows[0]?.receipt.reason ?? '', /^(project_scope|resource_binding)_required$/)
  }
  const aOp = await ask(a, 'explicit', d)
  const bOp = await ask(b, 'explicit', await savedAsk(b))
  assert.notEqual(operation(aOp), operation(bOp))
  assert.doesNotMatch(JSON.stringify(aOp), new RegExp(a.secretRef))
  const projected = await withActor(store, a.owner, 'read', (c) =>
    readCreativeFlowResource(c, a.projectId, a.selection.resourceId),
  )
  assert.equal(projected?.payerAccountId, a.selection.payerAccountId)
  assert.equal(projected?.ownerId, a.owner)
  assert.doesNotMatch(JSON.stringify(projected), new RegExp(a.secretRef))
  assert.equal(
    await withActor(store, b.owner, 'read', (c) => readCreativeFlowResource(c, a.projectId, a.selection.resourceId)),
    null,
  )
  assert.equal(await withActor(store, OWNER_B, 'read', (c) => readCreativeFlow(c, a.projectId, 'explicit')), null)
  await assert.rejects(
    withActor(api, a.owner, 'read', (c) => readCreativeFlow(c, a.projectId, 'explicit')),
    (error: unknown) =>
      error instanceof DomainError && error.code === 'forbidden' && pgError(error.cause).code === '42501',
  )
  assert.equal(await savedBody(d), DRAFT)
})

test('unknown expiry and absent assurance fail closed, and expiry equality is denied', async () => {
  await enableBudget()
  const unknown = await fixture({ expiry: '2027-01-11' })
  const missing = await fixture({ owner: OWNER_B, hasAssurance: false })
  const elapsed = await fixture({ accountId: unknown.selection.payerAccountId, expiry: '2026-01-11T11:24:00Z' })
  assert.equal((await ask(unknown, 'unknown', await savedAsk(unknown))).reason, 'expiry_unknown')
  assert.equal((await ask(missing, 'no-assurance', await savedAsk(missing))).reason, 'funding_unverified')
  assert.equal((await ask(elapsed, 'elapsed', await savedAsk(elapsed))).reason, 'resource_expired')
  const future = await fixture({ accountId: unknown.selection.payerAccountId, expiry: EXPIRY })
  const { rows } = await store.query<{ before: string | null; exact: string; unknown: string | null }>(
    `SELECT sophia.creative_flow_funding_denial(r,'2027-01-11T11:23:59.999999Z') AS before,
            sophia.creative_flow_funding_denial(r,'2027-01-11T12:24:00+01:00') AS exact,
            sophia.creative_flow_expiry('2027-01-11T11:24:00-00:00') AS unknown
       FROM sophia.creative_flow_resources r WHERE id=$1`,
    [future.selection.resourceId],
  )
  assert.deepEqual(rows[0], { before: null, exact: 'resource_expired', unknown: null })
})

test('revocation before queued send is final for the original key, with the fictional draft retained', async () => {
  await enableBudget()
  const a = await fixture()
  const d = await savedAsk(a)
  const id = operation(await ask(a, 'revoke', d))
  await store.query('UPDATE sophia.creative_flow_resources SET revoked_at=clock_timestamp() WHERE id=$1', [
    a.selection.resourceId,
  ])
  const stopped = await claim(a, id)
  assert.deepEqual(stopped, { operationId: id, state: 'denied', reason: 'resource_revoked', preserveDraft: true })
  assert.deepEqual(await ask(a, 'revoke', d), stopped)
  assert.deepEqual(await claim(a, id), stopped)
  assert.equal((await ask(a, 'new-key', d)).reason, 'reply_already_admitted')
  assert.deepEqual(await ledger(d), [])
  assert.equal(await savedBody(d), DRAFT)
})

test('a different key and project cannot win a concurrent second flight on the same owner payer', async () => {
  await enableBudget()
  const a = await fixture()
  const switched = await fixture({ accountId: a.selection.payerAccountId })
  const [aDraft, switchedDraft] = await Promise.all([savedAsk(a), savedAsk(switched)])
  const decisions = await Promise.all([ask(a, 'one', aDraft), ask(switched, 'two', switchedDraft)])
  const [first, second] = decisions
  assert.ok(first && second)
  const winner = first.state === 'queued' ? a : switched
  const winnerReceipt = first.state === 'queued' ? first : second
  const loser = first.state === 'queued' ? second : first
  assert.equal(loser.reason, 'ask_in_flight')
  const id = operation(winnerReceipt)
  const claims = await Promise.all([claim(winner, id), claim(winner, id)])
  const sends = claims.flatMap((c) => (c.send ? [c.send] : []))
  assert.equal(sends.length, 1)
  assert.equal(sends[0]?.secretRef, winner.secretRef)
  assert.equal(sends[0]?.projectId, winner.projectId)
  assert.equal(sends[0]?.payerAccountId, winner.selection.payerAccountId)
  assert.equal(sends[0]?.model, 'gpt-6-luna')
  assert.deepEqual(await ledger(winner === a ? aDraft : switchedDraft), [
    { state: 'reserved', reserved: '110', settled: null },
  ])
})

async function simulateProvider(f: Fixture, id: string, outcome: CreativeFlowOutcome): Promise<number> {
  const decision = await claim(f, id)
  if (!decision.send) return 0
  assert.equal(decision.send.routeId, CREATIVE_FLOW_OPENAI_ROUTE)
  assert.equal(decision.send.ownerId, f.owner)
  await finish(f, id, outcome)
  return 1
}

test('a refusal survives a new pool and original-key replay without another call or debit', async () => {
  await enableBudget()
  const a = await fixture()
  const d = await savedAsk(a)
  const id = operation(await ask(a, 'refusal', d))
  assert.equal(await simulateProvider(a, id, { state: 'refused', usedMicros: 17 }), 1)
  await store.end()
  store = createPool(db.ownerUrl)
  const read = await withActor(store, a.owner, 'read', (c) => readCreativeFlow(c, a.projectId, 'refusal'))
  assert.equal(read?.state, 'refused')
  assert.deepEqual(await ask(a, 'refusal', d), read)
  assert.equal((await ask(a, 'refusal', { ...d, modelMicros: 111 })).reason, 'key_conflict')
  assert.equal(await simulateProvider(a, id, { state: 'refused', usedMicros: 17 }), 0)
  assert.deepEqual(await finish(a, id, { state: 'refused', usedMicros: 17 }), read)
  assert.equal((await finish(a, id, { state: 'refused', usedMicros: 18 })).reason, 'outcome_conflict')
  assert.deepEqual(await ledger(d), [{ state: 'settled', reserved: '110', settled: '17' }])
  assert.equal(await savedBody(d), DRAFT)
})

test('settled, timed-out, and outstanding stage tools share the cumulative $150 cap across owners', async () => {
  await enableBudget()
  const a = await fixture()
  const b = await fixture({ owner: OWNER_B })
  const bStage = operation(await stage(b, 'prototype', 50_000_000))
  assert.equal((await claim(b, bStage)).send, undefined)
  await finish(b, bStage, { state: 'settled', usedMicros: 49_000_000 })
  const d = { ...(await savedAsk(a)), modelMicros: 70_000_000, toolMicros: 20_000_000 }
  const id = operation(await ask(a, 'timeout', d))
  assert.equal(await simulateProvider(a, id, { state: 'uncertain', usedMicros: null }), 1)
  await store.end()
  store = createPool(db.ownerUrl)
  assert.equal(await simulateProvider(a, id, { state: 'uncertain', usedMicros: null }), 0)
  assert.equal((await ask(a, 'timeout', d)).state, 'uncertain')
  assert.equal((await ask(a, 'no-retry', d)).reason, 'reply_already_admitted')
  assert.deepEqual(await ledger(d), [{ state: 'uncertain', reserved: '90000000', settled: null }])
  const raced = await commitWithWaiter(
    async (client) => {
      await client.query("SELECT set_config('sophia.actor_id',$1,true)", [a.owner])
      operation(
        await queueCreativeFlowStageExposure(client, a.projectId, 'leads-with-tools', {
          ...a.selection,
          stage: 'prototype',
          modelMicros: 7_000_000,
          toolMicros: 1_000_000,
        }),
      )
    },
    () => stage(b, 'one-micro-over-after-wait', 3_000_000, 1),
  )
  assert.equal(raced.reason, 'shared_limit')
  const otherStage = operation(await stage(b, 'exact-limit-with-tools', 2_000_000, 1_000_000))
  assert.equal((await stage(b, 'above-limit-by-one', 1)).reason, 'shared_limit')
  assert.equal((await claim(b, otherStage)).state, 'claimed')
  assert.equal(await savedBody(d), DRAFT)
})

test('the stricter payer, pilot and canonical Ask limits bound an integer exposure', async () => {
  await enableBudget(10_000_000)
  const a = await fixture({ fundingLimit: 3_000_000 })
  const b = await fixture({ owner: OWNER_B })
  await store.query('UPDATE sophia.api_accounts SET total_cap_usd=2 WHERE id=$1', [a.selection.payerAccountId])
  assert.equal((await stage(a, 'one-micro-over-account', 2_000_000, 1)).reason, 'payer_limit')
  assert.equal((await stage(b, 'one-micro-over-pilot', 10_000_000, 1)).reason, 'shared_limit')
  await assert.rejects(stage(b, 'fractional', 10, 0.1), /invalid_amount/)
  const d = await savedAsk(a)
  await store.query('SELECT sophia.conversation_set_grant($1,$2)', [a.projectId, { replyPriceCapMicros: 109 }])
  await store.query(
    `INSERT INTO sophia.creative_flow_private_executors
     SELECT project_id,resource_id,owner_id,lineage_id,2,artifact_digest
     FROM sophia.creative_flow_private_executors WHERE project_id=$1`,
    [a.projectId],
  )
  assert.equal((await ask(a, 'one-over-ask', { ...d, grantRevision: 2 })).reason, 'ask_grant_limit')
  assert.deepEqual(await ledger(d), [])
})

async function waitForBlock(blocker: pg.PoolClient, deadline: Date | null = null) {
  const timeout = AbortSignal.timeout(5_000)
  while (true) {
    await blocker.query('SELECT pg_stat_clear_snapshot()')
    const waiting = await blocker.query<{ blocked: boolean; before_expiry: boolean }>(
      `SELECT ($1::timestamptz IS NULL OR clock_timestamp()<$1) AS before_expiry,
       EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
         AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS blocked`,
      [deadline],
    )
    if (waiting.rows[0]?.blocked) {
      assert.equal(waiting.rows[0].before_expiry, true, 'the request must reach the lock before expiry')
      return
    }
    await delay(15, undefined, { signal: timeout })
  }
}

async function commitWithWaiter<T>(
  inTransaction: (client: pg.PoolClient) => Promise<void>,
  start: () => Promise<T>,
): Promise<T> {
  const blocker = await store.connect()
  let pending: Promise<T> | undefined
  try {
    await blocker.query('BEGIN')
    await inTransaction(blocker)
    pending = start()
    void pending.catch(() => {})
    await waitForBlock(blocker)
    await blocker.query('COMMIT')
  } finally {
    await blocker.query('ROLLBACK')
    blocker.release()
  }
  assert.ok(pending)
  return pending
}

async function budgetWait<T>(
  start: () => Promise<T>,
  statement: string,
  values: readonly unknown[],
  lockStatement = 'SELECT 1 FROM sophia.creative_flow_budget FOR UPDATE',
): Promise<T> {
  const blocker = await store.connect()
  let pending: Promise<T> | undefined
  try {
    await blocker.query('BEGIN')
    await blocker.query(lockStatement)
    const { rows } = await store.query<{ deadline: Date }>(statement, [...values])
    const deadline = rows[0]?.deadline
    assert.ok(deadline)
    pending = start()
    void pending.catch(() => {})
    await waitForBlock(blocker, deadline)
    await blocker.query('SELECT pg_sleep(GREATEST(0,extract(epoch FROM $1::timestamptz-clock_timestamp()))+0.03)', [
      deadline,
    ])
  } finally {
    await blocker.query('ROLLBACK')
    blocker.release()
  }
  assert.ok(pending)
  return pending
}

const expireGrant = `UPDATE sophia.conversation_grants SET expires_at=clock_timestamp()+interval '2 seconds'
 WHERE project_id=$1 AND current RETURNING expires_at AS deadline`

test('private queue refuses an exact grant that expires while blocked on the shared budget', async () => {
  await enableBudget()
  const a = await fixture()
  const d = await savedAsk(a)
  const receipt = await budgetWait(() => ask(a, 'pending-expiry', d), expireGrant, [a.projectId])
  assert.deepEqual(receipt, {
    operationId: null,
    state: 'denied',
    reason: 'ask_grant_unavailable',
    preserveDraft: true,
  })
  assert.equal(await withActor(store, a.owner, 'read', (c) => readCreativeFlow(c, a.projectId, 'pending-expiry')), null)
  assert.deepEqual(await ledger(d), [])
  assert.equal(await savedBody(d), DRAFT)
})

test('private claim crossing grant expiry keeps the original durable denial and no send', async () => {
  await enableBudget()
  const a = await fixture()
  const d = await savedAsk(a)
  const id = operation(await ask(a, 'claim-expiry', d))
  const denied = await budgetWait(() => claim(a, id), expireGrant, [a.projectId])
  assert.deepEqual(denied, { operationId: id, state: 'denied', reason: 'ask_grant_unavailable', preserveDraft: true })
  assert.deepEqual(await claim(a, id), denied)
  assert.deepEqual(await ask(a, 'claim-expiry', d), denied)
  assert.deepEqual(await ledger(d), [])
})

test('an unknown payer fails admission and cannot claim a previously queued operation', async () => {
  await enableBudget()
  const a = await fixture()
  const d = await savedAsk(a)
  const id = operation(await ask(a, 'known-then-unknown', d))
  const denied = await commitWithWaiter(
    async (client) => {
      await client.query("UPDATE sophia.api_accounts SET provenance='unknown',revision=revision+1 WHERE id=$1", [
        a.selection.payerAccountId,
      ])
    },
    () => claim(a, id),
  )
  const second = await savedAsk(a)
  assert.equal((await ask(a, 'unknown-at-queue', second)).reason, 'funding_unverified')
  assert.deepEqual(denied, { operationId: id, state: 'denied', reason: 'funding_unverified', preserveDraft: true })
  assert.deepEqual(await claim(a, id), denied)
  assert.deepEqual(await ledger(d), [])
  assert.deepEqual(await ledger(second), [])
  assert.equal(await savedBody(d), DRAFT)
})

test('an unqualified native or unrelated service executor cannot create a private Ask admission', async () => {
  await enableBudget()
  const a = await fixture({ executor: null })
  const b = await fixture({ owner: OWNER_B, executor: 'a'.repeat(64) })
  for (const f of [a, b]) {
    const d = await savedAsk(f)
    const receipt = await ask(f, 'unrelated-executor', d)
    assert.equal(receipt.reason, 'ask_grant_unavailable')
    assert.equal(receipt.operationId, null)
    assert.deepEqual(await ledger(d), [])
  }
})

test('the private queue binds the caller digest and prevents a direct incumbent reservation', async () => {
  await enableBudget()
  const a = await fixture()
  const d = await savedAsk(a)
  const id = operation(await ask(a, 'private-queue', d))
  await assert.rejects(
    store.query('SELECT sophia.conversation_reserve($1,$2,1,$3)', [
      a.projectId,
      d.replyId,
      {
        routeId: CREATIVE_FLOW_OPENAI_ROUTE,
        credentialRef: `cf-vault:${a.secretRef}`,
        ownerResourceRef: a.selection.resourceId,
        unit: 'usd',
        tokens: 0,
        priceMicros: d.modelMicros,
      },
    ]),
    (error: unknown) => pgError(error).code === '42501',
  )
  const denied = await claim(a, id, 'b'.repeat(64))
  assert.deepEqual(denied, {
    operationId: id,
    state: 'denied',
    reason: 'ask_executor_unavailable',
    preserveDraft: true,
  })
  assert.deepEqual(await claim(a, id), denied)
  assert.equal((await ask(a, 'other-key', d)).reason, 'reply_already_admitted')
  assert.deepEqual(await ledger(d), [])
})

const liveRoutes = {
  ask: CREATIVE_FLOW_OPENAI_ROUTE,
  research: 'finch-research-v1',
  design: 'finch-design-v1',
  prototype: 'finch-prototype-v1',
} satisfies Record<CreativeFlowLiveStage, string>

async function qualifyPromo(f: Fixture, limit = 150_000_000) {
  await store.query(
    `INSERT INTO sophia.creative_flow_live_payer(resource_id,no_cash_evidence_ref,isolation_evidence_ref,
     external_limit_micros,attested_at,assurance_expiry,promotional_expiry)
     SELECT id,no_cash_evidence_ref,$2,$3,clock_timestamp(),$4,$4 FROM sophia.creative_flow_resources WHERE id=$1`,
    [f.selection.resourceId, randomUUID(), limit, futureExpiry()],
  )
}

async function qualifyStage(f: Fixture, phase: CreativeFlowLiveStage, limit = 150_000_000, operationLimit = limit) {
  await store.query(
    `INSERT INTO sophia.creative_flow_live_stage_grants(resource_id,stage,route_id,executor_digest,
     grant_limit_micros,operation_limit_micros,expiry) VALUES($1,$2,$3,$4,$5,$6,$7)`,
    [f.selection.resourceId, phase, liveRoutes[phase], EXECUTOR, limit, operationLimit, futureExpiry()],
  )
}

function liveStage(f: Fixture, phase: Exclude<CreativeFlowLiveStage, 'ask'>, modelMicros: number, toolMicros = 0) {
  return {
    ...f.selection,
    stage: phase,
    routeId: liveRoutes[phase],
    workId: randomUUID(),
    deadline: futureExpiry(),
    modelMicros,
    toolMicros,
  } satisfies CreativeFlowLiveIntent
}

function queueLive(f: Fixture, key: string, intent: CreativeFlowLiveIntent) {
  return withActor(store, f.owner, 'write', (client) => queueCreativeFlowLive(client, f.projectId, key, intent))
}

function claimLive(f: Fixture, id: string, executor = EXECUTOR) {
  return withService(store, (client) => claimCreativeFlowLive(client, f.projectId, id, executor))
}

function finishLive(f: Fixture, id: string, result: CreativeFlowOutcome) {
  return withService(store, (client) => finishCreativeFlowLive(client, f.projectId, id, result))
}

async function committed() {
  const { rows } = await store.query<{ total: string }>('SELECT sophia.creative_flow_committed(NULL) AS total')
  return rows[0]?.total
}

test('live pilot is empty by default and requires exact qualified time, payer and stage evidence', async () => {
  await enableBudget()
  const f = await fixture()
  const quote = liveStage(f, 'research', 120, 25)
  const unqualified = await queueLive(f, 'missing-payer', quote)
  assert.equal(unqualified.reason, 'promotional_payer_unverified')
  assert.equal((await queueLive(f, 'missing-payer', quote)).operationId, unqualified.operationId)
  assert.equal(await committed(), '0')
  await assert.rejects(qualifyStage(f, 'research'), (error: unknown) => pgError(error).code === '23503')
  await assert.rejects(
    store.query(
      `INSERT INTO sophia.creative_flow_live_payer(resource_id,no_cash_evidence_ref,isolation_evidence_ref,
       external_limit_micros,attested_at,assurance_expiry,promotional_expiry)
       SELECT id,no_cash_evidence_ref,$2,1000,clock_timestamp(),$3,'2027-01-11' FROM sophia.creative_flow_resources WHERE id=$1`,
      [f.selection.resourceId, randomUUID(), futureExpiry()],
    ),
    (error: unknown) => pgError(error).code === '23514',
  )
  await qualifyPromo(f)
  assert.equal((await queueLive(f, 'missing-stage', liveStage(f, 'research', 120))).reason, 'live_stage_unavailable')
  await qualifyStage(f, 'research')
  const fresh = liveStage(f, 'research', 120)
  assert.equal((await queueLive(f, 'missing-payer', fresh)).reason, 'key_conflict')
  assert.equal((await queueLive(f, 'different-key', quote)).reason, 'work_already_admitted')
  assert.equal((await queueLive(f, 'unbounded', { ...fresh, deadline: '2027-01-11' })).reason, 'live_binding_required')
  assert.equal(
    (await queueLive(f, 'wrong-route', { ...fresh, routeId: liveRoutes.design })).reason,
    'live_stage_unavailable',
  )
  await assert.rejects(createContributionConnection(f), isolatedPayerRefusal)
  assert.equal(await committed(), '0')
  const privileges = await store.query<{ count: string }>(
    `SELECT count(*) FROM (VALUES ('sophia_api'),('sophia_worker')) r(name)
     CROSS JOIN (VALUES ('sophia.queue_creative_flow_live(uuid,text,jsonb)'),('sophia.read_creative_flow_live(uuid,text)'),
      ('sophia.claim_creative_flow_live(uuid,uuid,text)'),('sophia.finish_creative_flow_live(uuid,uuid,text,bigint)')) p(signature)
     WHERE has_function_privilege(r.name,p.signature,'EXECUTE')`,
  )
  assert.equal(privileges.rows[0]?.count, '0')
})

test('live Ask, Research, Design and Prototype count known use plus full outstanding model and tools up to $150', async () => {
  await enableBudget()
  const f = await fixture()
  await qualifyPromo(f)
  for (const phase of ['ask', 'research', 'design', 'prototype'] as const) await qualifyStage(f, phase)
  const askIntent = {
    ...(await savedAsk(f)),
    stage: 'ask',
    workId: randomUUID(),
    deadline: futureExpiry(),
    modelMicros: 32_000_000,
    toolMicros: 8_000_000,
  } satisfies CreativeFlowLiveIntent
  const askId = operation(await queueLive(f, 'ask-live', askIntent))
  const askSend = (await claimLive(f, askId)).send
  assert.equal(askSend?.stage, 'ask')
  assert.equal(askSend?.routeId, CREATIVE_FLOW_OPENAI_ROUTE)
  assert.equal(askSend?.secretRef, f.secretRef)
  assert.equal(askSend?.boundMicros, 40_000_000)
  assert.deepEqual(await ledger(askIntent), [{ state: 'reserved', reserved: '40000000', settled: null }])
  await finishLive(f, askId, { state: 'settled', usedMicros: 35_000_000 })
  assert.deepEqual(await ledger(askIntent), [{ state: 'settled', reserved: '40000000', settled: '35000000' }])
  assert.equal(await savedBody(askIntent), DRAFT)
  const research = liveStage(f, 'research', 40_000_000, 10_000_000)
  const researchId = operation(await queueLive(f, 'research-live', research))
  assert.equal((await claimLive(f, researchId)).send?.routeId, liveRoutes.research)
  const refused = await finishLive(f, researchId, { state: 'refused', usedMicros: 25_000_000 })
  assert.equal(refused.state, 'refused')
  assert.deepEqual(await finishLive(f, researchId, { state: 'refused', usedMicros: 25_000_000 }), refused)
  assert.equal(
    (await finishLive(f, researchId, { state: 'refused', usedMicros: 25_000_001 })).reason,
    'outcome_conflict',
  )
  assert.deepEqual(await queueLive(f, 'research-live', research), refused)
  assert.equal((await claimLive(f, researchId)).send, undefined)
  assert.equal(await committed(), '60000000')
  const designId = operation(await queueLive(f, 'design-live', liveStage(f, 'design', 69_000_000, 1_000_000)))
  assert.equal((await claimLive(f, designId)).send?.stage, 'design')
  assert.equal(await committed(), '130000000')
  await finishLive(f, designId, { state: 'settled', usedMicros: 60_000_000 })
  const proto = liveStage(f, 'prototype', 20_000_000, 10_000_000)
  assert.equal((await queueLive(f, 'one-over', { ...proto, toolMicros: 10_000_001 })).reason, 'shared_limit')
  const protoId = operation(await queueLive(f, 'exact-cap', proto))
  assert.equal((await claimLive(f, protoId)).send?.toolMicros, 10_000_000)
  assert.equal((await finishLive(f, protoId, { state: 'uncertain', usedMicros: null })).state, 'uncertain')
  assert.equal(await committed(), '150000000')
  assert.equal((await queueLive(f, 'above-after-timeout', liveStage(f, 'research', 1))).reason, 'shared_limit')
  assert.equal((await queueLive(f, 'new-key', proto)).reason, 'work_already_admitted')
})

test('live stage and isolated promotional limits bound cumulative exposure below the pilot limit', async () => {
  await enableBudget()
  const f = await fixture()
  await qualifyPromo(f, 5_000_000)
  await qualifyStage(f, 'design', 4_000_000, 3_000_000)
  await qualifyStage(f, 'research')
  assert.equal((await queueLive(f, 'op-bound', liveStage(f, 'design', 3_000_000, 1))).reason, 'live_operation_limit')
  const first = operation(await queueLive(f, 'first-live', liveStage(f, 'design', 3_000_000)))
  assert.ok((await claimLive(f, first)).send)
  await finishLive(f, first, { state: 'settled', usedMicros: 2_500_000 })
  assert.equal((await queueLive(f, 'grant-bound', liveStage(f, 'design', 1_500_000, 1))).reason, 'live_grant_limit')
  assert.equal((await queueLive(f, 'promo-bound', liveStage(f, 'research', 2_500_000, 1))).reason, 'live_grant_limit')
  assert.equal(await committed(), '2500000')
  operation(await queueLive(f, 'exact-promo', liveStage(f, 'research', 2_500_000)))
  assert.equal(await committed(), '5000000')
})

test('live cross-stage single flight and original key survive competing claims and a fresh pool', async () => {
  await enableBudget()
  const f = await fixture()
  await qualifyPromo(f)
  await qualifyStage(f, 'research')
  await qualifyStage(f, 'prototype')
  const requests = [liveStage(f, 'research', 800, 230), liveStage(f, 'prototype', 900)] as const
  const decision = await Promise.all(requests.map((intent) => queueLive(f, intent.stage, intent)))
  const index = decision.findIndex((value) => value.state === 'queued')
  const winner = decision[index]
  const original = requests[index]
  assert.ok(winner && original)
  assert.equal(decision[1 - index]?.reason, 'live_in_flight')
  const id = operation(winner)
  const claims = await Promise.all([claimLive(f, id), claimLive(f, id)])
  assert.equal(claims.filter(({ send }) => send !== undefined).length, 1)
  assert.equal(claims.find(({ send }) => send !== undefined)?.send?.workId, original.workId)
  await store.end()
  store = createPool(db.ownerUrl)
  assert.equal((await claimLive(f, id)).send, undefined)
  assert.equal((await queueLive(f, original.stage, original)).state, 'claimed')
  assert.equal((await queueLive(f, 'rotated-key', original)).reason, 'work_already_admitted')
  await finishLive(f, id, { state: 'uncertain', usedMicros: null })
  assert.equal((await claimLive(f, id)).send, undefined)
  assert.equal((await queueLive(f, original.stage, original)).state, 'uncertain')
  assert.equal(
    (await withActor(store, f.owner, 'read', (c) => readCreativeFlowLive(c, f.projectId, original.stage)))?.state,
    'uncertain',
  )
  assert.equal(
    await withActor(store, f.other, 'read', (c) => readCreativeFlowLive(c, f.projectId, original.stage)),
    null,
  )
  assert.equal((await queueLive(f, original.stage, { ...original, toolMicros: 1 })).reason, 'key_conflict')
  assert.equal((await queueLive(f, 'alternate-stage', liveStage(f, 'research', 1))).reason, 'live_in_flight')
  assert.equal((await finishLive(f, id, { state: 'settled', usedMicros: 0 })).reason, 'outcome_conflict')
  assert.equal(await committed(), String(original.modelMicros + original.toolMicros))
})

test('live Ask deadline after a shared-budget wait rolls back the private reply reservation and retains the draft', async () => {
  await enableBudget()
  const f = await fixture()
  await qualifyPromo(f)
  await qualifyStage(f, 'ask')
  const intent = {
    ...(await savedAsk(f)),
    stage: 'ask',
    workId: randomUUID(),
    deadline: new Date(Date.now() + 1800).toISOString(),
  } satisfies CreativeFlowLiveIntent
  const id = operation(await queueLive(f, 'near-deadline', intent))
  const denied = await budgetWait(() => claimLive(f, id), 'SELECT $1::timestamptz AS deadline', [intent.deadline])
  assert.equal(denied.reason, 'live_deadline_elapsed')
  assert.equal(denied.send, undefined)
  assert.deepEqual(await queueLive(f, 'near-deadline', intent), denied)
  assert.deepEqual(await ledger(intent), [])
  assert.equal(await committed(), '0')
  assert.equal(await savedBody(intent), DRAFT)
})

test('live claims fence a wrong executor and revoked terms without making the original work reusable', async () => {
  await enableBudget()
  const f = await fixture()
  const old = operation(await stage(f, 'legacy', 200))
  assert.equal((await claimLive(f, old)).reason, 'operation_unavailable')
  assert.equal((await claim(f, old)).state, 'claimed')
  await assert.rejects(qualifyPromo(f), (error: unknown) => pgError(error).code === '55000')
  const legacyOutcome = await finish(f, old, { state: 'refused', usedMicros: 0 })
  await qualifyPromo(f)
  await qualifyStage(f, 'research')
  await qualifyStage(f, 'ask')
  assert.deepEqual(await stage(f, 'legacy', 200), legacyOutcome)
  const research = liveStage(f, 'research', 120, 25)
  const id = operation(await queueLive(f, 'wrong-executor', research))
  const denied = await claimLive(f, id, '0'.repeat(64))
  assert.equal(denied.reason, 'live_executor_unavailable')
  assert.equal(denied.send, undefined)
  assert.deepEqual(await claimLive(f, id), denied)
  assert.equal((await queueLive(f, 'replacement-key', research)).reason, 'work_already_admitted')
  const askIntent = {
    ...(await savedAsk(f)),
    stage: 'ask',
    workId: randomUUID(),
    deadline: futureExpiry(),
  } satisfies CreativeFlowLiveIntent
  const askId = operation(await queueLive(f, 'revoke-stage', askIntent))
  await store.query(
    "UPDATE sophia.creative_flow_live_stage_grants SET revoked_at=clock_timestamp() WHERE resource_id=$1 AND stage='ask'",
    [f.selection.resourceId],
  )
  const revoked = await claimLive(f, askId)
  assert.equal(revoked.reason, 'live_stage_unavailable')
  assert.equal(revoked.send, undefined)
  assert.deepEqual(await ledger(askIntent), [])
  assert.deepEqual(await queueLive(f, 'revoke-stage', askIntent), revoked)
  assert.equal(await committed(), '0')
})

const isolatedPayerRefusal = (error: unknown) =>
  error instanceof DomainError &&
  error.code === 'contribution_unavailable' &&
  pgError(error.cause).code === '55000' &&
  error.message === 'Contribution unavailable: creative_flow_payer_isolated'

function draftContribution(client: pg.PoolClient, f: Fixture) {
  return client.query<{ state: string }>(
    "SELECT sophia.api_connection_create($1,'Fictional competing route','fixture')->>'state' AS state",
    [f.selection.payerAccountId],
  )
}

function createContributionConnection(f: Fixture) {
  return withActor(api, f.owner, 'write', (client) => draftContribution(client, f))
}

test('live claim and contribution creation serialize, including through revocation and outstanding work', async () => {
  await enableBudget()
  const f = await fixture()
  await qualifyPromo(f)
  await qualifyStage(f, 'design')
  const id = operation(await queueLive(f, 'live', liveStage(f, 'design', 700, 33)))
  const blocked = await commitWithWaiter(
    async (client) => assert.ok((await claimCreativeFlowLive(client, f.projectId, id, EXECUTOR)).send),
    () =>
      createContributionConnection(f).then(
        () => null,
        (error: unknown) => error,
      ),
  )
  assert.ok(isolatedPayerRefusal(blocked))
  await store.query('UPDATE sophia.creative_flow_live_payer SET revoked_at=clock_timestamp()')
  await assert.rejects(createContributionConnection(f), isolatedPayerRefusal)
  await finishLive(f, id, { state: 'refused', usedMicros: 0 })
  assert.equal((await createContributionConnection(f)).rows[0]?.state, 'draft')
  assert.equal((await queueLive(f, 'new-live', liveStage(f, 'design', 120))).reason, 'promotional_payer_unverified')
})

for (const commitConnection of [true, false]) {
  test(`payer enrollment observes a competing connection transaction on ${commitConnection ? 'commit' : 'rollback'}`, async () => {
    const f = await fixture()
    const blocker = await store.connect()
    let enrolled: Promise<unknown> | undefined
    try {
      await blocker.query('BEGIN')
      await blocker.query("SELECT set_config('sophia.actor_id',$1,true)", [f.owner])
      assert.equal((await draftContribution(blocker, f)).rows[0]?.state, 'draft')
      enrolled = qualifyPromo(f).then(
        () => null,
        (error: unknown) => error,
      )
      await waitForBlock(blocker)
      if (commitConnection) await blocker.query('COMMIT')
    } finally {
      await blocker.query('ROLLBACK')
      blocker.release()
    }
    const result = await enrolled
    if (commitConnection) {
      assert.equal(pgError(result).code, '55000')
      assert.equal(pgError(result).message, 'Creative Flow payer already has a connection or outstanding work')
    } else {
      assert.equal(result, null)
      await assert.rejects(createContributionConnection(f), isolatedPayerRefusal)
    }
  })
}

test('legacy wrappers cannot claim or finish a live row and no legacy send can run during live uncertainty', async () => {
  await enableBudget()
  const f = await fixture()
  const otherPayer = await fixture({ owner: OWNER_B })
  await qualifyPromo(f)
  await qualifyStage(f, 'ask')
  const draft = await savedAsk(f)
  const intent = {
    ...draft,
    stage: 'ask',
    workId: randomUUID(),
    deadline: futureExpiry(),
  } satisfies CreativeFlowLiveIntent

  const liveId = operation(await queueLive(f, 'live-ask', intent))
  const legacyDraft = await savedAsk(f)
  assert.equal((await ask(f, 'legacy-same-payer', legacyDraft)).reason, 'promotional_payer_unverified')
  assert.equal((await claim(f, liveId)).reason, 'operation_unavailable')
  assert.equal((await claim(f, liveId, null)).reason, 'operation_unavailable')
  assert.deepEqual(await ledger(draft), [])
  assert.ok((await claimLive(f, liveId)).send)
  assert.equal((await finish(f, liveId, { state: 'refused', usedMicros: 0 })).reason, 'operation_unavailable')
  assert.equal((await ledger(draft))[0]?.state, 'reserved')
  await finishLive(f, liveId, { state: 'uncertain', usedMicros: null })
  await store.query('UPDATE sophia.creative_flow_live_payer SET revoked_at=clock_timestamp()')
  await assert.rejects(createContributionConnection(f), isolatedPayerRefusal)
  assert.equal((await ask(f, 'legacy-after-revoke', legacyDraft)).reason, 'promotional_payer_unverified')
  const secondId = operation(await stage(otherPayer, 'other-payer', 100))
  assert.equal((await claim(otherPayer, secondId)).reason, 'live_in_flight')
  assert.equal((await claimLive(otherPayer, secondId)).reason, 'operation_unavailable')
  assert.equal(await savedBody(draft), DRAFT)
})

test('live Ask denies without exposure when the canonical grant expires during the final stage-lock wait', async () => {
  await enableBudget()
  const f = await fixture()
  await qualifyPromo(f)
  await qualifyStage(f, 'ask')
  const draft = await savedAsk(f)
  const intent = {
    ...draft,
    stage: 'ask',
    workId: randomUUID(),
    deadline: futureExpiry(),
  } satisfies CreativeFlowLiveIntent
  const receipt = await budgetWait(
    () => queueLive(f, 'live-ask', intent),
    expireGrant,
    [f.projectId],
    'SELECT 1 FROM sophia.creative_flow_live_stage_grants FOR UPDATE',
  )
  assert.equal(receipt.state, 'denied')
  assert.equal(receipt.reason, 'ask_grant_unavailable')
  assert.deepEqual(await queueLive(f, 'live-ask', intent), receipt)
  assert.deepEqual(await ledger(draft), [])
  assert.equal(await committed(), '0')
  assert.equal(await savedBody(draft), DRAFT)
})
