// Signed API compatibility before the optional Room support migration.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { it } from 'node:test'
import { SignJWT } from 'jose'
import { parseMissionContext } from '@sophia/contracts/validate'
import { createPool } from '@sophia/persistence'
import { createTestDatabase, seedProject } from '@sophia/test-support'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'

it('keeps readiness and legacy mission reads on the supported pre-0144 schema', async () => {
  const db = await createTestDatabase(undefined, { assembler: false, throughMigration: '0143' })
  const pool = createPool(db.apiUrl)
  const issuer = 'https://room-rollout.sophia.test/auth/v1'
  const secret = 'disposable-rollout-secret-at-least-32-bytes'
  const app = buildApp({ pool, verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }) })
  try {
    assert.equal((await app.inject('/ready')).statusCode, 200)
    const admin = randomUUID()
    const { projectId } = await seedProject(db.ownerUrl, { admin })
    const signed = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(admin)
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(new TextEncoder().encode(secret))
    const headers = { authorization: `Bearer ${signed}`, 'idempotency-key': randomUUID() }
    const mission = `/api/v1/projects/${projectId}/mission`
    const legacy = await app.inject({
      method: 'POST',
      url: `${mission}/entries`,
      headers,
      payload: { kind: 'observation', epistemic: 'reported', text: 'An ordinary note from the prior release.' },
    })
    assert.equal(legacy.statusCode, 202)
    const expanded = await app.inject({ url: `${mission}?names=1&roomOrigins=1`, headers })
    assert.equal(expanded.statusCode, 503)
    assert.equal(expanded.json<{ code: string }>().code, 'projection_unavailable')
    const save = await app.inject({
      method: 'POST',
      url: `${mission}/entries/from-room/${randomUUID()}`,
      headers: { ...headers, 'idempotency-key': randomUUID() },
      payload: { expectedRevision: 1 },
    })
    assert.equal(save.statusCode, 503)
    assert.equal(save.json<{ code: string }>().code, 'projection_unavailable')
    const read = await app.inject({ url: `${mission}?names=1`, headers })
    assert.equal(read.statusCode, 200)
    assert.deepEqual(
      parseMissionContext(read.json()).entries.map((note) => note.text),
      ['An ordinary note from the prior release.'],
    )
  } finally {
    await app.close()
    await pool.end()
    await db.drop()
  }
})
