import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { it } from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import pg from 'pg'
import { createTestDatabase, registerRuntime, seedProject } from '@sophia/test-support'
import { assembleReply } from './conversation-assembly.ts'
import {
  sendConversationMessage,
  startConversation,
  withdrawConversationMessage,
  type ConversationReceipt,
} from './conversations.ts'
import { withActor } from './tx.ts'

const route = 'conversation-service-finch-sol-medium-v1'
const artifact = 'a'.repeat(64)
const admin = randomUUID()
const outsider = randomUUID()
const unit = 'fictional-r52-runtime'
const call = {
  routeId: route,
  credentialRef: 'fictional-credential',
  ownerResourceRef: 'fictional-owner-resource',
  unit: 'usd',
  tokens: 0,
  priceMicros: 75000,
}
const limits = {
  leaseMs: 6_000,
  deadlineMs: 2_000,
  connectMs: 1_000,
  statementTimeoutMs: 1_000,
  lockTimeoutMs: 500,
  idleInTransactionMs: 1_000,
  connectionCheckMs: 500,
}
const nextExpiry = () => new Date(Date.now() + 300_000)
const sqlState = (error: unknown) =>
  error instanceof Error && error.cause instanceof pg.DatabaseError ? error.cause.code : undefined
const receiptRead = 'SELECT sophia.recover_finch_conversation_message($1,$2,$3,$4) AS receipt'
const question = 'Fictional Work question.'

/** Prove recovery waits for the original transaction before returning a receipt or reporting absence. */
async function recoverAfterWriter(api: pg.Pool, owner: pg.Pool, work: string, outcome: 'COMMIT' | 'ROLLBACK') {
  const [writer, reader] = await Promise.all([api.connect(), api.connect()])
  let reading: Promise<pg.QueryResult<{ receipt: ConversationReceipt | null }>> | undefined
  try {
    await Promise.all([writer.query('BEGIN'), reader.query('BEGIN')])
    for (const c of [writer, reader]) await c.query("SELECT set_config('sophia.actor_id',$1,true)", [admin])
    const key = randomUUID()
    const { rows: written } = await writer.query<{ receipt: ConversationReceipt }>(
      'SELECT sophia.send_finch_conversation_message($1,$2,$3,$4) AS receipt',
      [work, key, question, null],
    )
    const { rows } = await reader.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    reading = reader.query<{ receipt: ConversationReceipt | null }>(receiptRead, [work, key, question, null])
    const started = Date.now()
    let blocked = false
    while (!blocked && Date.now() - started < 2000) {
      const { rows: observed } = await owner.query<{ blocked: boolean }>(
        'SELECT cardinality(pg_blocking_pids($1))>0 AS blocked',
        [rows[0]!.pid],
      )
      blocked = observed[0]!.blocked
      if (!blocked) await delay(10)
    }
    assert.equal(blocked, true)
    await writer.query(outcome)
    const expected = outcome === 'COMMIT' ? written[0]!.receipt : null
    assert.deepEqual((await reading).rows, [{ receipt: expected }])
    return { key, receipt: expected }
  } finally {
    await writer.query('ROLLBACK')
    await reading?.catch(() => undefined)
    await reader.query('ROLLBACK')
    writer.release()
    reader.release()
  }
}

it('scopes Finch Work from actor-bound admission through reservation and preserves stock recovery', async (t) => {
  const db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0208' })
  const owner = new pg.Pool({ connectionString: db.ownerUrl })
  const api = new pg.Pool({ connectionString: db.apiUrl })
  const worker = new pg.Pool({ connectionString: db.workerUrl })
  t.after(async () => {
    await Promise.all([owner.end(), api.end(), worker.end()])
    await db.drop()
  })
  const fixedCheck = readFileSync(
    new URL('../../../db/candidates/con01-fixed-assembly-activation-check.sql', import.meta.url),
    'utf8',
  )
  const activationHolds = async () => {
    const c = await owner.connect()
    try {
      await c.query('SET search_path=pg_catalog')
      return (await c.query<{ what: string }>(fixedCheck)).rows.map((x) => x.what).toSorted()
    } finally {
      c.release(true)
    }
  }
  await owner.query('SELECT sophia.conversation_mark_fixed_assembly_cutover()')
  await owner.query('SELECT sophia.conversation_enable_fixed_assembly()')
  const before = await activationHolds()
  await owner.query(
    readFileSync(new URL('../../../db/migrations/0209_finch_conversation_work.sql', import.meta.url), 'utf8'),
  )
  assert.deepEqual(await activationHolds(), before)
  const roles = await owner.query<{
    api: boolean
    worker: boolean
    public_role: boolean
    owner_bind: boolean
    api_send: boolean
    worker_send: boolean
    public_send: boolean
  }>(`SELECT
    has_function_privilege('sophia_api','sophia.conversation_finch_reply_capability(uuid,uuid)','EXECUTE') AS api,
    has_function_privilege('sophia_worker','sophia.conversation_finch_reply_capability(uuid,uuid)','EXECUTE') AS worker,
    EXISTS(SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
      WHERE p.oid='sophia.conversation_finch_reply_capability(uuid,uuid)'::regprocedure AND a.grantee=0) AS public_role,
    has_function_privilege('sophia_api','sophia.conversation_bind_finch_work(uuid,uuid,uuid,uuid,bigint,text)','EXECUTE') AS owner_bind,
    has_function_privilege('sophia_api','sophia.send_finch_conversation_message(uuid,text,text,text)','EXECUTE') AS api_send,
    has_function_privilege('sophia_worker','sophia.send_finch_conversation_message(uuid,text,text,text)','EXECUTE') AS worker_send,
    EXISTS(SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
      WHERE p.oid='sophia.send_finch_conversation_message(uuid,text,text,text)'::regprocedure AND a.grantee=0) AS public_send`)
  assert.deepEqual(roles.rows, [
    {
      api: true,
      worker: false,
      public_role: false,
      owner_bind: false,
      api_send: true,
      worker_send: false,
      public_send: false,
    },
  ])

  const recoveryAcl = await owner.query<{ api: boolean; worker: boolean; public_role: boolean }>(`SELECT
    has_function_privilege('sophia_api',p.oid,'EXECUTE') AS api,
    has_function_privilege('sophia_worker',p.oid,'EXECUTE') AS worker,
    EXISTS(SELECT FROM aclexplode(p.proacl) a WHERE a.grantee=0) AS public_role
    FROM pg_proc p WHERE p.oid='sophia.recover_finch_conversation_message(uuid,text,text,text)'::regprocedure`)
  assert.deepEqual(recoveryAcl.rows, [{ api: true, worker: false, public_role: false }])

  const createProject = async () => {
    const { projectId } = await seedProject(db.ownerUrl, { admin })
    await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','fixture-work-enabled')", [projectId])
    const work = await withActor(api, admin, 'write', (c) =>
      startConversation(
        c,
        projectId,
        randomUUID(),
        {
          title: 'Fictional Work',
          text: 'Original fictional Team note.',
          askSophia: false,
        },
        'Fictional Owner',
      ),
    )
    return { projectId, workId: work.conversationId }
  }
  const { projectId, workId } = await createProject()
  const otherWork = await withActor(api, admin, 'write', (c) =>
    startConversation(
      c,
      projectId,
      randomUUID(),
      {
        title: 'Unenrolled Work',
        text: 'An unrelated Work note.',
        askSophia: false,
      },
      'Fictional Owner',
    ),
  )
  const signedCapability = (work: string, actor = admin) =>
    withActor(
      api,
      actor,
      'read',
      async (c) =>
        (
          await c.query<{ reason: string | null }>(
            'SELECT sophia.conversation_finch_reply_capability($1,$2) AS reason',
            [projectId, work],
          )
        ).rows[0]?.reason,
    )
  const genericCapability = (project: string) =>
    withActor(
      api,
      admin,
      'read',
      async (c) =>
        (await c.query<{ reason: string | null }>('SELECT sophia.conversation_ask_capability($1) AS reason', [project]))
          .rows[0]?.reason,
    )
  const activate = async (project: string, work: string, name: string, expiresAt: Date, bind: boolean) => {
    const c = await owner.connect()
    try {
      await c.query('BEGIN')
      const { rows } = await c.query<{ result: { lineageId: string; grantRevision: number } }>(
        'SELECT sophia.conversation_new_lineage($1,$2) AS result',
        [
          project,
          {
            routeId: name,
            state: 'enabled',
            credentialRef: call.credentialRef,
            ownerResourceRef: call.ownerResourceRef,
            maxCallsPerReply: 1,
            totalCallCap: 1,
            approvalRef: randomUUID(),
            expiresAt: expiresAt.toISOString(),
            subjects: [admin],
            ...(name === route
              ? { unit: 'usd', replyPriceCapMicros: 75000, totalPriceCapMicros: 75000 }
              : { unit: 'calls_tokens', replyTokenCap: 2000, totalTokenCap: 2000 }),
          },
        ],
      )
      const grant = rows[0]!.result
      await c.query('SELECT sophia.conversation_pin_execution($1,$2)', [
        project,
        {
          lineageId: grant.lineageId,
          execution: 'service',
          routeId: name,
          executorArtifactDigest: artifact,
          approvalRef: randomUUID(),
        },
      ])
      if (bind)
        await c.query('SELECT sophia.conversation_bind_finch_work($1,$2,$3,$4,$5,$6)', [
          project,
          work,
          admin,
          grant.lineageId,
          grant.grantRevision,
          artifact,
        ])
      await c.query('COMMIT')
      return grant
    } catch (error) {
      await c.query('ROLLBACK')
      throw error
    } finally {
      c.release()
    }
  }
  const readyRuntime = async (project: string, routeId: string) => {
    const runtime = await registerRuntime(db.ownerUrl, { projectId: project, admin, runtimeUnitId: unit })
    const hash = createHash('sha256').update(runtime.token).digest()
    const bridge = randomUUID()
    const request = async (operation: string, payload: object) =>
      (
        await api.query<{ result: Record<string, unknown> }>(
          `SELECT sophia.runtime_${operation}($1,$2,$3,$4) AS result`,
          [hash, unit, bridge, payload],
        )
      ).rows[0]?.result
    await request('hello', {
      protocolVersion: 1,
      roles: [
        {
          id: 'sophia-conversation-v1',
          route: routeId,
          presetDigest: 'fixture',
          executor: { execution: 'service', routeId, executorArtifactDigest: artifact },
        },
      ],
    })
    await request('record_ready', { state: 'ready', reason: null, unrecovered: [] })
    return { runtimeId: runtime.runtimeId, bridge, request }
  }
  const send = (work: string, askSophia: boolean, key = randomUUID()) =>
    withActor(api, admin, 'write', (c) =>
      sendConversationMessage(c, work, key, { text: question, askSophia }, 'Fictional Owner'),
    )
  const sendFinch = (work: string, key = randomUUID()) =>
    withActor(api, admin, 'write', async (c) => {
      const { rows } = await c.query<{ receipt: ConversationReceipt }>(
        'SELECT sophia.send_finch_conversation_message($1,$2,$3,$4) AS receipt',
        [work, key, question, 'Fictional Owner'],
      )
      return rows[0]!.receipt
    })
  const recover = (work: string, key: string, text = question, actor = admin) =>
    withActor(
      api,
      actor,
      'write',
      async (c) =>
        (await c.query<{ receipt: ConversationReceipt | null }>(receiptRead, [work, key, text, 'Changed display name']))
          .rows[0]!.receipt,
    )
  const stateOf = async () =>
    (
      await owner.query<Record<string, string>>(
        `SELECT
      (SELECT count(*) FROM sophia.conversation_messages WHERE project_id=$1) AS messages,
      (SELECT count(*) FROM sophia.conversation_replies WHERE project_id=$1) AS replies,
      (SELECT count(*) FROM sophia.conversation_requests WHERE project_id=$1) AS receipts,
      (SELECT count(*) FROM sophia.commands WHERE project_id=$1) AS commands,
      (SELECT count(*) FROM sophia.outbox WHERE project_id=$1) AS outbox,
      (SELECT count(*) FROM sophia.conversation_reservations WHERE project_id=$1) AS reservations`,
        [projectId],
      )
    ).rows[0]
  const finalState = async (replyId: string) =>
    (
      await owner.query<{ state: string; reason: string | null }>(
        'SELECT state,reason FROM sophia.conversation_replies WHERE id=$1',
        [replyId],
      )
    ).rows[0]
  const dispatch = async (replyId: string, kind: string) => {
    const { rows } = await worker.query<{
      project_id: string
      id: string
      lease_token: string
      destination: string
      conversation_reply_id: string
    }>('SELECT * FROM sophia.claim_runtime_outbox($1,10,60)', ['fixture-r52'])
    const selected = rows.find((row) => row.destination === kind && row.conversation_reply_id === replyId)
    assert.ok(selected)
    return (
      await worker.query<{ result: { result: string; commandId: string; reason: string } }>(
        'SELECT sophia.dispatch_runtime_outbox($1,$2,$3) AS result',
        [selected.project_id, selected.id, selected.lease_token],
      )
    ).rows[0]!.result
  }
  const retire = (p: string) =>
    owner.query('SELECT sophia.conversation_set_grant($1,$2)', [p, { state: 'disabled', approvalRef: randomUUID() }])
  const assemble = async (reply: string) =>
    assert.equal((await assembleReply(db.workerUrl, reply, limits, 'fixed')).outcome, 'recorded')

  await readyRuntime(projectId, route)
  await activate(projectId, workId, route, nextExpiry(), false)
  assert.equal(await signedCapability(workId), 'replies_not_enabled')
  const ordinaryKey = randomUUID()
  assert.equal((await finalState((await send(workId, true, ordinaryKey)).replyId!))?.state, 'blocked')

  const bound = await activate(projectId, workId, route, nextExpiry(), true)
  assert.equal(await signedCapability(workId), null)
  assert.equal(await genericCapability(projectId), 'replies_not_enabled')
  assert.equal(await signedCapability(workId, outsider), 'replies_not_enabled')
  assert.equal(await signedCapability(otherWork.conversationId), 'replies_not_enabled')
  const missingKey = randomUUID()
  const beforeRecovery = await stateOf()
  assert.equal(await recover(workId, missingKey), null)
  await assert.rejects(recover(workId, ordinaryKey), (error) => sqlState(error) === '23505')
  await assert.rejects(recover(otherWork.conversationId, missingKey), (error) => sqlState(error) === '42501')
  await assert.rejects(recover(workId, missingKey, question, outsider), (error) => sqlState(error) === '22023')
  await recoverAfterWriter(api, owner, workId, 'ROLLBACK')
  assert.deepEqual(await stateOf(), beforeRecovery)
  const wrong = await send(otherWork.conversationId, true)
  assert.deepEqual(await finalState(wrong.replyId!), { state: 'blocked', reason: 'replies_not_enabled' })
  assert.equal((await send(otherWork.conversationId, false)).replyId, null)
  const askedAtStart = await withActor(api, admin, 'write', (c) =>
    startConversation(
      c,
      projectId,
      randomUUID(),
      {
        title: 'No start-and-Ask',
        text: 'Fictional new Work.',
        askSophia: true,
      },
      'Fictional Owner',
    ),
  )
  assert.deepEqual(await finalState(askedAtStart.replyId!), { state: 'blocked', reason: 'replies_not_enabled' })
  assert.equal(
    (await owner.query('SELECT count(*)::int AS n FROM sophia.outbox WHERE project_id=$1', [projectId])).rows[0]?.n,
    0,
  )
  await assert.rejects(
    owner.query('SELECT sophia.conversation_set_grant($1,$2)', [
      projectId,
      { totalCallCap: 2, approvalRef: randomUUID() },
    ]),
    { code: '42501' },
  )

  const { key: discardedKey, receipt: discarded } = await recoverAfterWriter(api, owner, workId, 'COMMIT')
  assert.ok(discarded)
  assert.deepEqual(await recover(workId, discardedKey, ` ${question}\n`), discarded)
  await assert.rejects(recover(workId, discardedKey, 'Changed fictional text.'), (error) => sqlState(error) === '23505')
  await owner.query("UPDATE sophia.project_members SET role='viewer' WHERE (project_id,actor_id)=($1,$2)", [
    projectId,
    admin,
  ])
  await assert.rejects(recover(workId, discardedKey), (error) => sqlState(error) === '42501')
  await owner.query("UPDATE sophia.project_members SET role='admin' WHERE (project_id,actor_id)=($1,$2)", [
    projectId,
    admin,
  ])
  assert.deepEqual(await recover(workId, discardedKey), discarded)
  await assemble(discarded.replyId!)
  await retire(projectId)
  const replacementRoute = 'ordinary-replacement-fixture'
  const replacement = await readyRuntime(projectId, replacementRoute)
  await activate(projectId, workId, replacementRoute, nextExpiry(), false)
  const { rows: replacementReadback } = await owner.query<{ ready: boolean; route: string }>(
    `SELECT r.state='active' AND e.state='active' AND sophia.runtime_unavailable(r) IS NULL AS ready,
      advertised.role->>'route' AS route
     FROM sophia.runtime_instances r JOIN sophia.executor_resources e ON (e.project_id,e.id)=(r.project_id,r.resource_id)
     CROSS JOIN LATERAL jsonb_array_elements(r.roles) advertised(role)
     WHERE (r.project_id,r.id)=($1,$2) AND advertised.role->>'id'='sophia-conversation-v1'
       AND advertised.role->'executor'=jsonb_build_object('execution','service','routeId',$3::text,'executorArtifactDigest',$4::text)`,
    [projectId, replacement.runtimeId, replacementRoute, artifact],
  )
  assert.deepEqual(replacementReadback, [{ ready: true, route: replacementRoute }])
  assert.equal(await genericCapability(projectId), null)
  const beforeReplacementSend = await stateOf()
  await assert.rejects(sendFinch(workId), (error) => sqlState(error) === '42501')
  assert.equal((await sendFinch(workId, discardedKey)).replyId, discarded.replyId)
  assert.deepEqual(await recover(workId, discardedKey), discarded)
  assert.equal(await recover(workId, missingKey), null)
  assert.deepEqual(await stateOf(), beforeReplacementSend)
  const denied = await dispatch(discarded.replyId!, 'native.create')
  assert.equal(denied.result, 'denied')
  assert.equal(denied.reason, 'Finch reply authority unavailable')

  const runtime = await readyRuntime(projectId, route)
  await activate(projectId, workId, route, nextExpiry(), true)
  const beforeReboundRecovery = await stateOf()
  assert.equal(await recover(workId, missingKey), null)
  assert.deepEqual(await stateOf(), beforeReboundRecovery)
  const key = randomUUID()
  const admitted = await sendFinch(workId, key)
  assert.deepEqual(await finalState(admitted.replyId!), { state: 'pending', reason: null })
  assert.equal((await sendFinch(workId, key)).replyId, admitted.replyId)
  await assemble(admitted.replyId!)
  const dispatched = await dispatch(admitted.replyId!, 'native.create')
  assert.equal(dispatched.result, 'dispatched')
  const {
    rows: [command],
  } = await owner.query<{ attempt_id: string }>('SELECT attempt_id FROM sophia.runtime_commands WHERE id=$1', [
    dispatched.commandId,
  ])
  const request = {
    commandId: dispatched.commandId,
    attemptId: command!.attempt_id,
    authorityEpoch: 1,
    leaseId: runtime.bridge,
  }
  assert.deepEqual(await runtime.request('conversation_claim', request), { result: 'first' })
  assert.deepEqual(await runtime.request('conversation_go', request), { result: 'go' })
  const reserveRequest = { ...request, ordinal: 1, call }
  const reservation = await runtime.request('conversation_reserve', reserveRequest)
  assert.equal(reservation?.state, 'reserved')
  assert.deepEqual(await runtime.request('conversation_reserve', reserveRequest), reservation)
  assert.equal(await signedCapability(workId), 'calls_exhausted')
  const afterExhaustion = await stateOf()
  assert.equal((await sendFinch(workId, key)).replyId, admitted.replyId)
  assert.deepEqual(await recover(workId, key), admitted)
  assert.equal(await recover(workId, missingKey), null)
  assert.deepEqual(await stateOf(), afterExhaustion)
  assert.equal(
    (
      await owner.query('SELECT count(*)::int AS n FROM sophia.conversation_reservations WHERE reply_id=$1', [
        admitted.replyId,
      ])
    ).rows[0]?.n,
    1,
  )

  await retire(projectId)
  assert.equal((await sendFinch(workId, key)).replyId, admitted.replyId)
  assert.deepEqual(await recover(workId, key), admitted)
  assert.equal(await recover(workId, missingKey), null)
  assert.deepEqual(await stateOf(), afterExhaustion)
  assert.deepEqual(await finalState((await send(otherWork.conversationId, true)).replyId!), {
    state: 'blocked',
    reason: 'replies_not_enabled',
  })
  await assert.rejects(activate(projectId, workId, route, nextExpiry(), true), { code: '55000' })
  await withActor(api, admin, 'write', (c) => withdrawConversationMessage(c, workId, admitted.messageId, randomUUID()))
  assert.equal((await finalState(admitted.replyId!))?.state, 'cancelled')
  assert.equal((await dispatch(admitted.replyId!, 'native.stop')).result, 'dispatched')
  const afterStop = await stateOf()
  await assert.rejects(sendFinch(workId, key), (error) => sqlState(error) === '40001')
  await assert.rejects(recover(workId, key), (error) => sqlState(error) === '40001')
  assert.equal(await recover(workId, missingKey), null)
  assert.deepEqual(await stateOf(), afterStop)
  assert.equal(
    (await owner.query('SELECT authority_epoch FROM sophia.work_attempts WHERE id=$1', [command!.attempt_id])).rows[0]
      ?.authority_epoch,
    '2',
  )
  const held = await owner.query<{ state: string; amount_price_micros: string }>(
    'SELECT state,amount_price_micros FROM sophia.conversation_reservations WHERE reply_id=$1',
    [admitted.replyId],
  )
  assert.ok(['reserved', 'uncertain'].includes(held.rows[0]!.state))
  assert.equal(held.rows[0]!.amount_price_micros, '75000')
  const originalScope = await owner.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM sophia.conversation_finch_scope WHERE lineage_id=$1',
    [bound.lineageId],
  )
  assert.equal(originalScope.rows[0]?.n, 1)

  const drift = await createProject()
  const driftRuntime = await readyRuntime(drift.projectId, route)
  await activate(drift.projectId, drift.workId, route, nextExpiry(), true)
  const drifted = await send(drift.workId, true)
  await assemble(drifted.replyId!)
  const driftDispatch = await dispatch(drifted.replyId!, 'native.create')
  const {
    rows: [driftCommand],
  } = await owner.query<{ attempt_id: string }>('SELECT attempt_id FROM sophia.runtime_commands WHERE id=$1', [
    driftDispatch.commandId,
  ])
  const driftRequest = {
    commandId: driftDispatch.commandId,
    attemptId: driftCommand!.attempt_id,
    authorityEpoch: 1,
    leaseId: driftRuntime.bridge,
  }
  assert.deepEqual(await driftRuntime.request('conversation_claim', driftRequest), { result: 'first' })
  assert.deepEqual(await driftRuntime.request('conversation_go', driftRequest), { result: 'go' })
  await owner.query("SELECT sophia.set_conversation_settings($1,'read_only','fixture-scope-drift')", [drift.projectId])
  await assert.rejects(driftRuntime.request('conversation_reserve', { ...driftRequest, ordinal: 1, call }), {
    code: '42501',
    message: 'Finch reply authority unavailable',
  })
  assert.equal(
    (
      await owner.query('SELECT count(*)::int AS n FROM sophia.conversation_reservations WHERE reply_id=$1', [
        drifted.replyId,
      ])
    ).rows[0]?.n,
    0,
  )
  assert.deepEqual(await driftRuntime.request('conversation_go', driftRequest), {
    result: 'refused',
    code: 'not_pending',
  })

  const expires = await createProject()
  await readyRuntime(expires.projectId, route)
  const deadline = new Date(Date.now() + 1_000)
  await activate(expires.projectId, expires.workId, route, deadline, true)
  await owner.query('SELECT pg_sleep(GREATEST(0,extract(epoch FROM ($1::timestamptz-clock_timestamp())))+0.01)', [
    deadline.toISOString(),
  ])
  assert.deepEqual(await finalState((await send(expires.workId, true)).replyId!), {
    state: 'blocked',
    reason: 'grant_expired',
  })
  await activate(expires.projectId, expires.workId, route, nextExpiry(), true)
  assert.equal((await finalState((await send(expires.workId, true)).replyId!))?.state, 'pending')

  const legacy = await createProject()
  await readyRuntime(legacy.projectId, 'legacy-conversation-fixture')
  await activate(legacy.projectId, legacy.workId, 'legacy-conversation-fixture', nextExpiry(), false)
  assert.equal(await genericCapability(legacy.projectId), null)
  assert.equal((await finalState((await send(legacy.workId, true)).replyId!))?.state, 'pending')
  assert.deepEqual(await activationHolds(), before)
})
