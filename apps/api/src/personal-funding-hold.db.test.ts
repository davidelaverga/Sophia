import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as pause } from 'node:timers/promises'
import { it } from 'node:test'
import type { FastifyInstance } from 'fastify'
import { SignJWT } from 'jose'
import pg from 'pg'
import {
  parsePersonalAnswerReceipt,
  parsePersonalReceipt,
  parsePersonalSpace,
  parseProjectList,
} from '@sophia/contracts/validate'
import { createPool, withActor } from '@sophia/persistence'
import { createTestDatabase, seedProject } from '@sophia/test-support'
import { buildApp } from './app.ts'
import { createActorVerifier } from './auth.ts'
import { personalCompanionFrom } from './companion-config.ts'
import { liveCompanion, liveSettings, PERSONAL_ROLE_DIGEST, type PersonalLlm } from './companion-live.ts'

const issuer = 'http://localhost/fictional-m2-owner'
const secret = 'fixture signing value only, with no account'
const verifyActor = createActorVerifier({ issuer, audience: 'authenticated', secret })
const message = (text: string) => ({ answerContract: 'personal_answer_v1', text })

async function request(
  app: FastifyInstance,
  url: string,
  who: string,
  payload?: Record<string, unknown>,
  { key = randomUUID(), epoch = 0 }: { key?: string | undefined; epoch?: number } = {},
) {
  const token = await new SignJWT({ role: 'authenticated', email: 'fictional-owner@example.test' })
    .setSubject(who)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(issuer)
    .setAudience('authenticated')
    .setExpirationTime('5m')
    .sign(new TextEncoder().encode(secret))
  return app.inject({
    method: payload === undefined ? 'GET' : 'POST',
    url,
    headers: {
      authorization: `Bearer ${token}`,
      'idempotency-key': key,
      'x-sophia-personal-epoch': String(epoch),
    },
    ...(payload === undefined ? {} : { payload }),
  })
}

it('holds existing and new payers on upgrade, refuses a fresh Personal call and recovers a kept reply', async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0156' })
  const operator = new pg.Pool({ connectionString: db.ownerUrl })
  const apiPool = createPool(db.apiUrl)
  const fixture: { app?: FastifyInstance } = {}
  t.after(async () => {
    await fixture.app?.close()
    await apiPool.end()
    await operator.end()
    await db.drop()
  })
  const person = randomUUID()
  const member = randomUUID()
  const { projectId } = await seedProject(db.ownerUrl, { title: 'Fictional project', admin: person, editors: [member] })
  const payer = 'private-test-funding'
  const launch = async (callId: string) =>
    withActor(apiPool, person, 'write', async (c) => {
      await c.query('SELECT sophia.begin_companion_call($1)', [callId])
      const { rows } = await c.query<{ outcome: string }>(
        'SELECT sophia.reserve_personal_companion($1,$2,$3,100) AS outcome',
        [callId, payer, 'private-test-route'],
      )
      return rows[0]?.outcome
    })
  await operator.query(
    'INSERT INTO sophia.personal_companion_payers (payer,owner_id,allowance_micros) VALUES ($1,$2,1000)',
    [payer, person],
  )
  // The earlier app settled an actual bound reply, then lost the write of the user's conversation response.
  const key = randomUUID()
  const text = 'Fictional earlier question'
  const turn = await withActor(apiPool, person, 'write', async (c) => {
    const written = await c.query<{ receipt: unknown }>('SELECT sophia.send_personal_turn($1,$2) AS receipt', [
      key,
      text,
    ])
    const receipt = parsePersonalReceipt(written.rows[0]?.receipt)
    assert.ok(receipt.turnId)
    const claimed = await c.query<{ claim: string }>('SELECT sophia.claim_personal_reply($1) AS claim', [
      receipt.turnId,
    ])
    const callId = randomUUID()
    await c.query('SELECT sophia.begin_companion_call($1)', [callId])
    const reserved = await c.query<{ outcome: string }>(
      'SELECT sophia.reserve_personal_answer($1,$2,$3,100,$4,$5) AS outcome',
      [callId, payer, 'private-test-route', receipt.turnId, claimed.rows[0]?.claim],
    )
    assert.equal(reserved.rows[0]?.outcome, 'reserved')
    await c.query('SELECT sophia.settle_personal_companion_answer($1,7,$2,$3,NULL)', [
      callId,
      '{"inputTokens":1,"outputTokens":1}',
      'Saved private reply',
    ])
    return receipt
  })
  await operator.query(
    "UPDATE sophia.personal_turns SET asked_at=now()-interval '3 minutes', answering_since=now()-interval '3 minutes' WHERE id=$1",
    [turn.turnId],
  )
  await operator.query(readFileSync('db/migrations/0157_personal_new_dispatch_hold.sql', 'utf8'))
  await operator.query(
    'INSERT INTO sophia.personal_companion_payers (payer,owner_id,allowance_micros) VALUES ($1,$2,2000)',
    ['new-private-test-funding', person],
  )
  const { rows } = await operator.query(
    'SELECT owner_id,allowance_micros::int AS cap,new_dispatch_held AS held FROM sophia.personal_companion_payers ORDER BY cap',
  )
  assert.deepEqual(rows, [
    { owner_id: person, cap: 1000, held: true },
    { owner_id: person, cap: 2000, held: true },
  ])
  await assert.rejects(apiPool.query('UPDATE sophia.personal_companion_payers SET new_dispatch_held=false'), {
    code: '42501',
  })
  assert.equal(await launch(randomUUID()), 'not_admitted')

  const configured = await personalCompanionFrom(
    {
      SOPHIA_COMPANION: 'live',
      SOPHIA_PERSONAL_COMPANION: JSON.stringify({
        routeId: 'private-test-route',
        owner: person,
        payer,
        roleDigest: PERSONAL_ROLE_DIGEST,
        call: { provider: 'private-test-provider', model: 'synthetic-personal', reasoningEffort: null, maxTokens: 512 },
        prices: { input: 0.1, cacheRead: 0, cacheWrite: 0, output: 0.5 },
        profile: { apiKeyEnv: 'FIXTURE_NO_PROVIDER_KEY' },
      }),
    },
    apiPool,
  )
  const service = buildApp({ pool: apiPool, verifyActor, companion: configured.companion })
  fixture.app = service
  const call = (url: string, who: string, payload?: Record<string, unknown>, requestKey?: string) =>
    request(service, url, who, payload, { key: requestKey })
  assert.equal((await service.inject({ url: '/ready' })).statusCode, 200)
  assert.equal(parsePersonalSpace((await call('/api/v1/personal', person)).json()).companion, 'unavailable')
  assert.equal((await call('/api/v1/personal/turns', person, { text: 'Refused fresh question' })).statusCode, 503)
  assert.deepEqual(parsePersonalReceipt((await call('/api/v1/personal/turns', person, { text }, key)).json()), turn)

  const retryUrl = `/api/v1/personal/turns/${turn.turnId}/retry`
  const retryKey = randomUUID()
  const rescued = await call(retryUrl, person, {}, retryKey)
  assert.equal(rescued.statusCode, 202, rescued.body)
  assert.equal((await call(retryUrl, person, {}, retryKey)).body, rescued.body)
  for (let i = 0; i < 50; i++) {
    const page = parsePersonalSpace((await call('/api/v1/personal', person)).json())
    if (page.turns.some((entry) => entry.text === 'Saved private reply')) break
    await pause(20)
  }
  const note = 'Fictional preference to keep conversations brief'
  assert.equal((await call('/api/v1/personal/notes', person, { text: note })).statusCode, 202)
  const after = parsePersonalSpace((await call('/api/v1/personal', person)).json())
  assert.deepEqual(
    after.turns.map((entry) => entry.text),
    [text, 'Saved private reply'],
  )
  assert.deepEqual(
    after.notes.map((entry) => entry.text),
    [note],
  )
  assert.deepEqual(parsePersonalSpace((await call('/api/v1/personal', member)).json()).turns, [])
  const projects = parseProjectList((await call('/api/v1/projects', member)).json()).projects
  assert.deepEqual(projects.find((project) => project.projectId === projectId)?.releases, [])
  assert.deepEqual(
    (await operator.query('SELECT state, used_micros::int AS cost FROM sophia.personal_companion_usage')).rows,
    [{ state: 'settled', cost: 7 }],
  )
})

it('recovers original A53 send, retry and cancellation receipts after a dispatch hold without waking a new call', async (t) => {
  const db = await createTestDatabase(undefined, { throughMigration: '0156' })
  const operator = new pg.Pool({ connectionString: db.ownerUrl })
  const pool = createPool(db.apiUrl)
  const apps: FastifyInstance[] = []
  t.after(async () => {
    await Promise.all(apps.map((app) => app.close()))
    await pool.end()
    await operator.end()
    await db.drop()
  })
  const owner = randomUUID()
  const stranger = randomUUID()
  const originalPayer = 'private-a53-paid'
  const queuedPayer = 'private-a53-queued'
  const enrol = (payer: string) =>
    operator.query('INSERT INTO sophia.personal_companion_payers(payer,owner_id,allowance_micros) VALUES($1,$2,1000)', [
      payer,
      owner,
    ])
  const rawSettings = (payer: string) =>
    JSON.stringify({
      routeId: 'private-test-route',
      owner,
      payer,
      roleDigest: PERSONAL_ROLE_DIGEST,
      call: { provider: 'private-test-provider', model: 'synthetic-personal', reasoningEffort: null, maxTokens: 512 },
      prices: { input: 0.1, cacheRead: 0, cacheWrite: 0, output: 0.5 },
      profile: { apiKeyEnv: 'FIXTURE_NO_PROVIDER_KEY' },
    })
  let preparations = 0
  const fixtureModel: PersonalLlm = {
    prepareCall: (config) => {
      preparations += 1
      return Promise.resolve({
        config,
        async *stream() {
          await pause(0)
          yield { type: 'text-delta', index: 0, text: 'Private fixture reply' }
          yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } }
          yield { type: 'finish', reason: { kind: 'stop' } }
        },
      })
    },
  }
  const installOld = (payer: string, ready: boolean) => {
    const live = liveCompanion(liveSettings(rawSettings(payer)), fixtureModel, pool)
    const app = buildApp({
      pool,
      verifyActor,
      personalAnswers: true,
      // Stop after the old HTTP admission in the pending fixture, before it takes its first claim.
      companion: ready ? live : { ...live, ready: () => Promise.resolve(false) },
    })
    apps.push(app)
    return app
  }
  const url = '/api/v1/personal/answers'
  const original = async (app: FastifyInstance, path: string, payload: Record<string, unknown>) => {
    const key = randomUUID()
    const res = await request(app, path, owner, payload, { key })
    assert.equal(res.statusCode, 202, res.body)
    return { key, body: res.body, receipt: parsePersonalAnswerReceipt(res.json()) }
  }

  await enrol(originalPayer)
  const oldLive = installOld(originalPayer, true)
  const settledRequest = message('Fictional settled request')
  const settled = await original(oldLive, url, settledRequest)
  assert.equal(settled.receipt.decision.outcome, 'admitted')
  for (let i = 0; i < 75; i++) {
    const rows = await operator.query('SELECT reply FROM sophia.personal_turns WHERE id=$1', [settled.receipt.turnId])
    if (rows.rows[0]?.reply === 'answered') break
    await pause(20)
  }
  assert.equal(preparations, 1)
  await oldLive.close()

  const oldQueued = installOld(queuedPayer, false)
  const heldRequest = message('Fictional first request without an admitted payer')
  const waiting = await original(oldQueued, url, heldRequest)
  const toCancel = await original(oldQueued, url, message('Fictional request to cancel'))
  assert.equal(waiting.receipt.decision.outcome, 'waiting')
  const cancelUrl = `${url}/${toCancel.receipt.inputId}/cancel`
  const decision = { expectedSeq: 1 }
  const cancelled = await original(oldQueued, cancelUrl, decision)
  assert.equal(cancelled.receipt.decision.outcome, 'cancelled')
  await enrol(queuedPayer)
  const retryUrl = `${url}/${waiting.receipt.inputId}/retry`
  const retried = await original(oldQueued, retryUrl, decision)
  assert.equal(retried.receipt.decision.outcome, 'admitted')
  const pendingRequest = message('Fictional pending request')
  const pending = await original(oldQueued, url, pendingRequest)
  assert.equal(pending.receipt.decision.outcome, 'admitted')
  await oldQueued.close()

  await operator.query(readFileSync('db/migrations/0157_personal_new_dispatch_hold.sql', 'utf8'))
  const configured = await personalCompanionFrom(
    { SOPHIA_COMPANION: 'live', SOPHIA_PERSONAL_COMPANION: rawSettings(originalPayer) },
    pool,
  )
  const app = buildApp({ pool, verifyActor, companion: configured.companion, personalAnswers: true })
  apps.push(app)
  const durable = async () =>
    (
      await operator.query<Record<string, string>>(
        `SELECT
    (SELECT count(*) FROM sophia.personal_spaces) AS spaces,
    (SELECT count(*) FROM sophia.personal_requests) AS requests,
    (SELECT count(*) FROM sophia.personal_input_decisions) AS decisions,
    (SELECT count(*) FROM sophia.personal_answer_launches) AS launches,
    (SELECT count(*) FROM sophia.personal_companion_usage) AS usage,
    (SELECT reply FROM sophia.personal_turns WHERE id=$1) AS settled,
    (SELECT reply FROM sophia.personal_turns WHERE id=$2) AS pending`,
        [settled.receipt.turnId, pending.receipt.turnId],
      )
    ).rows
  const before = await durable()
  assert.deepEqual(before, [
    { spaces: '1', requests: '6', decisions: '6', launches: '1', usage: '1', settled: 'answered', pending: 'pending' },
  ])
  for (const [path, body, prior] of [
    [url, message('  Fictional settled request  '), settled],
    [url, pendingRequest, pending],
    [url, heldRequest, waiting],
    [`${url}/urn:uuid:${waiting.receipt.inputId.toUpperCase()}/retry`, decision, retried],
    [cancelUrl, decision, cancelled],
  ] as const) {
    const replay = await request(app, path, owner, body, { key: prior.key })
    assert.equal(replay.statusCode, 202, replay.body)
    assert.equal(replay.body, prior.body)
  }

  const refusal = async (call: Parameters<typeof request>, expected: readonly [number, string]) => {
    const res = await request(...call)
    assert.equal(res.statusCode, expected[0], res.body)
    assert.equal(res.json<{ code: string }>().code, expected[1])
  }
  await refusal([app, url, owner, pendingRequest, { key: settled.key }], [409, 'idempotency_conflict'])
  await refusal([app, retryUrl, owner, { expectedSeq: 2 }, { key: retried.key }], [409, 'idempotency_conflict'])
  await refusal([app, retryUrl, owner, decision, { key: settled.key }], [409, 'idempotency_conflict'])
  await refusal([app, url, stranger, settledRequest, { key: settled.key }], [503, 'unavailable'])
  await refusal([app, retryUrl, stranger, decision, { key: retried.key }], [503, 'unavailable'])
  await refusal([app, url, owner, message('Fictional new request')], [503, 'unavailable'])
  await refusal([app, retryUrl, owner, decision], [503, 'unavailable'])
  assert.equal((await request(app, `${url}/${settled.receipt.inputId}/decisions`, owner)).statusCode, 200)
  await refusal([app, `${url}/${settled.receipt.inputId}/decisions`, stranger], [422, 'not_found'])
  assert.deepEqual(await durable(), before)

  const control = await request(app, `${url}/${pending.receipt.inputId}/control`, owner, {
    controlContract: 'personal_answer_control_v1',
    action: 'cancel',
    expectedRevision: 0,
  })
  assert.equal(control.statusCode, 202, control.body)
  assert.equal((await request(app, url, owner, pendingRequest, { key: pending.key })).body, pending.body)
  assert.equal((await request(app, '/api/v1/personal/erasure', owner, { confirm: 'delete' })).statusCode, 202)
  await refusal([app, url, owner, settledRequest, { key: settled.key }], [409, 'request_erased'])
  await refusal([app, url, owner, settledRequest, { key: settled.key, epoch: 1 }], [409, 'request_erased'])
  await refusal([app, retryUrl, owner, decision, { key: retried.key, epoch: 1 }], [409, 'request_erased'])
  assert.equal(preparations, 1)
})
