import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { startConversation, withActor } from '@sophia/persistence'
import { SignJWT } from 'jose'
import type pg from 'pg'
import { buildSignedApp } from '../../app.ts'
import { createActorVerifier } from '../../auth.ts'
import { fullBuildReviewPath } from '../../routes/founder-build-handoff.ts'

interface Fixture {
  owner: pg.Pool
  pool: pg.Pool
  projectId: string
  founder: string
  issuer: string
  secret: string
}

function openReviewWork(pool: pg.Pool, projectId: string, founder: string) {
  return withActor(pool, founder, 'write', (client) =>
    startConversation(
      client,
      projectId,
      randomUUID(),
      {
        title: 'Fictional Finch Build',
        text: 'Review the exact returned transfer.',
        askSophia: false,
      },
      'Finch founder',
    ),
  )
}

export async function assertBuildPilotReviewSnapshot(
  { owner, pool, projectId, founder, issuer, secret }: Fixture,
  path: string,
  reviewer: string,
) {
  const setWork = (state: 'enabled' | 'read_only') =>
    owner.query("SELECT sophia.set_conversation_settings($1,$2,'fixture:signed-review-read')", [projectId, state])
  await setWork('enabled')
  const { conversationId } = await openReviewWork(pool, projectId, founder)
  const app = buildSignedApp(
    {
      pool,
      conversations: true,
      founderBuildHandoff: true,
      verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }),
    },
    { actorId: founder, projectId, conversationId },
  )
  let revokeOnRead = false
  let revoked = false
  app.addHook('preHandler', async (req) => {
    if (
      !revokeOnRead ||
      req.method !== 'GET' ||
      req.actorId !== reviewer ||
      req.routeOptions.url !== fullBuildReviewPath
    )
      return
    // This hook runs after the founder preHandler completes and before the route starts the reviewer's transaction.
    await setWork('read_only')
    revoked = true
  })
  try {
    const token = await new SignJWT({ role: 'authenticated' })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuer(issuer)
      .setAudience('authenticated')
      .setSubject(reviewer)
      .setExpirationTime('5m')
      .sign(Buffer.from(secret))
    const read = () =>
      app.inject({ url: path + '?conversationId=' + conversationId, headers: { authorization: `Bearer ${token}` } })
    const allowed = await read()
    assert.equal(allowed.statusCode, 200, allowed.body)
    revokeOnRead = true
    const denied = await read()
    assert.ok(revoked, 'Work revocation committed before the reviewer transaction')
    assert.equal(denied.statusCode, 403, denied.body)
    assert.equal(denied.json<{ target?: unknown }>().target, undefined)
    revokeOnRead = false
    await setWork('enabled')
    const restored = await read()
    assert.equal(restored.statusCode, 200, restored.body)
    assert.deepEqual(restored.json(), allowed.json())
  } finally {
    await app.close()
  }
}
