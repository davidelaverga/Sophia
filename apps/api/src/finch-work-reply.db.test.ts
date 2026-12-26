import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { parseConversationStarted } from '@sophia/contracts/validate'
import { createTestDatabase, registerRuntime, seedProject } from '@sophia/test-support'
import { SignJWT } from 'jose'
import pg from 'pg'
import { buildSignedApp } from './app.ts'
import { createActorVerifier } from './auth.ts'

const finchRoute = 'conversation-service-finch-sol-medium-v1'
const digest = 'a'.repeat(64)

async function readyReplyRuntime(
  ownerUrl: string,
  api: pg.Pool,
  {
    projectId,
    actorId,
    runtimeUnitId,
    route,
  }: {
    projectId: string
    actorId: string
    runtimeUnitId: string
    route: string
  },
) {
  const rt = await registerRuntime(ownerUrl, { projectId, admin: actorId, runtimeUnitId })
  const tokenHash = createHash('sha256').update(rt.token).digest()
  const bridge = randomUUID()
  await api.query('SELECT sophia.runtime_hello($1,$2,$3,$4::jsonb)', [
    tokenHash,
    rt.runtimeUnitId,
    bridge,
    {
      protocolVersion: 1,
      roles: [
        {
          id: 'sophia-conversation-v1',
          route,
          presetDigest: 'fictional',
          ...(route === finchRoute
            ? { executor: { execution: 'service', routeId: route, executorArtifactDigest: digest } }
            : {}),
        },
      ],
    },
  ])
  await api.query('SELECT sophia.runtime_record_ready($1,$2,$3,$4::jsonb)', [
    tokenHash,
    rt.runtimeUnitId,
    bridge,
    { state: 'ready', reason: null, unrecovered: [] },
  ])
}

async function replyFootprint(owner: pg.Pool, projectId: string) {
  const { rows } = await owner.query<Record<string, number>>(
    `
    SELECT (SELECT count(*)::int FROM sophia.conversation_messages WHERE project_id=$1) AS messages,
      (SELECT count(*)::int FROM sophia.conversation_replies WHERE project_id=$1) AS replies,
      (SELECT count(*)::int FROM sophia.conversation_finch_admissions WHERE project_id=$1) AS admissions,
      (SELECT count(*)::int FROM sophia.conversation_requests WHERE project_id=$1) AS requests,
      (SELECT count(*)::int FROM sophia.commands WHERE project_id=$1) AS commands,
      (SELECT count(*)::int FROM sophia.outbox WHERE project_id=$1) AS outbox,
      (SELECT count(*)::int FROM sophia.conversation_reservations WHERE project_id=$1) AS reservations
  `,
    [projectId],
  )
  return rows[0]
}

test('installed Finch Work advisory, ordinary signed reply, Team and write fences with PG', async (t) => {
  const db = await createTestDatabase()
  const owner = new pg.Pool({ connectionString: db.ownerUrl })
  const api = new pg.Pool({ connectionString: db.apiUrl })
  const actorId = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { admin: actorId, title: 'Fictional Finch scope' })
  await owner.query("SELECT sophia.set_conversation_settings($1, 'enabled', 'Fictional Work')", [projectId])
  const issuer = 'http://127.0.0.1/auth/v1'
  const secret = randomBytes(32).toString('base64url')
  const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
  const stock = buildSignedApp({ pool: api, verifyActor, conversations: true }, null)
  const apps = [stock]
  t.after(async () => {
    await Promise.all(apps.map((app) => app.close()))
    await Promise.all([owner.end(), api.end()])
    await db.drop()
  })
  const authorization =
    'Bearer ' +
    (await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(actorId)
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setExpirationTime('5m')
      .sign(Buffer.from(secret)))
  const listPath = `/api/v1/projects/${projectId}/conversations`
  const headers = () => ({ authorization, 'idempotency-key': randomUUID() })
  const start = async (title: string) => {
    const receipt = await stock.inject({
      method: 'POST',
      url: listPath,
      headers: headers(),
      payload: { title, text: 'Team setup.', askSophia: false },
    })
    assert.equal(receipt.statusCode, 202, receipt.body)
    return parseConversationStarted(receipt.json<unknown>()).conversation.id
  }
  const conversationId = await start('Exact saved Work')
  const otherWork = await start('Another saved Work')
  const scope = { projectId, actorId, conversationId }
  const signed = buildSignedApp({ pool: api, verifyActor, conversations: true }, scope, true)
  apps.push(signed)
  assert.equal((await signed.inject('/ready')).statusCode, 200)

  const readReason = async () => {
    const result = await signed.inject({ url: listPath, headers: { authorization } })
    assert.equal(result.statusCode, 200, result.body)
    const { ask, askReason } = result.json<{ capability: { ask: string; askReason: string } }>().capability
    assert.equal(ask, 'unavailable')
    return askReason
  }
  assert.equal(await readReason(), 'finch_work_reply_only')
  await owner.query(
    'ALTER TABLE sophia.conversation_finch_admissions DISABLE TRIGGER conversation_finch_admission_kept',
  )
  assert.equal((await signed.inject('/ready')).statusCode, 503)
  assert.equal(await readReason(), 'finch_work_reply_only')
  await owner.query('ALTER TABLE sophia.conversation_finch_admissions ENABLE TRIGGER conversation_finch_admission_kept')
  assert.equal((await signed.inject('/ready')).statusCode, 200)

  await readyReplyRuntime(db.ownerUrl, api, {
    projectId,
    actorId,
    runtimeUnitId: 'fictional-finch-r52',
    route: finchRoute,
  })

  const setup = await owner.connect()
  try {
    await setup.query('BEGIN')
    await setup.query('SELECT sophia.conversation_new_lineage($1,$2::jsonb)', [
      projectId,
      {
        routeId: finchRoute,
        unit: 'usd',
        maxCallsPerReply: 1,
        totalCallCap: 1,
        replyPriceCapMicros: 75_000,
        totalPriceCapMicros: 75_000,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        subjects: [actorId],
        credentialRef: 'fictional-r52',
        ownerResourceRef: 'fictional-finch',
        approvalRef: randomUUID(),
      },
    ])
    const current = async () =>
      (
        await setup.query<{ lineage_id: string; grant_revision: string }>(
          'SELECT lineage_id, grant_revision FROM sophia.conversation_grants WHERE project_id=$1 AND current',
          [projectId],
        )
      ).rows[0]!
    const first = await current()
    await setup.query('SELECT sophia.conversation_pin_execution($1,$2::jsonb)', [
      projectId,
      {
        lineageId: first.lineage_id,
        execution: 'service',
        routeId: finchRoute,
        executorArtifactDigest: digest,
        approvalRef: randomUUID(),
      },
    ])
    const grant = await current()
    await setup.query('SELECT sophia.conversation_bind_finch_work($1,$2,$3,$4,$5,$6)', [
      projectId,
      conversationId,
      actorId,
      grant.lineage_id,
      grant.grant_revision,
      digest,
    ])
    await setup.query('COMMIT')
  } catch (error) {
    await setup.query('ROLLBACK')
    throw error
  } finally {
    setup.release()
  }

  assert.equal(await readReason(), 'finch_work_reply_ready')
  const discovery = await signed.inject({
    url: `/api/v1/projects/${projectId}/creative-flow-pilot`,
    headers: { authorization },
  })
  assert.equal(discovery.statusCode, 200, discovery.body)
  assert.deepEqual(discovery.json(), scope)
  assert.equal(discovery.headers['cache-control'], 'private, no-store')

  const send = (id: string, askSophia: boolean, key = headers()) =>
    signed.inject({
      method: 'POST',
      url: `/api/v1/conversations/${id}/messages`,
      headers: key,
      payload: { text: 'Fictional reply check.', askSophia },
    })
  assert.equal((await send(otherWork, true)).statusCode, 403)
  const legacyWrongWork = await stock.inject({
    method: 'POST',
    url: `/api/v1/conversations/${otherWork}/messages`,
    headers: headers(),
    payload: { text: 'Fictional stale-client Ask.', askSophia: true },
  })
  assert.equal(legacyWrongWork.statusCode, 202, legacyWrongWork.body)
  assert.equal(legacyWrongWork.json<{ reply: { state: string; reason: string } }>().reply.state, 'blocked')
  assert.equal(legacyWrongWork.json<{ reply: { reason: string } }>().reply.reason, 'replies_not_enabled')
  const team = await send(otherWork, false)
  assert.equal(team.statusCode, 202, team.body)
  assert.equal(team.json<{ sophia: string }>().sophia, 'not_asked')
  const originalKey = headers()
  const admitted = await send(conversationId, true, originalKey)
  assert.equal(admitted.statusCode, 202, admitted.body)
  assert.equal(admitted.json<{ reply: { state: string } }>().reply.state, 'pending')
  const replay = await send(conversationId, true, originalKey)
  assert.equal(replay.statusCode, 202, replay.body)
  assert.deepEqual(replay.json(), admitted.json())
  const admissions = await owner.query<{ count: number }>(
    'SELECT count(*)::int AS count FROM sophia.conversation_finch_admissions WHERE project_id=$1',
    [projectId],
  )
  assert.equal(admissions.rows[0]?.count, 1)
  const { rows: spending } = await owner.query(
    `SELECT g.unit,g.route_id,g.spent_calls::int,g.reserved_calls::int,g.uncertain_calls::int,
      (SELECT count(*)::int FROM sophia.conversation_reservations WHERE project_id=$1) AS reservations
     FROM sophia.conversation_grants g WHERE g.project_id=$1 AND g.current`,
    [projectId],
  )
  assert.deepEqual(spending, [
    {
      unit: 'usd',
      route_id: finchRoute,
      spent_calls: 0,
      reserved_calls: 0,
      uncertain_calls: 0,
      reservations: 0,
    },
  ])
  await owner.query('SELECT sophia.conversation_set_grant($1,$2::jsonb)', [
    projectId,
    {
      state: 'disabled',
      approvalRef: randomUUID(),
    },
  ])
  assert.equal(await readReason(), 'finch_work_reply_only')
  const ordinaryList = await stock.inject({ url: listPath, headers: { authorization } })
  assert.equal(ordinaryList.json<{ capability: { ask: string } }>().capability.ask, 'unavailable')
  const considered = admitted.json<{ message: { id: string }; reply: { id: string } }>()
  const receipt = (key = originalKey, text = 'Fictional reply check.') =>
    signed.inject({
      method: 'POST',
      url: `/api/v1/conversations/${conversationId}/messages/receipt`,
      headers: key,
      payload: { text, askSophia: true },
    })
  const assertOriginal = async () => {
    const recovered = await receipt()
    assert.equal(recovered.statusCode, 200, recovered.body)
    assert.equal(recovered.headers['cache-control'], 'private, no-store')
    const result = recovered.json<{ message: { id: string }; reply: { id: string } }>()
    assert.equal(result.message.id, considered.message.id)
    assert.equal(result.reply.id, considered.reply.id)
    const legacy = await send(conversationId, true, originalKey)
    assert.equal(legacy.statusCode, 202, legacy.body)
    assert.deepEqual(legacy.json(), result)
  }
  const retired = await replyFootprint(owner, projectId)
  await assertOriginal()
  assert.equal((await receipt(headers())).statusCode, 409)
  assert.deepEqual(await replyFootprint(owner, projectId), retired)

  const replacement = 'fictional-ordinary-replacement'
  await readyReplyRuntime(db.ownerUrl, api, {
    projectId,
    actorId,
    runtimeUnitId: 'replacement-r52',
    route: replacement,
  })
  await owner.query('SELECT sophia.conversation_new_lineage($1,$2::jsonb)', [
    projectId,
    {
      routeId: replacement,
      unit: 'usd',
      maxCallsPerReply: 1,
      totalCallCap: 1,
      replyPriceCapMicros: 75_000,
      totalPriceCapMicros: 75_000,
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      subjects: [actorId],
      credentialRef: 'fictional-ordinary',
      ownerResourceRef: 'fictional-replacement',
      approvalRef: randomUUID(),
    },
  ])
  const replacementList = await stock.inject({ url: listPath, headers: { authorization } })
  assert.equal(replacementList.json<{ capability: { ask: string } }>().capability.ask, 'available')
  const before = await replyFootprint(owner, projectId)
  const disabled = await stock.inject({
    method: 'POST',
    url: `/api/v1/conversations/${conversationId}/messages/receipt`,
    headers: originalKey,
    payload: { text: 'Fictional reply check.', askSophia: true },
  })
  assert.equal(disabled.statusCode, 403, disabled.body)
  assert.equal((await send(conversationId, true)).statusCode, 403)
  await assertOriginal()
  const missing = await receipt(headers())
  assert.equal(missing.statusCode, 409, missing.body)
  assert.equal(missing.json<{ code: string }>().code, 'invalid_state')
  const changed = await receipt(originalKey, 'Different wording.')
  assert.equal(changed.statusCode, 409, changed.body)
  assert.equal(changed.json<{ code: string }>().code, 'idempotency_conflict')
  assert.deepEqual(await replyFootprint(owner, projectId), before)
  const withdrawn = await signed.inject({
    method: 'POST',
    url: `/api/v1/conversations/${conversationId}/messages/${considered.message.id}/withdrawal`,
    headers: headers(),
  })
  assert.equal(withdrawn.statusCode, 202, withdrawn.body)
  assert.equal(withdrawn.json<{ message: { text: string | null } }>().message.text, null)
  const erased = await receipt()
  assert.equal(erased.statusCode, 409, erased.body)
  assert.equal(erased.json<{ code: string }>().code, 'request_erased')
  assert.doesNotMatch(erased.body, /Fictional reply check/)
})
