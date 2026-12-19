// The shipped signed routes, ordinary SQL role and fictional Finch records. No credential lookup or provider I/O.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { SignJWT } from 'jose'
import pg from 'pg'
import { createTestDatabase, seedProject } from '@sophia/test-support'
import { parseConversationStarted } from '@sophia/contracts/validate'
import { buildSignedApp } from './app.ts'
import { createActorVerifier } from './auth.ts'

test('signed live Work fails closed on missing or overprivileged installation and redacts private SQL fields', async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0201', assembler: false })
  const owner = new pg.Pool({ connectionString: db.ownerUrl })
  const pool = new pg.Pool({ connectionString: db.apiUrl })
  const issuer = 'http://127.0.0.1/auth/v1'
  const secret = randomBytes(32).toString('base64url')
  const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
  const stock = buildSignedApp({ pool, verifyActor, conversations: true }, null)
  const apps = [stock]
  t.after(async () => {
    await Promise.all(apps.map((app) => app.close()))
    await Promise.all([owner.end(), pool.end()])
    await db.drop()
  })

  const admin = randomUUID()
  const editor = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { title: 'Fictional Finch', admin, editors: [editor] })
  await owner.query("SELECT sophia.set_conversation_settings($1, 'enabled', 'Fictional Finch')", [projectId])
  const bearer = async (actor: string) =>
    'Bearer ' +
    (await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(actor)
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setExpirationTime('5m')
      .sign(Buffer.from(secret)))
  const authorization = await bearer(admin)
  const opened = await stock.inject({
    method: 'POST',
    url: '/api/v1/projects/' + projectId + '/conversations',
    headers: { authorization, 'idempotency-key': randomUUID() },
    payload: { title: 'Fictional Finch thread', text: 'A saved Team note.', askSophia: false },
  })
  assert.equal(opened.statusCode, 202)
  const { conversation } = parseConversationStarted(opened.json<unknown>())
  const scope = { actorId: admin, projectId, conversationId: conversation.id }
  const live = buildSignedApp({ pool, verifyActor, conversations: true, creativeFlowLiveWork: true }, scope)
  apps.push(live)
  const pilotPath = `/api/v1/projects/${projectId}/creative-flow-pilot`
  const pilot = await live.inject({ url: pilotPath, headers: { authorization } })
  assert.equal(pilot.statusCode, 200)
  assert.equal(pilot.headers['cache-control'], 'private, no-store')
  assert.deepEqual(pilot.json(), scope)
  const editorHeaders = { authorization: await bearer(editor) }
  assert.equal((await live.inject({ url: pilotPath, headers: editorHeaders })).statusCode, 403)
  assert.equal(
    (await live.inject({ url: `/api/v1/conversations/${conversation.id}/messages`, headers: editorHeaders }))
      .statusCode,
    200,
  )

  const resourcePath = '/api/v1/projects/' + projectId + '/creative-flow-live-resources'
  const askPath = '/api/v1/conversations/' + conversation.id + '/creative-flow-live-ask'
  const resourceId = randomUUID()
  const selectionRevision = '1:0'
  const ask = { text: 'What follows the Finch acknowledgment?', resourceId, selectionRevision }
  const headers = { authorization, 'idempotency-key': randomUUID() }
  assert.equal((await stock.inject('/ready')).statusCode, 200)
  assert.equal((await stock.inject({ url: resourcePath, headers })).statusCode, 404)
  assert.equal((await stock.inject({ method: 'POST', url: askPath, headers, payload: ask })).statusCode, 404)
  assert.equal((await live.inject('/ready')).statusCode, 503)
  assert.equal((await live.inject({ url: resourcePath })).statusCode, 401)
  assert.equal(
    (await live.inject({ method: 'POST', url: askPath, headers: { authorization }, payload: ask })).statusCode,
    422,
  )
  assert.equal(
    (await live.inject({ method: 'POST', url: askPath, headers: { 'idempotency-key': randomUUID() }, payload: ask }))
      .statusCode,
    401,
  )
  const forbiddenFields = { ...ask, secretRef: randomUUID(), payerAccountId: randomUUID(), modelMicros: 1 }
  assert.equal((await live.inject({ method: 'POST', url: askPath, headers, payload: forbiddenFields })).statusCode, 422)
  const reading = await live.inject({ url: resourcePath, headers })
  assert.equal(reading.statusCode, 503)
  assert.doesNotMatch(reading.body, /secretRef|qualificationRef|SELECT/)
  const changing = await live.inject({
    method: 'PUT',
    url: resourcePath,
    headers,
    payload: { action: 'connect', resourceId, selectionRevision },
  })
  assert.equal(changing.statusCode, 503)
  const denied = await live.inject({ method: 'POST', url: askPath, headers, payload: ask })
  assert.equal(denied.statusCode, 503)
  assert.match(denied.body, /Keep the draft/)
  assert.doesNotMatch(denied.body, /secretRef|SELECT|Finch acknowledgment/)
  // The installed 0198 writer and the signed admission ABI above are intact. Paid Ask requires 0202.
  await owner.query(
    await readFile(new URL('../../../db/migrations/0202_creative_flow_live_ask_metering.sql', import.meta.url), 'utf8'),
  )
  assert.equal((await live.inject('/ready')).statusCode, 200)
  const projection = await live.inject({ url: resourcePath, headers })
  assert.equal(projection.statusCode, 403)
  assert.doesNotMatch(projection.body, /secretRef|qualificationRef|SELECT/)
  await owner.query('GRANT EXECUTE ON FUNCTION sophia.read_creative_flow_resource(uuid,uuid) TO sophia_api')
  assert.equal((await live.inject('/ready')).statusCode, 503)
  assert.equal((await live.inject({ url: resourcePath, headers })).statusCode, 503)

  await owner.query("SELECT sophia.set_conversation_settings($1, 'read_only', 'Fictional Finch hold')", [projectId])
  assert.equal((await live.inject({ url: pilotPath, headers })).statusCode, 403)
  assert.equal((await live.inject({ url: resourcePath, headers })).statusCode, 403)
  assert.equal((await live.inject({ method: 'POST', url: askPath, headers, payload: ask })).statusCode, 403)
  assert.equal(
    (await stock.inject({ url: `/api/v1/conversations/${conversation.id}/messages`, headers })).statusCode,
    200,
  )
  await owner.query("SELECT sophia.set_conversation_settings($1, 'enabled', 'Fictional Finch reopen')", [projectId])
  assert.equal((await live.inject({ url: pilotPath, headers })).statusCode, 200)

  const archive = async (archived: boolean) =>
    stock.inject({
      method: 'POST',
      url: `/api/v1/projects/${projectId}/archive`,
      headers: { authorization, 'idempotency-key': randomUUID() },
      payload: { archived },
    })
  assert.equal((await archive(true)).statusCode, 200)
  assert.equal((await live.inject({ url: pilotPath, headers })).statusCode, 403)
  assert.equal((await live.inject({ method: 'POST', url: askPath, headers, payload: ask })).statusCode, 403)
  assert.equal((await archive(false)).statusCode, 200)
  assert.equal((await live.inject({ url: pilotPath, headers })).statusCode, 200)

  const counts = await owner.query<{ messages: number; replies: number; operations: number }>(
    `SELECT (SELECT count(*)::int FROM sophia.conversation_messages WHERE conversation_id=$1) AS messages,
     (SELECT count(*)::int FROM sophia.conversation_replies WHERE conversation_id=$1) AS replies,
     (SELECT count(*)::int FROM sophia.creative_flow_operations WHERE project_id=$2) AS operations`,
    [conversation.id, projectId],
  )
  assert.deepEqual(counts.rows, [{ messages: 1, replies: 0, operations: 0 }])

  const another = await stock.inject({
    method: 'POST',
    url: `/api/v1/projects/${projectId}/conversations`,
    headers: { authorization, 'idempotency-key': randomUUID() },
    payload: { title: 'Separate saved Work', text: 'Independent team note.', askSophia: false },
  })
  assert.equal(another.statusCode, 202)
  const { conversation: otherWork } = parseConversationStarted(another.json<unknown>())
  const otherAsk = await live.inject({
    method: 'POST',
    url: `/api/v1/conversations/${otherWork.id}/creative-flow-live-ask`,
    headers,
    payload: ask,
  })
  assert.equal(otherAsk.statusCode, 403)

  const editorPilot = buildSignedApp(
    { pool, verifyActor, conversations: true, creativeFlowLiveWork: true },
    { ...scope, actorId: editor },
  )
  apps.push(editorPilot)
  assert.equal((await editorPilot.inject({ url: pilotPath, headers: editorHeaders })).statusCode, 200)
  const leave = await stock.inject({
    method: 'POST',
    url: `/api/v1/projects/${projectId}/leave`,
    headers: { ...editorHeaders, 'idempotency-key': randomUUID() },
    payload: {},
  })
  assert.equal(leave.statusCode, 200)
  assert.equal((await editorPilot.inject({ url: pilotPath, headers: editorHeaders })).statusCode, 403)
  assert.equal(
    (
      await editorPilot.inject({
        method: 'POST',
        url: askPath,
        headers: { ...headers, ...editorHeaders },
        payload: ask,
      })
    ).statusCode,
    403,
  )

  const erased = await stock.inject({
    method: 'POST',
    url: `/api/v1/conversations/${conversation.id}/erasure`,
    headers,
  })
  assert.equal(erased.statusCode, 202)
  assert.equal((await live.inject({ url: pilotPath, headers })).statusCode, 403)
  assert.equal((await live.inject({ method: 'POST', url: askPath, headers, payload: ask })).statusCode, 403)
})
