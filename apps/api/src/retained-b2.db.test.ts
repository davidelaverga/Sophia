import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { parseConversationStarted } from '@sophia/contracts/validate'
import { createTestDatabase, seedProject } from '@sophia/test-support'
import { SignJWT } from 'jose'
import pg from 'pg'
import { buildSignedApp } from './app.ts'
import { createActorVerifier } from './auth.ts'

test('retained B2 is unavailable without an operator grant and never admits an archive upload', async (t) => {
  const db = await createTestDatabase()
  const owner = new pg.Pool({ connectionString: db.ownerUrl })
  const api = new pg.Pool({ connectionString: db.apiUrl })
  const actorId = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { admin: actorId, title: 'Fictional owner' })
  await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','Fictional Work')", [projectId])
  const issuer = 'http://127.0.0.1/auth/v1'
  const secret = randomBytes(32).toString('base64url')
  const opts = {
    pool: api,
    verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }),
    conversations: true,
  }
  const stock = buildSignedApp(opts, null)
  const apps = [stock]
  t.after(async () => {
    await Promise.all(apps.map((app) => app.close()))
    await Promise.all([owner.end(), api.end()])
    await db.drop()
  })
  const auth = async (id: string, anonymous = false) =>
    'Bearer ' +
    (await new SignJWT({ role: 'authenticated', is_anonymous: anonymous })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(id)
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setExpirationTime('5m')
      .sign(Buffer.from(secret)))
  const authorization = await auth(actorId)
  const created = await stock.inject({
    method: 'POST',
    url: `/api/v1/projects/${projectId}/conversations`,
    headers: { authorization, 'idempotency-key': randomUUID() },
    payload: { title: 'Owner Work', text: 'Fictional selection', askSophia: false },
  })
  assert.equal(created.statusCode, 202)
  const conversationId = parseConversationStarted(created.json<unknown>()).conversation.id
  const scope = { projectId, conversationId, actorId }
  const signed = buildSignedApp(opts, scope)
  apps.push(signed)
  const url = `/api/v1/projects/${projectId}/explore/retained-b2/${conversationId}`
  const headers = { authorization }
  assert.equal((await stock.inject({ url, headers })).statusCode, 404)
  assert.equal((await signed.inject({ url })).statusCode, 401)
  for (const token of [await auth(randomUUID()), await auth(actorId, true)])
    assert.equal((await signed.inject({ url, headers: { authorization: token } })).statusCode, 403)
  for (const id of [projectId, conversationId])
    assert.equal((await signed.inject({ url: url.replace(id, randomUUID()), headers })).statusCode, 403)
  const unavailable = await signed.inject({ url, headers })
  assert.equal(unavailable.statusCode, 422)
  assert.equal(unavailable.headers['cache-control'], 'private, no-store')
  const post = await signed.inject({
    method: 'POST',
    url: url + '/view',
    headers: { authorization, 'idempotency-key': randomUUID() },
    payload: { versionId: randomUUID(), manifestSha256: 'a'.repeat(64), grantId: randomUUID(), html: 'uploaded' },
  })
  assert.equal(post.statusCode, 422)
  const enrollment = "SELECT sophia.enroll_retained_b2($1,$2,$3,now()+interval '10 minutes','{}','{}')"
  for (const connection of [owner, api])
    await assert.rejects(connection.query(enrollment, [projectId, conversationId, actorId]), { code: '42501' })
  await assert.rejects(api.query('SELECT * FROM sophia.retained_b2_grants'), { code: '42501' })
  const purge = 'SELECT sophia.purge_retained_b2($1,$2,$3) AS removed'
  const target = [projectId, conversationId, randomUUID()]
  await assert.rejects(api.query(purge, target), { code: '42501' })
  assert.equal((await owner.query<{ removed: boolean }>(purge, target)).rows[0]?.removed, false)
  const erased = await signed.inject({
    method: 'POST',
    url: `/api/v1/conversations/${conversationId}/erasure`,
    headers: { authorization, 'idempotency-key': randomUUID() },
  })
  assert.equal(erased.statusCode, 202)
  const grants = await owner.query<{ n: number }>('SELECT count(*)::int AS n FROM sophia.retained_b2_grants')
  assert.equal(grants.rows[0]?.n, 0)
})
