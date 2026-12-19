import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { it } from 'node:test'
import { admitResearch, researchFixture } from '../../../apps/worker/src/creative-flow-research-fixture.ts'

const claim = 'sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb)'
const authorize = 'sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb)'
const settle = 'sophia.record_creative_flow_finch_outcome(uuid,jsonb)'
const fundedStageRoute = 'creative-flow-finch-prototype-v1'
const fixtureStageDigest = 'f'.repeat(64)

interface FundingDecision {
  operationId: string | null
  state: string
  reason: string | null
  preserveDraft: boolean
}

it('keeps the prototype claim private and shares the existing Research and pilot limits', async (t) => {
  const local = new URL(process.env.SOPHIA_DISPOSABLE_DATABASE_URL ?? '')
  assert.equal(local.hostname, '127.0.0.1')
  const world = await researchFixture(t)
  const { owner, policy, privateSender } = world
  await owner.query(
    readFileSync(new URL('../../../db/migrations/0205_creative_flow_finch_metering.sql', import.meta.url), 'utf8'),
  )
  const { rows: acl } = await owner.query(
    `SELECT has_function_privilege('sophia_api',p.oid,'EXECUTE') AS api,
       has_function_privilege('sophia_worker',p.oid,'EXECUTE') AS worker,
       EXISTS(SELECT 1 FROM aclexplode(p.proacl) x WHERE x.grantee=0 AND x.privilege_type='EXECUTE') AS public
      FROM pg_proc p WHERE p.oid IN ($1::regprocedure,$2::regprocedure,$3::regprocedure)`,
    [claim, authorize, settle],
  )
  assert.deepEqual(
    acl,
    Array.from({ length: 3 }, () => ({ api: false, worker: false, public: false })),
  )
  await assert.rejects(
    privateSender.query('SELECT sophia.record_creative_flow_finch_outcome($1,$2)', [randomUUID(), {}]),
    {
      code: '42501',
    },
  )

  const expiry = new Date(Date.now() + 300_000).toISOString()
  await owner.query(
    `INSERT INTO sophia.creative_flow_live_stage_grants(resource_id,stage,route_id,executor_digest,
       grant_limit_micros,operation_limit_micros,expiry) VALUES($1,'prototype',$2,$3,2000000,100000,$4)`,
    [policy.resourceId, fundedStageRoute, fixtureStageDigest, expiry],
  )
  await admitResearch(world)
  const {
    rows: [exposure],
  } = await owner.query<{ committed: string }>('SELECT sophia.creative_flow_committed(NULL) AS committed')
  assert.equal(exposure?.committed, '1000000')
  const intent = {
    scope: 'project',
    resourceId: policy.resourceId,
    payerAccountId: policy.payerAccountId,
    stage: 'prototype',
    workId: randomUUID(),
    routeId: fundedStageRoute,
    deadline: expiry,
    modelMicros: 100_000,
    toolMicros: 0,
  }
  const client = await owner.connect()
  try {
    await client.query('BEGIN')
    await client.query("SELECT set_config('sophia.actor_id',$1,true)", [policy.ownerId])
    const {
      rows: [blocked],
    } = await client.query<{ receipt: FundingDecision }>(
      'SELECT sophia.queue_creative_flow_live($1,$2,$3) AS receipt',
      [policy.projectId, randomUUID(), intent],
    )
    assert.ok(blocked?.receipt.operationId)
    assert.deepEqual(blocked.receipt, {
      operationId: blocked.receipt.operationId,
      state: 'denied',
      reason: 'live_in_flight',
      preserveDraft: true,
    })
    await client.query('ROLLBACK')
    await owner.query('UPDATE sophia.creative_flow_budget SET limit_micros=1000000 WHERE singleton')
    await client.query('BEGIN')
    await client.query("SELECT set_config('sophia.actor_id',$1,true)", [policy.ownerId])
    const {
      rows: [full],
    } = await client.query<{ receipt: FundingDecision }>(
      'SELECT sophia.queue_creative_flow_live($1,$2,$3) AS receipt',
      [policy.projectId, randomUUID(), intent],
    )
    assert.deepEqual(full?.receipt, {
      operationId: null,
      state: 'denied',
      reason: 'shared_limit',
      preserveDraft: true,
    })
  } finally {
    await client.query('ROLLBACK')
    client.release()
  }
})
