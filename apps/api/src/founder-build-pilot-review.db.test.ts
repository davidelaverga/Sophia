import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { it } from 'node:test'
import { SignJWT } from 'jose'
import { createPool, startConversation, withActor } from '@sophia/persistence'
import { createTestDatabase, seedProject } from '@sophia/test-support'
import { buildSignedApp } from './app.ts'
import { createActorVerifier } from './auth.ts'

const issuer = 'http://127.0.0.1:9999/auth/v1'
const secret = 'fixture-build-review-pilot-signing-secret'
const bearer = async (actor: string) =>
  `Bearer ${await new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setSubject(actor)
    .setExpirationTime('5m')
    .sign(Buffer.from(secret))}`

it('lets the addressed reviewer reach the Build grant check and keeps all other pilot routes founder-only', async (t) => {
  const db = await createTestDatabase(undefined, { assembler: false })
  const pool = createPool(db.apiUrl)
  const owner = createPool(db.ownerUrl)
  t.after(async () => {
    await Promise.all([pool.end(), owner.end()])
    await db.drop()
  })
  const founder = randomUUID()
  const reviewer = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { admin: founder, viewers: [reviewer] })
  await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','fixture:build-work')", [projectId])
  const openWork = () =>
    withActor(pool, founder, 'write', (client) =>
      startConversation(
        client,
        projectId,
        randomUUID(),
        { title: 'Fictional Finch', text: 'Review the exact return.', askSophia: false },
        'Finch founder',
      ),
    )
  const { conversationId } = await openWork()
  const { conversationId: otherWork } = await openWork()
  const app = buildSignedApp(
    {
      pool,
      conversations: true,
      founderBuildHandoff: true,
      verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }),
    },
    { actorId: founder, projectId, conversationId: conversationId },
  )
  t.after(() => app.close())
  const headers = { authorization: await bearer(reviewer), 'idempotency-key': randomUUID() }
  const project = `/api/v1/projects/${projectId}`
  const base = `${project}/explore/sessions/${randomUUID()}/handoff/${randomUUID()}`
  const transfer = `${base}/transfers/${randomUUID()}`
  const review = `${transfer}/returns/${randomUUID()}/verification`
  const exact = `${review}?conversationId=${conversationId}`

  assert.equal((await app.inject({ url: exact })).statusCode, 401)
  const denied = await app.inject({ url: exact, headers })
  assert.equal(denied.statusCode, 404, denied.body)
  assert.equal(denied.headers['cache-control'], 'private, no-store')
  assert.equal(
    (
      await app.inject({
        method: 'POST',
        url: exact,
        headers,
        payload: { expectedRevision: 4, evidenceId: randomUUID(), evidenceSha256: 'a'.repeat(64), outcome: 'passed' },
      })
    ).statusCode,
    404,
  )
  for (const url of [
    review,
    `${review}?conversationId=${otherWork}`,
    exact + '&actorId=' + founder,
    transfer + '/verification',
    transfer + '/bundle',
    base + '/destination',
    project + '/creative-flow-pilot',
  ]) {
    assert.equal((await app.inject({ url, headers })).statusCode, 403, url)
  }
  assert.equal((await app.inject({ method: 'HEAD', url: exact, headers })).statusCode, 403)
  const ownerScope = await app.inject({
    url: project + '/creative-flow-pilot',
    headers: { authorization: await bearer(founder) },
  })
  assert.equal(ownerScope.statusCode, 200, ownerScope.body)
  assert.deepEqual(ownerScope.json(), { actorId: founder, projectId, conversationId: conversationId })
  await owner.query("SELECT sophia.set_conversation_settings($1,'read_only','fixture:build-work')", [projectId])
  assert.equal((await app.inject({ url: exact, headers })).statusCode, 403)
})
