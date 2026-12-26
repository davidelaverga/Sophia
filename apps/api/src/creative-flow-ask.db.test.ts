// Signed saved Work requests, actual assembly and runtime accounting, and a deterministic loopback-only fake stream.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, describe, it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import pg, { type PoolClient } from 'pg'
import { parseConversationMessageSent, parseCreativeFlowResourceView } from '@sophia/contracts/validate'
import {
  ANSWER,
  BOUND,
  QUESTION,
  USED,
  installSimulatedWorkFixture,
  loadSimulatedReplyRuntime,
  qualifySimulatedWorkFixture,
} from './creative-flow-ask.fixture.ts'
import {
  CREATIVE_FLOW_PATH,
  EDITOR,
  FINCH,
  OTHER,
  OWNER,
  bindings,
  signedFinchToken,
} from './creative-flow-resource-fixture.ts'

type Fixture = Awaited<ReturnType<typeof installSimulatedWorkFixture>>
const STRANGE_CANARY = /CANARY|cf-sim:|secretRef|credentialRef/
const HEAD = 'x-sophia-simulation-selection'

const header = (binding: string, revision: string, project = FINCH) => `"${project}/${binding}/${revision}"`

async function select(fixture: Fixture, resourceId: string = bindings.first, action: 'connect' | 'revoke' = 'connect') {
  const headers = { authorization: `Bearer ${fixture.token}` }
  const read = await fixture.app.inject({ method: 'GET', url: CREATIVE_FLOW_PATH, headers })
  const { selectionRevision } = parseCreativeFlowResourceView(read.json<unknown>())
  const response = await fixture.app.inject({
    method: 'PUT',
    url: CREATIVE_FLOW_PATH,
    headers,
    payload: { resourceId, selectionRevision, action },
  })
  assert.equal(response.statusCode, 200, response.body)
  return parseCreativeFlowResourceView(response.json<unknown>()).selectionRevision
}

interface Send {
  selection?: string
  key?: string
  text?: string
  actorToken?: string
  stock?: boolean
}
function send(fixture: Fixture, request: Send = {}) {
  const { selection, key = randomUUID(), text = QUESTION, actorToken = fixture.token, stock = false } = request
  const app = stock ? fixture.off : fixture.app
  return app.inject({
    method: 'POST',
    url: `/api/v1/conversations/${fixture.conversationId}/messages`,
    headers: {
      authorization: `Bearer ${actorToken}`,
      'idempotency-key': key,
      ...(selection && { [HEAD]: selection }),
    },
    payload: { text, askSophia: true },
  })
}

interface Meter {
  state: string
  answer: string | null
  reservation: string | null
  amount: string | null
  used: string | null
  operation: string
}

async function meter(fixture: Fixture, replyId: string): Promise<Meter> {
  const { rows } = await fixture.owner.query<Meter>(
    `
    SELECT q.state,m.body AS answer,v.state AS reservation,v.amount_price_micros::text AS amount,
       v.used_price_micros::text AS used,o.state AS operation
    FROM sophia.conversation_replies q
    JOIN sophia.creative_flow_operations o ON (o.project_id,o.reply_id)=(q.project_id,q.id)
    LEFT JOIN sophia.conversation_messages m ON (m.project_id,m.id)=(q.project_id,q.answer_id)
    LEFT JOIN sophia.conversation_reservations v ON (v.project_id,v.reply_id)=(q.project_id,q.id)
    WHERE q.id=$1`,
    [replyId],
  )
  assert.equal(rows.length, 1)
  const row = rows[0]
  assert.ok(row)
  return row
}

async function settled(fixture: Fixture, replyId: string): Promise<Meter> {
  const deadline = performance.now() + 15_000
  while (performance.now() < deadline) {
    const result = await meter(fixture, replyId)
    if (['answered', 'failed', 'blocked', 'cancelled'].includes(result.state)) return result
    await delay(50)
  }
  const { rows } = await fixture.owner.query(
    'SELECT state,outcome_reason FROM sophia.outbox WHERE conversation_reply_id=$1',
    [replyId],
  )
  return assert.fail(
    JSON.stringify({ meter: await meter(fixture, replyId), outbox: rows, diagnostics: fixture.diagnostics.slice(-10) }),
  )
}

function replyIdOf(response: Awaited<ReturnType<typeof send>>) {
  assert.equal(response.statusCode, 202, response.body)
  const receipt = parseConversationMessageSent(response.json<unknown>())
  assert.equal(receipt.sophia, 'asked')
  assert.ok(receipt.reply)
  return receipt.reply.id
}

describe('CF-04 explicit saved Work simulator', () => {
  let fixture: Fixture
  let selected: string
  before(async () => {
    fixture = await installSimulatedWorkFixture()
  })
  after(async () => fixture?.close())

  it('refuses missing, wrong-project, unsupported and other-owner Ask without writing the draft', async () => {
    assert.equal((await send(fixture)).statusCode, 409)
    assert.equal((await send(fixture, { selection: header(bindings.first, '1:0') })).statusCode, 409)
    selected = await select(fixture)
    assert.equal((await send(fixture, { selection: header(bindings.first, selected), stock: true })).statusCode, 409)
    assert.equal((await send(fixture, { selection: header(bindings.first, selected, OTHER) })).statusCode, 403)
    assert.equal(
      (await send(fixture, { selection: header(bindings.first, selected), actorToken: await signedFinchToken(EDITOR) }))
        .statusCode,
      409,
    )
    assert.equal((await send(fixture, { selection: header(bindings.second, selected) })).statusCode, 409)
    assert.equal((await send(fixture, { selection: header(bindings.first, '1:0') })).statusCode, 409)
    const { rows } = await fixture.owner.query('SELECT id FROM sophia.conversation_messages WHERE body=$1', [QUESTION])
    assert.equal(rows.length, 0)
    assert.equal(fixture.traces.length, 0)
  })

  it('publishes the one answer, recovers the original key, and settles only one bounded call', async () => {
    const key = randomUUID()
    const selection = header(bindings.first, selected)
    const pair = await Promise.all([send(fixture, { key, selection }), send(fixture, { key, selection })])
    const [first, duplicate] = pair
    const replyId = replyIdOf(first)
    assert.equal(replyIdOf(duplicate), replyId)
    assert.deepEqual(await settled(fixture, replyId), {
      state: 'answered',
      answer: ANSWER,
      reservation: 'settled',
      amount: String(BOUND),
      used: String(USED),
      operation: 'settled',
    })
    const replay = await send(fixture, { key, selection })
    assert.equal(replyIdOf(replay), replyId)
    assert.doesNotMatch(replay.body, STRANGE_CANARY)
    assert.equal((await send(fixture, { key, selection, text: 'Different words?' })).statusCode, 409)
    assert.deepEqual(fixture.traces, [{ canary: false, question: true, noTools: true }])
  })

  it('rejects a spent cap before posting and records one settled known synthetic failure', async () => {
    const selection = header(bindings.first, selected)
    await fixture.owner.query('UPDATE sophia.creative_flow_budget SET limit_micros=$1', [BOUND])
    const refused = await send(fixture, { selection, text: 'This over-cap draft stays local.' })
    assert.equal(refused.statusCode, 409)
    assert.equal(fixture.traces.length, 1)
    await fixture.owner.query('UPDATE sophia.creative_flow_budget SET limit_micros=150000')
    fixture.setOutcome('known_failure')
    const replyId = replyIdOf(await send(fixture, { selection }))
    const result = await settled(fixture, replyId)
    assert.equal(result.answer, null)
    assert.notEqual(result.state, 'answered')
    assert.deepEqual(
      [result.reservation, result.amount, result.used, result.operation],
      ['settled', String(BOUND), String(USED), 'settled'],
    )
  })

  it('retains the single uncertain reservation and refuses another attempt on that payer', async () => {
    fixture.setOutcome('uncertain')
    const key = randomUUID()
    const selection = header(bindings.first, selected)
    const replyId = replyIdOf(await send(fixture, { selection, key }))
    const result = await settled(fixture, replyId)
    assert.equal(result.answer, null)
    assert.deepEqual(
      [result.reservation, result.amount, result.used, result.operation],
      ['uncertain', String(BOUND), null, 'uncertain'],
    )
    assert.equal(replyIdOf(await send(fixture, { selection, key })), replyId)
    assert.equal((await send(fixture, { selection })).statusCode, 409)
    assert.equal(fixture.traces.length, 3)
  })

  it('denies a switched or revoked binding and rechecks expiry and simulation evidence at send', async () => {
    const switched = await select(fixture, bindings.second)
    assert.equal((await send(fixture, { selection: header(bindings.first, selected) })).statusCode, 409)
    assert.equal((await send(fixture, { selection: header(bindings.second, switched) })).statusCode, 409)
    await select(fixture, bindings.second, 'revoke')
    assert.equal((await send(fixture, { selection: header(bindings.second, switched) })).statusCode, 409)
    for (const id of [bindings.expired, bindings.unknown]) {
      // Only the selection is seeded to exercise stale operator evidence. Replies still require the real HTTP writer.
      const { rows } = await fixture.owner.query<{ revision: string }>(
        `
        UPDATE sophia.creative_flow_resource_selections SET resource_id=$1,revision=revision+1
        WHERE project_id=$2 RETURNING membership_revision::text||':'||revision::text AS revision`,
        [id, FINCH],
      )
      const current = rows[0]?.revision
      assert.ok(current)
      assert.equal((await send(fixture, { selection: header(id, current) })).statusCode, 409)
    }
    assert.equal(fixture.traces.length, 3)
  })
})

it('fences a selected binding switched after the real post and before the incumbent reserve', async () => {
  const fixture = await installSimulatedWorkFixture({ dispatch: false, includeKnowledge: true })
  try {
    const revision = await select(fixture)
    const replyId = replyIdOf(await send(fixture, { selection: header(bindings.first, revision) }))
    await select(fixture, bindings.second)
    fixture.dispatch()
    const denied = await settled(fixture, replyId)
    assert.deepEqual([denied.answer, denied.reservation, denied.operation], [null, null, 'denied'])
    assert.equal(fixture.traces.length, 0)
  } finally {
    await fixture.close()
  }
})

interface ExpiryWaitLocks {
  hold?: (client: PoolClient) => Promise<unknown>
  waiterPid?: number
}

async function throughExpiryWait<T>(
  fixture: Fixture,
  setExpiry: () => Promise<string>,
  start: () => Promise<T>,
  { hold, waiterPid }: ExpiryWaitLocks = {},
) {
  const blocker = await fixture.owner.connect()
  let pending: Promise<T> | undefined
  try {
    await blocker.query('BEGIN')
    if (hold) await hold(blocker)
    else {
      const budget = await blocker.query('SELECT 1 FROM sophia.creative_flow_budget WHERE singleton FOR UPDATE')
      assert.equal(budget.rowCount, 1)
    }
    const expiry = await setExpiry()
    pending = start()
    const completion: { early?: { cause?: unknown } } = {}
    void pending.then(
      () => {
        completion.early = {}
      },
      (cause: unknown) => {
        completion.early = { cause }
      },
    )
    const timeout = AbortSignal.timeout(5_000)
    while (true) {
      const status = await observeExpiryWait(blocker, expiry, waiterPid)
      if (completion.early) throw new Error('The request ended before the expected lock wait', completion.early)
      assert.equal(status?.before_expiry, true, 'the request must reach the lock before expiry')
      if (status.blocked) break
      await delay(15, undefined, { signal: timeout })
    }
    await blocker.query('SELECT pg_sleep(GREATEST(0,extract(epoch FROM $1::timestamptz-clock_timestamp()))+0.03)', [
      expiry,
    ])
    assert.deepEqual(await observeExpiryWait(blocker, expiry, waiterPid), { blocked: true, before_expiry: false })
  } finally {
    try {
      await blocker.query('ROLLBACK')
    } finally {
      blocker.release()
    }
  }
  assert.ok(pending)
  return pending
}

async function observeExpiryWait(client: PoolClient, expiry: string, waiterPid?: number) {
  await client.query('SELECT pg_stat_clear_snapshot()')
  const { rows } = await client.query<{ blocked: boolean; before_expiry: boolean }>(
    `SELECT clock_timestamp()<$1::timestamptz AS before_expiry,
      EXISTS(SELECT 1 FROM pg_stat_activity WHERE datname=current_database()
        AND ($2::integer IS NULL OR pid=$2) AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS blocked`,
    [expiry, waiterPid ?? null],
  )
  return rows[0]
}

async function expireGrant(fixture: Fixture): Promise<string> {
  const { rows } = await fixture.owner.query<{ expires_at: string }>(
    `UPDATE sophia.conversation_grants SET expires_at=clock_timestamp()+interval '2 seconds'
     WHERE project_id=$1 AND current RETURNING expires_at::text AS expires_at`,
    [FINCH],
  )
  const expiry = rows[0]?.expires_at
  assert.ok(expiry)
  return expiry
}

async function seedExpiringResource(fixture: Fixture, id: string, seconds = 3): Promise<string> {
  const { rows } = await fixture.owner.query<{ expires_at: string }>(
    `INSERT INTO sophia.creative_flow_resources (id,project_id,owner_id,account_id,provider_org,provider_project,
       secret_ref,qualification_ref,no_cash_evidence_ref,expiry_evidence,funding_limit_micros)
     SELECT $1,r.project_id,r.owner_id,r.account_id,r.provider_org,'proj_finch_budget_wait',
       gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),
       to_char((clock_timestamp()+make_interval(secs => $3)) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
       r.funding_limit_micros
     FROM sophia.creative_flow_resources r WHERE r.id=$2
     RETURNING expiry_evidence AS expires_at`,
    [id, bindings.first, seconds],
  )
  await fixture.owner.query('INSERT INTO sophia.creative_flow_simulated_resources(resource_id) VALUES ($1)', [id])
  const expiry = rows[0]?.expires_at
  assert.ok(expiry)
  return expiry
}

async function assertNoAdmission(fixture: Fixture) {
  const { rows } = await fixture.owner.query<{ posts: number; operations: number; reserves: number }>(
    `SELECT (SELECT count(*)::int FROM sophia.conversation_messages WHERE body=$1) AS posts,
       (SELECT count(*)::int FROM sophia.creative_flow_operations) AS operations,
       (SELECT count(*)::int FROM sophia.conversation_reservations) AS reserves`,
    [QUESTION],
  )
  assert.deepEqual(rows[0], { posts: 0, operations: 0, reserves: 0 })
  assert.equal(fixture.traces.length, 0)
}

it('does not save or queue a signed ordinary Ask when the grant expires during the budget wait', async () => {
  const fixture = await installSimulatedWorkFixture({ dispatch: false, includeKnowledge: true })
  try {
    const selection = header(bindings.first, await select(fixture))
    const result = await throughExpiryWait(
      fixture,
      () => expireGrant(fixture),
      () => send(fixture, { selection }),
    )
    assert.equal(result.statusCode, 409, result.body)
    await assertNoAdmission(fixture)
  } finally {
    await fixture.close()
  }
})

it('does not save or queue a signed ordinary Ask when only the resource expires during the wait', async () => {
  const fixture = await installSimulatedWorkFixture({ dispatch: false, includeKnowledge: true })
  try {
    const resourceId = randomUUID()
    await qualifySimulatedWorkFixture(fixture.owner, {
      projectId: FINCH,
      actorId: OWNER,
      resourceId,
      totalCallCap: 4,
      includeKnowledge: true,
    })
    let selection: string
    const result = await throughExpiryWait(
      fixture,
      async () => {
        const expiry = await seedExpiringResource(fixture, resourceId)
        selection = header(resourceId, await select(fixture, resourceId))
        return expiry
      },
      () => send(fixture, { selection }),
    )
    assert.equal(result.statusCode, 409, result.body)
    await assertNoAdmission(fixture)
  } finally {
    await fixture.close()
  }
})

async function stageSimulationReservation(fixture: Fixture, resourceId: string) {
  const selection = header(resourceId, await select(fixture, resourceId))
  const replyId = replyIdOf(await send(fixture, { selection }))
  // Stage only the runtime lifecycle state to isolate the incumbent reservation boundary.
  await fixture.owner.query("UPDATE sophia.conversation_replies SET state='running' WHERE id=$1", [replyId])
  return replyId
}

function reserveSimulation(client: pg.Client, replyId: string, resourceId: string) {
  return client.query('SELECT sophia.conversation_reserve($1,$2,1,$3)', [
    FINCH,
    replyId,
    {
      routeId: 'creative-flow-simulated-ask-v1',
      credentialRef: `cf-sim:${resourceId}`,
      ownerResourceRef: resourceId,
      tokens: 0,
      priceMicros: BOUND,
      unit: 'usd',
    },
  ])
}

for (const authority of ['grant', 'resource'] as const) {
  it(`does not create a reservation or claim after the simulator waits past ${authority} expiry`, async () => {
    // The test drives the reservation directly. An idle poll may take a project lock
    // and cause a NOWAIT refusal before the reservation reaches the budget lock.
    const fixture = await installSimulatedWorkFixture({
      dispatch: false,
      includeKnowledge: true,
      manualExecution: true,
    })
    try {
      // A separate connection leaves the fixture pool free to hold the budget and arm the expiry.
      const requester = new pg.Client({ connectionString: fixture.ownerUrl })
      try {
        await requester.connect()
        const {
          rows: [backend],
        } = await requester.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
        assert.ok(backend)
        const resourceId = authority === 'resource' ? randomUUID() : bindings.first
        let resourceExpiry: string | null = null
        if (authority === 'resource') {
          await qualifySimulatedWorkFixture(fixture.owner, {
            projectId: FINCH,
            actorId: OWNER,
            resourceId,
            totalCallCap: 4,
            includeKnowledge: true,
          })
          resourceExpiry = await seedExpiringResource(fixture, resourceId)
        }
        const replyId = await stageSimulationReservation(fixture, resourceId)
        await assert.rejects(
          throughExpiryWait(
            fixture,
            () => (resourceExpiry ? Promise.resolve(resourceExpiry) : expireGrant(fixture)),
            () => reserveSimulation(requester, replyId, resourceId),
            { waiterPid: backend.pid },
          ),
          {
            code: '40001',
            message: 'The simulated Ask authority is unavailable',
          },
        )
        assert.deepEqual(await meter(fixture, replyId), {
          state: 'running',
          answer: null,
          operation: 'queued',
          reservation: null,
          amount: null,
          used: null,
        })
        const { rows } = await fixture.owner.query(
          `SELECT g.reserved_calls::text, g.reserved_price_micros::text,
            (SELECT count(*)::int FROM sophia.conversation_reply_allowances
             WHERE (project_id,reply_id)=($1,$2)) AS allowances
           FROM sophia.conversation_grants g WHERE g.project_id=$1 AND g.current`,
          [FINCH, replyId],
        )
        assert.deepEqual(rows, [{ reserved_calls: '0', reserved_price_micros: '0', allowances: 0 }])
        assert.equal(fixture.traces.length, 0)
      } finally {
        await requester.end()
      }
    } finally {
      await fixture.close()
    }
  })
}

it('claims and reserves a signed simulated Ask with current authority at the same reservation seam', async () => {
  const fixture = await installSimulatedWorkFixture({ dispatch: false, includeKnowledge: true, manualExecution: true })
  try {
    const replyId = await stageSimulationReservation(fixture, bindings.first)
    const requester = new pg.Client({ connectionString: fixture.ownerUrl })
    try {
      await requester.connect()
      await reserveSimulation(requester, replyId, bindings.first)
    } finally {
      await requester.end()
    }
    const row = await meter(fixture, replyId)
    assert.deepEqual([row.operation, row.reservation, row.amount], ['claimed', 'reserved', String(BOUND)])
    assert.equal(fixture.traces.length, 0)
  } finally {
    await fixture.close()
  }
})

it('fences unknown current payer evidence before a queued signed Work send can dispatch', async () => {
  const fixture = await installSimulatedWorkFixture({ dispatch: false, includeKnowledge: true })
  try {
    const selection = header(bindings.first, await select(fixture))
    const key = randomUUID()
    const replyId = replyIdOf(await send(fixture, { selection, key }))
    await fixture.owner.query(
      `UPDATE sophia.api_accounts a SET provenance='unknown',revision=revision+1
       FROM sophia.creative_flow_resources r WHERE (r.account_id,r.owner_id)=(a.id,a.owner_id) AND r.id=$1`,
      [bindings.first],
    )
    fixture.dispatch()
    const denied = await settled(fixture, replyId)
    assert.deepEqual([denied.answer, denied.reservation, denied.operation], [null, null, 'denied'])
    assert.equal(replyIdOf(await send(fixture, { selection, key })), replyId)
    assert.equal((await send(fixture, { selection })).statusCode, 409)
    assert.equal(fixture.traces.length, 0)
  } finally {
    await fixture.close()
  }
})

it('refuses a second signed runtime reservation permission and settles the first call once', async () => {
  const fixture = await installSimulatedWorkFixture({ includeKnowledge: true, probeReserveReplay: true })
  try {
    const selection = header(bindings.first, await select(fixture))
    const replyId = replyIdOf(await send(fixture, { selection }))
    const result = await settled(fixture, replyId)
    assert.deepEqual(fixture.reservationReplays, [403])
    assert.deepEqual(
      [result.state, result.reservation, result.amount, result.used, result.operation],
      ['answered', 'settled', String(BOUND), String(USED), 'settled'],
    )
    assert.equal(fixture.traces.length, 1)
    const { rows } = await fixture.owner.query<{ reservations: number }>(
      'SELECT count(*)::int AS reservations FROM sophia.conversation_reservations',
    )
    assert.equal(rows[0]?.reservations, 1)
  } finally {
    await fixture.close()
  }
})

async function runtimeExecutionRequest(fixture: Fixture, replyId: string) {
  const control = fixture.runtimeControl
  assert.ok(control)
  const { transport, leaseId, cursor } = control
  const {
    protocol: { parseCommand },
    transport: { TransportError },
  } = await loadSimulatedReplyRuntime()
  const signal = AbortSignal.timeout(25_000)
  while (true) {
    const batch = await transport.poll(cursor, 0, signal)
    for (const { command: raw } of batch.commands) {
      const command = parseCommand(raw)
      const binding = command.binding
      if (command.kind === 'create' && 'conversationReplyId' in binding && binding.conversationReplyId === replyId) {
        return {
          transport,
          TransportError,
          request: {
            commandId: command.commandId,
            attemptId: binding.attemptId,
            authorityEpoch: binding.authorityEpoch,
            leaseId,
          },
        }
      }
    }
    await delay(40, undefined, { signal })
  }
}

async function executionState(fixture: Fixture, replyId: string) {
  const { rows } = await fixture.owner.query<{
    reply: string
    attempt: string
    binding: string
    execution: string | null
    went: Date | null
    holds: number
  }>(
    `SELECT r.state AS reply,a.state AS attempt,b.state AS binding,e.outcome AS execution,e.went_at AS went,
      (SELECT count(*)::int FROM sophia.conversation_reservations v WHERE (v.project_id,v.reply_id)=(r.project_id,r.id)) AS holds
     FROM sophia.conversation_replies r JOIN sophia.work_attempts a ON (a.project_id,a.conversation_reply_id)=(r.project_id,r.id)
     JOIN sophia.execution_bindings b ON (b.project_id,b.attempt_id)=(a.project_id,a.id)
     LEFT JOIN sophia.conversation_executions e ON (e.project_id,e.attempt_id)=(a.project_id,a.id)
     WHERE r.project_id=$1 AND r.id=$2`,
    [FINCH, replyId],
  )
  assert.equal(rows.length, 1)
  const row = rows[0]
  assert.ok(row)
  return row
}

async function setupExecutionExpiry(fixture: Fixture, authority: 'grant' | 'resource') {
  if (authority === 'grant') return { resourceId: bindings.first as string, expiry: null }
  const resourceId = randomUUID()
  await qualifySimulatedWorkFixture(fixture.owner, {
    projectId: FINCH,
    actorId: OWNER,
    resourceId,
    totalCallCap: 4,
    includeKnowledge: true,
  })
  // The immutable resource must be created before the signed post and outbox assembly.
  return { resourceId, expiry: await seedExpiringResource(fixture, resourceId, 20) }
}

for (const stage of ['claim', 'GO'] as const) {
  for (const authority of ['grant', 'resource'] as const) {
    it(`refuses signed ${stage} after a final write waits past ${authority} expiry`, async () => {
      const fixture = await installSimulatedWorkFixture({ includeKnowledge: true, manualExecution: true })
      try {
        const { resourceId, expiry } = await setupExecutionExpiry(fixture, authority)
        const selection = header(resourceId, await select(fixture, resourceId))
        const replyId = replyIdOf(await send(fixture, { selection }))
        const { transport, request, TransportError } = await runtimeExecutionRequest(fixture, replyId)
        const claim = stage === 'claim'
        if (!claim) assert.deepEqual(await transport.conversationClaim(request), { result: 'first' })
        const prior = await executionState(fixture, replyId)
        assert.deepEqual(
          [prior.reply, prior.attempt, prior.binding, prior.execution, prior.went, prior.holds],
          ['pending', 'admitted', 'launching', claim ? null : 'claimed', null, 0],
        )
        const relation = claim ? 'work_attempts' : 'conversation_executions'
        const idColumn = claim ? 'id' : 'attempt_id'
        await assert.rejects(
          throughExpiryWait<unknown>(
            fixture,
            () => (expiry ? Promise.resolve(expiry) : expireGrant(fixture)),
            () => (claim ? transport.conversationClaim(request) : transport.conversationGo(request)),
            {
              hold: (client) =>
                client.query(`SELECT 1 FROM sophia.${relation} WHERE project_id=$1 AND ${idColumn}=$2 FOR UPDATE`, [
                  FINCH,
                  request.attemptId,
                ]),
            },
          ),
          (error: unknown) => error instanceof TransportError && error.status === 409,
        )
        assert.deepEqual(await executionState(fixture, replyId), prior)
        assert.equal(fixture.traces.length, 0)
      } finally {
        await fixture.close()
      }
    })
  }
}
