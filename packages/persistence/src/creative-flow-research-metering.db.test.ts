import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { it } from 'node:test'
import { setTimeout as pause } from 'node:timers/promises'
import type pg from 'pg'
import { admitResearch, researchFixture } from '../../../apps/worker/src/creative-flow-research-fixture.ts'

const claimRoutine = 'sophia.claim_creative_flow_research_metered_send(bytea,text,text,jsonb,jsonb)'
const responseRoutine = 'sophia.record_creative_flow_research_metered_response(uuid,jsonb)'
const provider = 'openai-creative-flow-research'
const model = 'finch-fixture-snapshot'
const request = JSON.stringify({ model, input: 'Fictional Finch', service_tier: 'default' })
const requestSha256 = createHash('sha256').update(request).digest('hex')

async function waitForLock(owner: pg.Pool, blockingPid: number) {
  const deadline = Date.now() + 2000
  do {
    const { rows } = await owner.query<{ blocked: boolean }>(
      'SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))) AS blocked',
      [blockingPid],
    )
    if (rows[0]?.blocked === true) return true
    await pause(15)
  } while (Date.now() < deadline)
  return false
}

it('requires a current private Research claim and independently repriced evidence to end the existing hold', async (t) => {
  const local = new URL(process.env.SOPHIA_DISPOSABLE_DATABASE_URL ?? '')
  assert.equal(local.hostname, '127.0.0.1')
  const world = await researchFixture(t, { limits: { model } })
  const { owner, api, privateSender, runtime, policy } = world
  const { boundMicros, policySha256 } = policy
  const {
    rows: [acl],
  } = await owner.query<{ api: boolean; worker: boolean; public: boolean }>(
    `SELECT bool_or(has_function_privilege('sophia_api',p.oid,'EXECUTE')) AS api,
       bool_or(has_function_privilege('sophia_worker',p.oid,'EXECUTE')) AS worker,
       bool_or(e.grantee=0 AND e.privilege_type='EXECUTE') AS public
     FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) e WHERE p.oid IN ($1::regprocedure,$2::regprocedure)`,
    [claimRoutine, responseRoutine],
  )
  assert.deepEqual(acl, { api: false, worker: false, public: false })

  async function enrollReplacement(expiresAt: string, framingTokens = policy.framingTokens) {
    const {
      rows: [approval],
    } = await owner.query<{ policy_sha256: string }>(
      `INSERT INTO sophia.creative_flow_research_meter_policies(executor_id,resource_id,sender_login,approval_ref,
        expires_at,model,service_tier,pricing_region,cache_retention,max_input_bytes,framing_tokens,max_output_tokens,
        input_rate,cache_read_rate,cache_write_rate,output_rate)
       SELECT executor_id,resource_id,sender_login,$2,$3,model,service_tier,pricing_region,cache_retention,
        max_input_bytes,$4,max_output_tokens,input_rate,cache_read_rate,cache_write_rate,output_rate
       FROM sophia.creative_flow_research_meter_policies WHERE policy_sha256=$1 RETURNING policy_sha256`,
      [policySha256, randomUUID(), expiresAt, framingTokens],
    )
    assert.ok(approval)
    return approval.policy_sha256
  }
  const revoke = (digest: string) =>
    owner.query(
      'UPDATE sophia.creative_flow_research_meter_policies SET revoked_at=clock_timestamp() WHERE policy_sha256=$1',
      [digest],
    )

  const { attemptId, nativeSessionId } = await admitResearch(world)
  const scope = { attemptId, nativeSessionId }
  const claimBase = [world.tokenSha256, world.runtimeUnit, world.bridge] as const
  async function reserve(callId: string) {
    const response = await runtime('research/reserve', {
      ...scope,
      callId,
      kind: 'model',
      provider,
      amountUsd: boundMicros / 1e6,
    })
    assert.equal(response.statusCode, 200, response.body)
    return response.json<{ reservationId: string }>().reservationId
  }
  const late = await reserve('0204-late')
  const unclaimed = await reserve('0204-unclaimed')
  const envelope = {
    policySha256,
    requestSha256,
    requestBytes: Buffer.byteLength(request),
    inputCap: policy.maxInputBytes + policy.framingTokens,
    outputCap: policy.maxOutputTokens,
    boundMicros,
  }
  const claimSql = 'SELECT sophia.claim_creative_flow_research_metered_send($1,$2,$3,$4,$5) AS authority'
  const responseSql = 'SELECT sophia.record_creative_flow_research_metered_response($1,$2) AS recorded'
  const contextSql = "SELECT sophia.runtime_research_context($1,$2,$3,$4)->>'taskId' AS task_id"
  const context = (reservationId: string) => ({ ...scope, reservationId })
  const legacyClaimSql = 'SELECT sophia.claim_creative_flow_research_model_send($1,$2,$3,$4)'
  await assert.rejects(privateSender.query(legacyClaimSql, [...claimBase, context(late)]), { code: '42501' })
  await assert.rejects(owner.query(legacyClaimSql, [...claimBase, context(late)]), {
    code: '42501',
    message: 'Research model send requires a metered claim',
  })
  await assert.rejects(
    owner.query('UPDATE sophia.creative_flow_research_meter_policies SET output_rate=11 WHERE policy_sha256=$1', [
      policySha256,
    ]),
    { code: '55000' },
  )
  await assert.rejects(api.query(claimSql, [...claimBase, context(late), envelope]), { code: '42501' })
  await assert.rejects(
    privateSender.query(claimSql, [...claimBase, context(late), { ...envelope, boundMicros: boundMicros - 1 }]),
    { code: '42501' },
  )
  await assert.rejects(
    privateSender.query(claimSql, [...claimBase, context(late), { ...envelope, inputCap: envelope.inputCap + 1 }]),
    { code: '42501' },
  )
  assert.equal((await runtime('research/settle', { ...context(unclaimed), outcome: 'released' })).statusCode, 200)
  await assert.rejects(privateSender.query(claimSql, [...claimBase, context(unclaimed), envelope]), { code: '42501' })
  const before = await owner.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM sophia.creative_flow_research_sends',
  )
  assert.equal(before.rows[0]?.count, 0)

  const sender = await privateSender.connect()
  try {
    await sender.query('BEGIN')
    const {
      rows: [claimed],
    } = await sender.query<{ authority: { policySha256: string; requestSha256: string; boundMicros: number } }>(
      claimSql,
      [...claimBase, context(late), envelope],
    )
    assert.equal(claimed?.authority.policySha256, policySha256)
    assert.equal(claimed?.authority.requestSha256, requestSha256)
    assert.equal(claimed?.authority.boundMicros, boundMicros)
    const {
      rows: [claimConnection],
    } = await sender.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    assert.ok(claimConnection)
    const release = runtime('research/settle', { ...context(late), outcome: 'released' }).then((response) => response)
    const blocked = await waitForLock(owner, claimConnection.pid)
    await sender.query('COMMIT')
    const released = await release
    assert.equal(blocked, true, 'the signed release waited for the in-flight claim')
    assert.equal(released.statusCode, 403, 'a concurrent generic release loses to the committed claim')
    const replay = await privateSender.query<{ authority: unknown }>(claimSql, [...claimBase, context(late), envelope])
    assert.equal(replay.rows[0]?.authority, null)
  } finally {
    await sender.query('ROLLBACK')
    sender.release()
  }

  const evidence = {
    policySha256,
    requestSha256,
    responseId: 'resp_FictionalFinchMeter',
    model,
    serviceTier: 'default',
    inputTokens: 321,
    cachedTokens: 0,
    cacheWriteTokens: 321,
    outputTokens: 22,
    totalTokens: 343,
  }
  const usage = { provider, model, inputTokens: 0, outputTokens: 22, cacheReadTokens: 0, cacheWriteTokens: 321 }
  const settle = {
    ...context(late),
    outcome: 'settled',
    costUsd: 0.001023,
    usage,
    providerRequestId: evidence.responseId,
  }
  const record = async (value: object, reservation = late) => {
    const { rows } = await privateSender.query<{ recorded: boolean }>(responseSql, [reservation, value])
    return rows[0]?.recorded
  }

  await assert.rejects(api.query(responseSql, [late, evidence]), { code: '42501' })
  assert.equal((await runtime('research/settle', settle)).statusCode, 403)
  assert.equal(await record(evidence, unclaimed), false)
  assert.equal(await record({ ...evidence, requestSha256: '0'.repeat(64) }), false)
  assert.equal(await record({ ...evidence, serviceTier: 'priority' }), false)
  assert.equal(await record({ ...evidence, model: 'finch-other' }), false)
  assert.equal(await record({ ...evidence, totalTokens: 342 }), false)
  assert.equal(await record({ ...evidence, cachedTokens: 1 }), false)
  assert.equal(await record({ ...evidence, outputTokens: 65, totalTokens: 386 }), false)
  await assert.rejects(record({ ...evidence, cacheWriteTokens: undefined }), { code: '22023' })
  const newReservation = await reserve('0204-fenced')
  const checked = await api.query<{ task_id: string }>(contextSql, [...claimBase, context(late)])
  assert.ok(checked.rows[0]?.task_id)
  await assert.rejects(api.query(contextSql, [...claimBase, context(newReservation)]), { code: '42501' })
  await revoke(policySha256)
  await assert.rejects(api.query(contextSql, [...claimBase, context(late)]), { code: '42501' })
  assert.equal((await runtime('research/context', scope)).statusCode, 200)
  await assert.rejects(privateSender.query(claimSql, [...claimBase, context(newReservation), envelope]), {
    code: '42501',
    message: 'Research meter policy is unavailable',
  })
  const futureExpiry = new Date(Date.now() + 60_000).toISOString()
  await assert.rejects(enrollReplacement(futureExpiry, 272_000 - policy.maxInputBytes - policy.maxOutputTokens), {
    code: '23514',
  })
  const expiredPolicy = await enrollReplacement('2000-01-01T00:00:00Z')
  await assert.rejects(
    privateSender.query(claimSql, [
      ...claimBase,
      context(newReservation),
      { ...envelope, policySha256: expiredPolicy },
    ]),
    { code: '42501', message: 'Research meter policy is unavailable' },
  )
  assert.equal((await runtime('research/settle', { ...context(late), outcome: 'uncertain' })).statusCode, 200)
  assert.equal((await runtime('research/settle', { ...context(late), outcome: 'released' })).statusCode, 403)
  await assert.rejects(owner.query("UPDATE sophia.research_reservations SET state='released' WHERE id=$1", [late]), {
    code: '42501',
  })

  assert.equal(await record(evidence), true, 'the original approval can attest a prior call after revocation')
  assert.equal(await record(evidence), true)
  assert.equal(await record({ ...evidence, responseId: 'resp_different' }), false)
  assert.equal((await runtime('research/settle', { ...settle, costUsd: 0.001022 })).statusCode, 403)
  assert.equal((await runtime('research/settle', { ...settle, usage: undefined })).statusCode, 403)
  assert.equal((await runtime('research/settle', { ...settle, providerRequestId: 'resp_other' })).statusCode, 403)
  const settled = await runtime('research/settle', settle)
  assert.equal(settled.statusCode, 200, settled.body)
  assert.deepEqual(settled.json(), { reservationId: late, state: 'settled', settledUsd: 0.001023 })
  assert.equal((await runtime('research/settle', settle)).statusCode, 200)
  assert.equal(
    (await runtime('research/settle', { ...settle, usage: { ...usage, cacheReadTokens: 1 } })).statusCode,
    403,
  )
  assert.equal(await record(evidence), true, 'an exact receipt remains replayable after settlement')
  const {
    rows: [exposure],
  } = await owner.query(
    `SELECT r.state,a.spent_usd::text,a.uncertain_usd::text,a.reserved_usd::text,
       EXISTS(SELECT 1 FROM sophia.creative_flow_research_sends s
        WHERE (s.project_id,s.reservation_id)=(r.project_id,$2)) AS fenced_send
      FROM sophia.research_reservations r JOIN sophia.research_allowances a ON (a.project_id,a.id)=(r.project_id,r.allowance_id)
      WHERE r.id=$1`,
    [late, newReservation],
  )
  assert.deepEqual(exposure, {
    state: 'settled',
    spent_usd: '0.001023',
    uncertain_usd: '0.000000',
    reserved_usd: '0.042880',
    fenced_send: false,
  })
})
