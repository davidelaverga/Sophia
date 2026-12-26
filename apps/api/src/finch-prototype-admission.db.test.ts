import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { it } from 'node:test'
import { SignJWT } from 'jose'
import { createPool } from '@sophia/persistence'
import { createTestDatabase, seedProject } from '@sophia/test-support'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'
import { passesFinchPrototypeCatalog } from './finch-prototype-catalog.ts'
import {
  asPrototypeRecord,
  finchPrototypeCutoff,
  prototypeAuthorityFromEnv,
  prototypeDigest,
  qualifyPrototype,
} from './finch-prototype-authority.ts'
import { finchTestSender, prototypeTestAuthority, provisionFinchTestSender } from './finch-prototype-testing.ts'
import { stockRefuses, withStockServer } from './stock-server.testing.ts'

const issuer = 'http://127.0.0.1:9999/auth/v1'
const secret = 'fictional-finch-prototype-operator-admission'
const refuse = /prototype_host_unqualified/
const signed = (actor: string) =>
  new SignJWT({ role: 'authenticated' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setSubject(actor)
    .setExpirationTime('5m')
    .sign(Buffer.from(secret))

async function openWork(db: Awaited<ReturnType<typeof createTestDatabase>>, actor: string, projectId: string) {
  const pool = createPool(db.apiUrl)
  const app = buildApp({
    pool,
    verifyActor: createActorVerifier({ issuer, audience: 'authenticated', secret }),
    conversations: true,
  })
  try {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/projects/' + projectId + '/conversations',
      headers: { authorization: 'Bearer ' + (await signed(actor)), 'idempotency-key': randomUUID() },
      payload: {
        title: 'Fictional Finch',
        text: 'Keep the vessel and shore handoff on the signed Work thread.',
        askSophia: false,
      },
    })
    assert.equal(response.statusCode, 202, response.body)
    return response.json<{ conversation: { id: string } }>().conversation.id
  } finally {
    await app.close()
    await pool.end()
  }
}

it('keeps Prototype off without exact catalog, enrolled authority, pilot and fresh measured command scope', async (t) => {
  const db = await createTestDatabase(undefined, { assembler: false })
  const owner = createPool(db.ownerUrl)
  t.after(async () => {
    await owner.end()
    await db.drop()
    const admin = createPool(db.ownerUrl.replace(/\/[^/]+$/, '/postgres'))
    try {
      await admin.query('DROP ROLE IF EXISTS ' + finchTestSender)
    } finally {
      await admin.end()
    }
  })
  const actor = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { admin: actor })
  await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','fixture:finch-work')", [projectId])
  const conversationId = await openWork(db, actor, projectId)
  const { rows: databaseRows } = await owner.query<{ name: string }>('SELECT quote_ident(current_database()) AS name')
  const database = databaseRows[0]?.name
  assert.ok(database)
  // Catalog rendering must be stable when new API sessions inherit these database defaults.
  await owner.query(`ALTER DATABASE ${database} SET TimeZone TO 'Europe/Rome'`)
  await owner.query(`ALTER DATABASE ${database} SET DateStyle TO 'SQL, DMY'`)

  const authority = await prototypeTestAuthority()
  t.after(() => authority.close())
  const env = {
    SOPHIA_API_DATABASE_URL: db.apiUrl,
    SUPABASE_JWT_ISSUER: issuer,
    SUPABASE_JWT_SECRET: secret,
    SOPHIA_CONVERSATIONS: 'on',
    SOPHIA_CREATIVE_FLOW_LIVE_RESEARCH: 'on',
    SOPHIA_SOURCED_EXPLORE: 'on',
    SOPHIA_CREATIVE_FLOW_PILOT_ACTOR_ID: actor,
    SOPHIA_CREATIVE_FLOW_PILOT_PROJECT_ID: projectId,
    SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: conversationId,
    ...authority.env,
  }
  await stockRefuses({ ...env, SOPHIA_FINCH_PROTOTYPE_AUTHORITY_ED25519: '' }, refuse)
  await stockRefuses(env, refuse)
  await provisionFinchTestSender(owner)
  const api = createPool(db.apiUrl)
  try {
    assert.equal(await passesFinchPrototypeCatalog(api), true, 'funded catalog')
  } finally {
    await api.end()
  }
  if (Date.now() + 5000 >= finchPrototypeCutoff) {
    await stockRefuses(env, refuse)
    return
  }
  const credentials = prototypeAuthorityFromEnv(env)
  assert.ok(credentials)
  await qualifyPrototype(
    credentials,
    { actorId: actor, projectId, conversationId },
    { action: 'startup', grantId: null, requestSha256: null, target: null },
  )
  await stockRefuses({ ...env, SOPHIA_CREATIVE_FLOW_PILOT_CONVERSATION_ID: randomUUID() }, refuse)
  authority.state.badSignature = true
  await stockRefuses(env, refuse)
  authority.state.badSignature = false

  await withStockServer(env, async (origin) => {
    const authorization = 'Bearer ' + (await signed(actor))
    const project = '/api/v1/projects/' + projectId
    const create = project + '/native-interactive-runs'
    const revision = project + '/explore/sessions/' + randomUUID() + '/versions/' + randomUUID() + '/revisions'
    const hash = prototypeDigest('fictional request hash')
    const root = {
      missionRevision: 1,
      decisionId: randomUUID(),
      decisionRevision: 1,
      grantId: authority.state.grants.b1,
      termsId: hash,
    }
    const source = {
      versionId: randomUUID(),
      sourceId: randomUUID(),
      sha256: hash,
      citationA: randomUUID(),
      citationB: randomUUID(),
    }
    const child = {
      ...root,
      grantId: authority.state.grants.b2,
      feedbackId: randomUUID(),
      expectedLineageRevision: 1,
      manifestSha256: hash,
      entrySha256: hash,
      bindingSha256: hash,
    }
    const post = (path: string, payload: object, auth = authorization) =>
      fetch(origin + path, {
        method: 'POST',
        headers: { authorization: auth, 'idempotency-key': randomUUID(), 'content-type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(6000),
      })
    assert.equal((await fetch(origin + '/ready')).status, 200)
    assert.equal((await post(create, root)).status, 503)
    const refusedActor = await post(create, { ...root, sourcedInput: source }, 'Bearer ' + (await signed(randomUUID())))
    assert.equal(refusedActor.status, 403)
    assert.equal((await post(create, { ...root, sourcedInput: source, grantId: child.grantId })).status, 503)
    assert.equal((await post(revision, { ...child, grantId: root.grantId })).status, 503)

    // The operator gate permits the exact lane and PostgreSQL independently rejects the missing Brief and feedback.
    const realCreate = await post(create, { ...root, sourcedInput: source })
    const realRevision = await post(revision, child)
    assert.equal(realCreate.status, 409, await realCreate.text())
    assert.equal(realRevision.status, 422, await realRevision.text())
    assert.equal(asPrototypeRecord(authority.challenges.at(-1)?.target).bindingSha256, hash)

    for (const defect of ['stale', 'mismatch', 'unavailable', 'replay'] as const) {
      authority.state[defect] = true
      assert.equal((await post(create, { ...root, sourcedInput: source })).status, 503, defect)
      assert.equal((await post(revision, child)).status, 503, defect)
      assert.equal((await fetch(origin + '/ready')).status, 503, defect)
      authority.state[defect] = false
    }
    await owner.query('ALTER TABLE sophia.creative_flow_operations DISABLE TRIGGER creative_flow_finch_hold_guard')
    assert.equal((await post(create, { ...root, sourcedInput: source })).status, 503)
    const { rows } = await owner.query('SELECT count(*)::int AS runs FROM sophia.native_interactive_runs')
    assert.deepEqual(rows, [{ runs: 0 }])
  })
})
