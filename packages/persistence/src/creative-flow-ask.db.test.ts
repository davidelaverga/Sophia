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

async function budgetWait<T>(start: () => Promise<T>, statement: string, values: readonly unknown[]): Promise<T> {
  const blocker = await store.connect()
  let pending: Promise<T> | undefined
  try {
    await blocker.query('BEGIN')
    await blocker.query('SELECT 1 FROM sophia.creative_flow_budget FOR UPDATE')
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
