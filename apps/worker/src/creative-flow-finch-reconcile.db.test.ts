import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type pg from 'pg'
import { createPool } from '@sophia/persistence'
import type { FinchSenderLogin } from './creative-flow-finch-ledger.ts'
import {
  createPrivateFinchClosureRecorder,
  type FinchClosureReplay,
  type FinchSettledJournalEntry,
} from './creative-flow-finch-reconcile.ts'
import { finchModel } from './creative-flow-finch-wire.ts'
import { researchFixture } from './creative-flow-research-fixture.ts'

const digest = 'b'.repeat(64)
const stop = () => AbortSignal.timeout(4000)
const refused = { message: 'Private Finch closure replay refused' }
const held = { state: 'claimed', settledMicros: null, exposure: '100000' }
type World = Awaited<ReturnType<typeof researchFixture>>

async function disposableSender(owner: pg.Pool, local: URL, apiUrl: string) {
  const role = 'fixture_finch_recovery_' + randomBytes(8).toString('hex')
  const password = randomBytes(24).toString('hex')
  const url = new URL(apiUrl)
  url.username = role
  url.password = password
  // The disposable login has the same three routines and no operation table access.
  await owner.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOINHERIT`)
  await owner.query(`GRANT USAGE ON SCHEMA sophia TO ${role}`)
  await owner.query(`GRANT EXECUTE ON FUNCTION
    sophia.claim_creative_flow_finch_send(bytea,text,text,jsonb),
    sophia.authorize_creative_flow_finch_send(bytea,text,text,uuid,jsonb),
    sophia.record_creative_flow_finch_outcome(uuid,jsonb) TO ${role}`)
  const { rows } = await owner.query<{ oid: number }>('SELECT oid FROM pg_roles WHERE rolname=$1', [role])
  assert.ok(rows[0])
  return {
    connect: () => createPool(url.toString()),
    login: { senderLogin: role, senderRoleOid: rows[0].oid },
    cleanup: async () => {
      const admin = createPool(local.toString())
      try {
        await owner.query(`DROP OWNED BY ${role}`)
        await admin.query(`DROP ROLE ${role}`)
      } finally {
        await admin.end()
      }
    },
  }
}

// Only pre-recovery records are synthesized. Reconciliation, locks, guards and the exposure readback use real 0205 SQL.
async function seedPolicy(world: World, login: FinchSenderLogin) {
  const { owner, policy, runtimeId, nativeResourceId, runtimeUnit } = world
  const { projectId, ownerId, resourceId } = policy
  const budgetId = randomUUID()
  const grantId = randomUUID()
  const approvalRef = randomUUID()
  const policyId = randomUUID()
  await owner.query(
    `INSERT INTO sophia.native_interactive_budgets(id,project_id,payer_ref,provider_budget_ref,hard_limit_evidence_ref,cap_usd)
     VALUES($1,$2,'fictional',gen_random_uuid()::text,gen_random_uuid()::text,.1)`,
    [budgetId, projectId],
  )
  await owner.query(
    `INSERT INTO sophia.native_interactive_grants(id,project_id,budget_id,actor_id,resource_id,resource_revision,runtime_id,
       runtime_unit_id,project_grant_revision,project_approval_ref,payer_label,cap_usd,provider,model,bundle,dsh_version,
       executor_digest,preset_digest,route_digest,sandbox_digest,egress_digest,install_evidence_ref,egress_evidence_ref,expires_at)
     VALUES($1,$2,$3,$4,$5,1,$6,$7,1,'fictional','Fictional Finch',.1,'openai',$8,'fixture','fixture',$9,
       $10,$10,$10,$10,gen_random_uuid()::text,gen_random_uuid()::text,'2027-01-09 23:00:00+00')`,
    [
      grantId,
      projectId,
      budgetId,
      ownerId,
      nativeResourceId,
      runtimeId,
      runtimeUnit,
      finchModel,
      digest,
      'sha256:' + digest,
    ],
  )
  await owner.query(
    `INSERT INTO sophia.creative_flow_finch_policies(id,project_id,native_grant_id,payer_resource_id,phase,stage_executor_digest,
       sender_login,sender_role_oid,approval_ref,model,service_tier,pricing_region,cache_retention,input_rate,cache_read_rate,
       cache_write_rate,output_rate,max_input_bytes,framing_tokens,max_output_tokens,max_calls,run_bound_micros,
       dispatch_timeout_ms,expires_at)
     VALUES($1,$2,$3,$4,'b1',$5,$6,$7,$8,$9,'default','fictional','default',2,.1,2.5,10,16384,512,64,2,100000,1000,
       '2027-01-09 23:00:00+00')`,
    [policyId, projectId, grantId, resourceId, digest, login.senderLogin, login.senderRoleOid, approvalRef, finchModel],
  )
  return { grantId, policyId, approvalRef, login }
}

async function seedRun(
  world: World,
  enrollment: Awaited<ReturnType<typeof seedPolicy>>,
  state: 'running' | 'succeeded',
) {
  const { owner, policy } = world
  const { projectId, ownerId, resourceId } = policy
  const { grantId, policyId } = enrollment
  const goalId = randomUUID()
  const taskId = randomUUID()
  const attemptId = randomUUID()
  const allowanceId = randomUUID()
  const runId = randomUUID()
  const operationId = randomUUID()
  await owner.query(
    `INSERT INTO sophia.goals(project_id,id,title,outcome,criteria,mission_revision) VALUES($1,$2,'Fictional Finch','Fixture','[]',1)`,
    [projectId, goalId],
  )
  await owner.query(`INSERT INTO sophia.jobs(project_id,id,kind,state) VALUES($1,$2,'native_interactive',$3)`, [
    projectId,
    taskId,
    state,
  ])
  await owner.query(
    `INSERT INTO sophia.work_attempts(project_id,id,goal_id,goal_revision,authority_epoch,state)
     VALUES($1,$2,$3,1,1,'running')`,
    [projectId, attemptId, goalId],
  )
  await owner.query(
    `INSERT INTO sophia.research_allowances(project_id,id,root_job_id,cap_usd,headroom_usd,source_policy,max_searches,max_reads)
     VALUES($1,$2,$3,.1,0,'web-pilot-v1',0,0)`,
    [projectId, allowanceId, taskId],
  )
  await owner.query(
    `INSERT INTO sophia.native_interactive_runs(project_id,id,actor_id,idempotency_key,grant_id,lease_id,goal_id,attempt_id,
       task_id,allowance_id,brief,source_releases,terms_id,receipt)
     VALUES($1,$2,$3,$2::uuid::text,$4,gen_random_uuid(),$5,$6,$7,$8,'{}','[]',$9,'{}')`,
    [projectId, runId, ownerId, grantId, goalId, attemptId, taskId, allowanceId, digest],
  )
  await owner.query(
    `INSERT INTO sophia.creative_flow_operations(id,project_id,actor_id,resource_id,membership_revision,request_key,fingerprint,
       stage,model_micros,tool_micros,state,live_work_id,live_route,live_deadline,live_fingerprint)
     VALUES($1,$2,$3,$4,1,$1::uuid::text,decode($5,'hex'),'prototype',100000,0,'claimed',$6,
       'creative-flow-finch-prototype-v1','2027-01-09 23:00:00+00',decode($5,'hex'))`,
    [operationId, projectId, ownerId, resourceId, digest, taskId],
  )
  await owner.query(
    'INSERT INTO sophia.creative_flow_finch_runs(project_id,run_id,policy_id,operation_id) VALUES($1,$2,$3,$4)',
    [projectId, runId, policyId, operationId],
  )
  return { projectId, allowanceId, runId, operationId }
}

type Run = Awaited<ReturnType<typeof seedRun>>

async function seedCall(
  owner: pg.Pool,
  run: Run,
  enrollment: Awaited<ReturnType<typeof seedPolicy>>,
  ordinal: number,
  stored: 'settled' | 'uncertain' | null,
) {
  const { projectId, operationId, runId, allowanceId } = run
  const claimId = randomUUID()
  const callId = 'llm-' + randomUUID()
  const nativeReservationId = randomUUID()
  const outcome = {
    outcome: 'settled',
    requestSha256: digest,
    responseId: 'resp_' + claimId,
    model: finchModel,
    serviceTier: 'default',
    inputTokens: 321,
    cachedTokens: 0,
    cacheWriteTokens: 321,
    outputTokens: 22,
    totalTokens: 343,
    costMicros: 1023,
  } as const
  await owner.query(
    `INSERT INTO sophia.research_reservations(project_id,id,allowance_id,reservation_key,kind,provider,reserved_usd)
     VALUES($1,$2,$3,$4,'model','openai',.042880)`,
    [projectId, nativeReservationId, allowanceId, callId],
  )
  await owner.query(
    `INSERT INTO sophia.creative_flow_finch_sends(id,project_id,run_id,reservation_id,ordinal,binding,bound_micros,
       authorized_at,outcome,evidence,cost_micros) VALUES($1,$2,$3,$4,$5,$6,42880,clock_timestamp(),$7,$8,$9)`,
    [
      claimId,
      projectId,
      runId,
      nativeReservationId,
      ordinal,
      { callId, requestSha256: digest },
      stored,
      stored === 'settled' ? outcome : null,
      stored === 'settled' ? outcome.costMicros : null,
    ],
  )
  return {
    approvalRef: enrollment.approvalRef,
    ...enrollment.login,
    projectId,
    operationId,
    claimId,
    callId,
    nativeReservationId,
    requestSha256: digest,
    outcome,
  } satisfies FinchSettledJournalEntry
}

function recorder(
  pool: pg.Pool,
  journalEntry: FinchSettledJournalEntry,
  readJournal: (signal: AbortSignal) => Promise<unknown> = () => Promise.resolve(journalEntry),
) {
  const { senderLogin, senderRoleOid } = journalEntry
  return createPrivateFinchClosureRecorder({
    originalSender: pool,
    originalLogin: { senderLogin, senderRoleOid },
    journal: {
      readSettled(claimId, signal) {
        assert.equal(claimId, journalEntry.claimId)
        return readJournal(signal)
      },
    },
  })
}

async function readOperation(owner: pg.Pool, { projectId, operationId }: Run) {
  const { rows } = await owner.query<{ state: string; settledMicros: string | null; exposure: string }>(
    `SELECT state,settled_micros AS "settledMicros",
       CASE WHEN state IN ('claimed','uncertain') THEN model_micros+tool_micros ELSE settled_micros END AS exposure
     FROM sophia.creative_flow_operations WHERE (project_id,id)=($1,$2)`,
    [projectId, operationId],
  )
  assert.equal(rows.length, 1)
  return rows[0]
}

function assertCallOnly(result: FinchClosureReplay, entry: FinchSettledJournalEntry) {
  assert.deepEqual(result, {
    callReceipt: {
      outcome: 'settled',
      callId: entry.callId,
      nativeReservationId: entry.nativeReservationId,
      requestSha256: entry.requestSha256,
      providerRequestId: entry.outcome.responseId,
      costMicros: entry.outcome.costMicros,
    },
    runVerification: 'unverified',
  })
}

function loseCommitAcknowledgement(pool: pg.Pool, onCommit: () => void): pg.Pool {
  return {
    connect: async () => {
      const client = await pool.connect()
      return {
        release: (error?: Error | boolean) => client.release(error),
        query: async (sql: string, args?: unknown[]) => {
          const result = await client.query(sql, args)
          if (sql === 'COMMIT') {
            onCommit()
            throw new Error('Fixture suppresses the successful COMMIT acknowledgement')
          }
          return result
        },
      }
    },
  } as unknown as pg.Pool
}

test(
  'Finch recovery replays exact settled calls and leaves aggregate confirmation to an independent read',
  {
    timeout: 45_000,
  },
  async (t) => {
    const local = new URL(process.env['SOPHIA_DISPOSABLE_DATABASE_URL'] ?? '')
    assert.equal(local.hostname, '127.0.0.1')
    const world = await researchFixture(t)
    const { owner } = world
    await owner.query(
      readFileSync(new URL('../../../db/migrations/0205_creative_flow_finch_metering.sql', import.meta.url), 'utf8'),
    )
    const identity = await disposableSender(owner, local, world.scopedApiUrl)
    const pool = identity.connect()
    try {
      await assert.rejects(pool.query('SELECT settled_micros FROM sophia.creative_flow_operations'), { code: '42501' })
      const enrollment = await seedPolicy(world, identity.login)
      await t.test(
        'rolls back both a probe of a pending claim and a closure with conflicting journal evidence',
        async () => {
          const terminal = await seedRun(world, enrollment, 'succeeded')
          const pending = await seedCall(owner, terminal, enrollment, 1, null)
          await assert.rejects(recorder(pool, pending)(pending.claimId, stop()), refused)
          const pendingRow = await owner.query(
            'SELECT outcome,evidence,cost_micros FROM sophia.creative_flow_finch_sends WHERE id=$1',
            [pending.claimId],
          )
          assert.deepEqual(pendingRow.rows, [{ outcome: null, evidence: null, cost_micros: null }])
          assert.deepEqual(await readOperation(owner, terminal), held)

          const closable = await seedRun(world, enrollment, 'succeeded')
          const settled = await seedCall(owner, closable, enrollment, 1, 'settled')
          // Same call-receipt projection and price. Only the exact stored outcome distinguishes this evidence.
          const conflicting = {
            ...settled,
            outcome: {
              ...settled.outcome,
              inputTokens: 345,
              cachedTokens: 25,
              cacheWriteTokens: 320,
              totalTokens: 367,
            },
          }
          await assert.rejects(recorder(pool, conflicting)(settled.claimId, stop()), refused)
          assert.deepEqual(await readOperation(owner, closable), held)
          assertCallOnly(await recorder(pool, settled)(settled.claimId, stop()), settled)
          assert.deepEqual(await readOperation(owner, closable), {
            state: 'settled',
            settledMicros: '1023',
            exposure: '1023',
          })
        },
      )

      await t.test(
        'reopens the journal on a fresh connection after losing the closure COMMIT acknowledgement',
        async () => {
          const terminal = await seedRun(world, enrollment, 'succeeded')
          const settled = await seedCall(owner, terminal, enrollment, 1, 'settled')
          const second = await seedCall(owner, terminal, enrollment, 2, 'settled')
          const journalDir = await mkdtemp(join(tmpdir(), 'fixture-finch-journal-'))
          const journalPath = join(journalDir, 'settled.json')
          t.after(() => rm(journalDir, { recursive: true, force: true }))
          await writeFile(journalPath, JSON.stringify(settled), { mode: 0o600 })
          const readJournal = async (signal: AbortSignal) =>
            JSON.parse(await readFile(journalPath, { encoding: 'utf8', signal })) as unknown
          const firstConnection = identity.connect()
          let lost = 0
          try {
            const retry = recorder(
              loseCommitAcknowledgement(firstConnection, () => {
                lost++
              }),
              settled,
              readJournal,
            )
            await assert.rejects(retry(settled.claimId, stop()), refused)
            assert.equal(lost, 1)
          } finally {
            await firstConnection.end()
          }
          const closed = { state: 'settled', settledMicros: '2046', exposure: '2046' }
          assert.deepEqual(await readOperation(owner, terminal), closed)
          const restarted = identity.connect()
          try {
            assertCallOnly(await recorder(restarted, settled, readJournal)(settled.claimId, stop()), settled)
            assertCallOnly(await recorder(restarted, second)(second.claimId, stop()), second)
            assert.deepEqual(await readOperation(owner, terminal), closed)
          } finally {
            await restarted.end()
          }
        },
      )

      await t.test(
        'keeps the original exposure for an open task or a terminal run with an uncertain sibling',
        async () => {
          const running = await seedRun(world, enrollment, 'running')
          const runningCall = await seedCall(owner, running, enrollment, 1, 'settled')
          assertCallOnly(await recorder(pool, runningCall)(runningCall.claimId, stop()), runningCall)
          assert.deepEqual(await readOperation(owner, running), held)

          const terminal = await seedRun(world, enrollment, 'succeeded')
          const settled = await seedCall(owner, terminal, enrollment, 1, 'settled')
          const uncertain = await seedCall(owner, terminal, enrollment, 2, 'uncertain')
          assertCallOnly(await recorder(pool, settled)(settled.claimId, stop()), settled)
          await assert.rejects(recorder(pool, uncertain)(uncertain.claimId, stop()), refused)
          const sibling = await owner.query(
            'SELECT outcome,evidence,cost_micros FROM sophia.creative_flow_finch_sends WHERE id=$1',
            [uncertain.claimId],
          )
          assert.deepEqual(sibling.rows, [{ outcome: 'uncertain', evidence: null, cost_micros: null }])
          assert.deepEqual(await readOperation(owner, terminal), held)
        },
      )
    } finally {
      await pool.end()
      await identity.cleanup()
    }
  },
)
