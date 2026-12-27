import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  parseConversationStarted,
  parseRetainedB2DigestReview,
  parseRetainedB2DigestView,
  parseRetainedB2DigestReceipt,
} from '@sophia/contracts/validate'
import { startConversation, withActor } from '@sophia/persistence'
import { createTestDatabase, seedProject } from '@sophia/test-support'
import { SignJWT } from 'jose'
import pg from 'pg'
import { buildSignedApp } from './app.ts'
import { createActorVerifier } from './auth.ts'

test('signed Work records one exact B2 digest, fences scope changes and erases its record', async (t) => {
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
  const url = `/api/v1/projects/${projectId}/explore/retained-b2-digest/${conversationId}`
  const headers = { authorization }
  assert.equal((await stock.inject({ url, headers })).statusCode, 404)
  assert.equal((await signed.inject({ url })).statusCode, 401)
  for (const token of [await auth(randomUUID()), await auth(actorId, true)])
    assert.equal((await signed.inject({ url, headers: { authorization: token } })).statusCode, 403)
  for (const id of [projectId, conversationId])
    assert.equal((await signed.inject({ url: url.replace(id, randomUUID()), headers })).statusCode, 403)
  const legacy = url.replace('retained-b2-digest', 'retained-b2')
  for (const oldPath of [legacy, legacy + '/view', legacy + '/bundle/' + randomUUID()]) {
    assert.equal((await signed.inject({ url: oldPath, headers })).statusCode, 404)
  }
  const get = () => signed.inject({ url, headers })
  const post = (path: 'view' | 'seal', payload: object, key = randomBytes(32).toString('hex')) =>
    signed.inject({
      method: 'POST',
      url: url + '/' + path,
      headers: { authorization, 'idempotency-key': key },
      payload,
    })
  const unavailable = await get()
  assert.equal(unavailable.statusCode, 422, unavailable.body)
  assert.equal(unavailable.json<{ code: string }>().code, 'not_found')
  assert.equal(unavailable.headers['cache-control'], 'private, no-store')

  const versionId = randomUUID()
  const packageSha256 = 'a'.repeat(64)
  const proof = { versionId, packageSha256 }
  const scopeValues = [projectId, conversationId, actorId, versionId, packageSha256]
  const enroll = "SELECT sophia.enroll_retained_b2_digest($1,$2,$3,now()+interval '10 minutes',$4,$5) AS id"
  const close = 'SELECT sophia.close_retained_b2_digest($1,$2,$3) AS disabled'
  await assert.rejects(owner.query(enroll, scopeValues), { code: '42501' })
  await assert.rejects(api.query(enroll, scopeValues), { code: '42501' })
  for (const table of ['grants', 'views', 'approvals']) {
    await assert.rejects(api.query('SELECT * FROM sophia.retained_b2_digest_' + table), { code: '42501' })
  }
  // Fictional scope and package stand in for the sealed private pin only in this disposable database.
  await owner.query(`CREATE OR REPLACE FUNCTION sophia.retained_b2_digest_matches(
   p_project uuid,p_work uuid,p_actor uuid,p_version uuid,p_digest text) RETURNS boolean
   LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
   SELECT (p_project,p_work,p_actor,p_version,p_digest) IS NOT DISTINCT FROM
    ('${projectId}'::uuid,'${conversationId}'::uuid,'${actorId}'::uuid,'${versionId}'::uuid,'${packageSha256}'::text)
   $$`)
  await assert.rejects(owner.query(enroll.replace('10 minutes', '61 minutes'), scopeValues), { code: '42501' })
  await assert.rejects(owner.query(enroll.replace('10 minutes', '-1 second'), scopeValues), { code: '42501' })
  const grant = (await owner.query<{ id: string }>(enroll, scopeValues)).rows[0]
  assert.ok(grant)
  await assert.rejects(api.query(close, [projectId, conversationId, grant.id]), { code: '42501' })
  assert.equal(
    (await owner.query<{ disabled: boolean }>(close, [projectId, randomUUID(), grant.id])).rows[0]?.disabled,
    false,
  )
  const initial = await get()
  assert.equal(initial.statusCode, 200)
  const review = parseRetainedB2DigestReview(initial.json<unknown>())
  assert.deepEqual(review, { ...proof, expiresAt: review.expiresAt, viewed: false, receipt: null })
  assert.deepEqual((await get()).json<unknown>(), review)
  assert.equal((await post('view', { ...proof, html: 'fictional content' })).statusCode, 422)
  assert.equal((await post('view', proof, randomUUID())).statusCode, 422)
  assert.equal((await post('view', { ...proof, versionId: randomUUID() })).statusCode, 409)
  assert.equal((await post('view', { ...proof, packageSha256: 'b'.repeat(64) })).statusCode, 409)
  assert.equal((await post('seal', { ...proof, viewId: randomUUID(), consent: true })).statusCode, 409)
  const viewKey = randomBytes(32).toString('hex')
  const viewBody = await post('view', proof, viewKey)
  assert.equal(viewBody.statusCode, 200)
  const view = parseRetainedB2DigestView(viewBody.json<unknown>())
  assert.deepEqual((await post('view', proof, viewKey)).json<unknown>(), view)
  assert.equal((await post('view', proof)).statusCode, 409)
  assert.deepEqual((await get()).json<unknown>(), { ...review, viewed: true })

  assert.equal((await post('seal', { ...proof, ...view, consent: false })).statusCode, 422)
  assert.equal((await post('seal', { ...proof, ...view, consent: true, reason: 'fictional content' })).statusCode, 422)
  const body = { ...proof, ...view, consent: true }
  assert.equal((await post('seal', body, viewKey)).statusCode, 409)
  const sealKey = randomBytes(32).toString('hex')
  const [seal, replay] = await Promise.all([post('seal', body, sealKey), post('seal', body, sealKey)])
  assert.equal(seal.statusCode, 200)
  assert.equal(replay.statusCode, 200)
  const receipt = parseRetainedB2DigestReceipt(seal.json<unknown>())
  assert.deepEqual(replay.json<unknown>(), receipt)
  assert.equal(receipt.viewId, view.viewId)
  assert.equal(receipt.packageSha256, packageSha256)
  assert.equal((await post('seal', body)).statusCode, 409)
  assert.equal((await get()).headers['cache-control'], 'private, no-store')
  assert.deepEqual((await get()).json<unknown>(), { ...review, viewed: true, receipt })
  const reopen = buildSignedApp(opts, scope)
  apps.push(reopen)
  assert.deepEqual((await reopen.inject({ url, headers })).json<unknown>(), { ...review, viewed: true, receipt })
  assert.equal((await signed.inject({ url: url + '/bundle/' + receipt.transferId, headers })).statusCode, 404)
  const stored = await owner.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM sophia.retained_b2_digest_approvals WHERE grant_id=$1 AND consent',
    [grant.id],
  )
  assert.equal(stored.rows[0]?.n, 1)
  await assert.rejects(
    owner.query("UPDATE sophia.retained_b2_digest_approvals SET request_key=repeat('c',64) WHERE grant_id=$1", [
      grant.id,
    ]),
    { code: '55000' },
  )
  await owner.query('UPDATE sophia.projects SET audience_revision=audience_revision+1 WHERE id=$1', [projectId])
  assert.equal((await get()).statusCode, 422)
  assert.equal((await post('seal', body, sealKey)).statusCode, 422)
  assert.equal(
    (await owner.query<{ disabled: boolean }>(close, [projectId, conversationId, grant.id])).rows[0]?.disabled,
    true,
  )
  assert.equal(
    (await owner.query<{ disabled: boolean }>(close, [projectId, conversationId, grant.id])).rows[0]?.disabled,
    false,
  )
  const erased = await signed.inject({
    method: 'POST',
    url: `/api/v1/conversations/${conversationId}/erasure`,
    headers: { authorization, 'idempotency-key': randomUUID() },
  })
  assert.equal(erased.statusCode, 202)
  for (const table of ['grants', 'views', 'approvals']) {
    const rows = await owner.query<{ n: number }>('SELECT count(*)::int AS n FROM sophia.retained_b2_digest_' + table)
    assert.equal(rows.rows[0]?.n, 0)
  }
})

test('0214 refuses an existing 0213 window without modifying its evidence', async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0213' })
  const owner = new pg.Pool({ connectionString: db.ownerUrl })
  const api = new pg.Pool({ connectionString: db.apiUrl })
  t.after(async () => {
    await Promise.all([owner.end(), api.end()])
    await db.drop()
  })
  const actorId = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { admin: actorId, title: 'Fictional legacy Work' })
  await owner.query("SELECT sophia.set_conversation_settings($1,'enabled','Fictional Work')", [projectId])
  const scope = await withActor(api, actorId, 'write', (client) =>
    startConversation(
      client,
      projectId,
      randomUUID(),
      { title: 'Legacy Work', text: 'Fictional setup', askSophia: false },
      'Fictional owner',
    ),
  )
  const { conversationId } = scope
  const created = await owner.query<{ id: string }>(
    `INSERT INTO sophia.retained_b2_grants(project_id,conversation_id,actor_id,membership_revision,
        settings_revision,erasure_revision,expires_at,metadata,files)
      VALUES($1,$2,$3,1,1,0,now()+interval '10 minutes','{"fixture":"metadata"}','{"fixture":"files"}')
      RETURNING id`,
    [projectId, conversationId, actorId],
  )
  const grant = created.rows[0]
  assert.ok(grant)
  const view = await owner.query<{ id: string }>(
    "INSERT INTO sophia.retained_b2_views(grant_id,request_key) VALUES($1,repeat('a',64)) RETURNING id",
    [grant.id],
  )
  assert.ok(view.rows[0])
  await owner.query(
    `INSERT INTO sophia.retained_b2_transfers(grant_id, view_id, request_key, receipt, bundle)
     VALUES($1,$2,repeat('b',64),'{"fixture":"receipt"}','{"fixture":"bundle"}')`,
    [grant.id, view.rows[0].id],
  )
  const legacyRows = () =>
    owner.query<{
      state: unknown
    }>(`SELECT jsonb_build_array(to_jsonb(g),to_jsonb(v),to_jsonb(t)) AS state
      FROM sophia.retained_b2_grants g JOIN sophia.retained_b2_views v ON v.grant_id=g.id
      JOIN sophia.retained_b2_transfers t ON t.grant_id=g.id`)
  const before = (await legacyRows()).rows
  assert.equal(before.length, 1)
  const candidate = readFileSync(new URL('../../../db/migrations/0214_retained_b2_digest.sql', import.meta.url), 'utf8')
  const session = await owner.connect()
  try {
    await assert.rejects(session.query(candidate), { code: '55000' })
  } finally {
    await session.query('ROLLBACK')
    session.release()
  }
  assert.deepEqual((await legacyRows()).rows, before)
  const functions = await owner.query<{ old: boolean; installed: boolean }>(
    `SELECT to_regprocedure('sophia.retained_b2_work(uuid,uuid,text,text,jsonb)') IS NOT NULL AS old,
            to_regprocedure('sophia.retained_b2_digest_work(uuid,uuid,text,text,jsonb)') IS NOT NULL AS installed`,
  )
  assert.deepEqual(functions.rows, [{ old: true, installed: false }])
})
