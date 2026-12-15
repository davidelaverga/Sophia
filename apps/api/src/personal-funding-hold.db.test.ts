import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as pause } from 'node:timers/promises'
import { it, type TestContext } from 'node:test'
import type { StreamChunk } from '@deepseek-ai/dsh-llm'
import type { FastifyInstance } from 'fastify'
import { SignJWT } from 'jose'
import pg from 'pg'
import {
  parsePersonalAnswerReceipt,
  parsePersonalReceipt,
  parsePersonalSpace,
  parseProjectList,
} from '@sophia/contracts/validate'
import {
  beginCompanionCall,
  claimPersonalReply,
  createPool,
  reservePersonalAnswer,
  retryPersonalTurn,
  sendPersonalTurn,
  settlePersonalCompanionAnswer,
  withActor,
} from '@sophia/persistence'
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

async function* ordinaryReply(): AsyncIterable<StreamChunk> {
  await pause(0)
  yield { type: 'text-delta', index: 0, text: 'Private fixture reply' }
  yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

async function mountedCompanion(
  t: TestContext,
  throughMigration?: string,
  respond: (attempt: number) => AsyncIterable<StreamChunk> = ordinaryReply,
) {
  const db = await createTestDatabase(undefined, throughMigration ? { throughMigration } : undefined)
  const operator = new pg.Pool({ connectionString: db.ownerUrl })
  const pool = createPool(db.apiUrl)
  const owner = randomUUID()
  const payer = 'private-test-mounted'
  const funded = await operator.query(
    'INSERT INTO sophia.personal_companion_payers(payer,owner_id,allowance_micros,new_dispatch_held) VALUES($1,$2,1000,false)',
    [payer, owner],
  )
  assert.equal(funded.rowCount, 1)
  let preparations = 0
  const model: PersonalLlm = {
    prepareCall: (config) => {
      const attempt = ++preparations
      return Promise.resolve({ config, stream: () => respond(attempt) })
    },
  }
  const apps: FastifyInstance[] = []
  function mount(who: string, configuredPayer: string): FastifyInstance {
    const settings = liveSettings(
      JSON.stringify({
        routeId: 'private-test-route',
        owner: who,
        payer: configuredPayer,
        roleDigest: PERSONAL_ROLE_DIGEST,
        call: { provider: 'private-test-provider', model: 'synthetic-personal', reasoningEffort: null, maxTokens: 512 },
        prices: { input: 0.1, cacheRead: 0.01, cacheWrite: 0.1, output: 0.5 },
        profile: { apiKeyEnv: 'FIXTURE_NO_PROVIDER_KEY' },
      }),
    )
    const app = buildApp({ pool, verifyActor, personalAnswers: true, companion: liveCompanion(settings, model, pool) })
    apps.push(app)
    return app
  }
  const app = mount(owner, payer)
  t.after(async () => {
    await Promise.all(apps.map((service) => service.close()))
    await pool.end()
    await operator.end()
    await db.drop()
  })
  return { app, owner, payer, operator, pool, mount, preparations: () => preparations }
}

it('a hold on a mounted payer removes live readiness and refuses new A10 and A53 writes before any input is kept', async (t) => {
  const { app, owner, payer, operator, pool, preparations } = await mountedCompanion(t)
  const send = '/api/v1/personal/turns'
  const answers = '/api/v1/personal/answers'
  const history = '/api/v1/personal'
  const text = 'Private existing question'
  const key = randomUUID()
  assert.equal(parsePersonalSpace((await request(app, history, owner)).json()).companion, 'live')
  const original = await request(app, send, owner, { text }, { key })
  assert.equal(original.statusCode, 202, original.body)
  let space = parsePersonalSpace((await request(app, history, owner)).json())
  for (let i = 0; i < 80 && !space.turns.some((turn) => turn.author === 'sophia'); i += 1) {
    await pause(20)
    space = parsePersonalSpace((await request(app, history, owner)).json())
  }
  assert.equal(space.turns.at(-1)?.text, 'Private fixture reply')
  assert.equal((await request(app, '/api/v1/personal/notes', owner, { text: 'My private note' })).statusCode, 202)
  const originalAnswerKey = randomUUID()
  const originalAnswer = await request(app, answers, owner, message('Private prior A53'), { key: originalAnswerKey })
  assert.equal(originalAnswer.statusCode, 202, originalAnswer.body)
  const priorAnswer = parsePersonalAnswerReceipt(originalAnswer.json())
  for (let i = 0; i < 80; i += 1) {
    const { rows } = await operator.query<{ reply: string }>('SELECT reply FROM sophia.personal_turns WHERE id=$1', [
      priorAnswer.turnId,
    ])
    if (rows[0]?.reply === 'answered') break
    await pause(20)
  }
  assert.equal(preparations(), 2)
  const unanswered = await withActor(pool, owner, 'write', async (c) => {
    const { rows } = await c.query<{ receipt: unknown }>('SELECT sophia.send_personal_turn($1,$2) AS receipt', [
      randomUUID(),
      'A private turn with no reply',
    ])
    return parsePersonalReceipt(rows[0]?.receipt)
  })
  await operator.query("UPDATE sophia.personal_turns SET asked_at=now()-interval '3 minutes' WHERE id=$1", [
    unanswered.turnId,
  ])
  await operator.query('UPDATE sophia.personal_companion_payers SET new_dispatch_held=true WHERE payer=$1', [payer])
  const held = await request(app, history, owner)
  const heldSpace = parsePersonalSpace(held.json())
  assert.equal(held.statusCode, 200)
  assert.equal(heldSpace.turns[0]?.text, text)
  assert.deepEqual(
    heldSpace.notes.map((note) => note.text),
    ['My private note'],
  )
  const controlled = await request(app, '/api/v1/personal/answer-controls/space', owner)
  const replay = await request(app, send, owner, { text }, { key })
  const replayAnswer = await request(app, answers, owner, message('Private prior A53'), { key: originalAnswerKey })
  const clash = await request(app, send, owner, { text: 'Different text' }, { key })
  const stranger = await request(app, send, randomUUID(), { text }, { key })
  const newTurn = await request(app, send, owner, { text: 'A new held A10' })
  const newAnswer = await request(app, answers, owner, message('A new held A53'))
  const retryTurn = await request(app, `${send}/${unanswered.turnId}/retry`, owner, {})
  assert.equal(retryTurn.statusCode, 503, retryTurn.body)
  const recorded = await operator.query<{ count: string }>(
    "SELECT count(*) FROM sophia.personal_turns WHERE body IN ('A new held A10','A new held A53')",
  )
  assert.deepEqual(
    {
      mode: heldSpace.companion,
      controlledMode: controlled.json<{ companion: string }>().companion,
      newTurn: newTurn.statusCode,
      newAnswer: newAnswer.statusCode,
      rows: recorded.rows[0]?.count,
    },
    { mode: 'unavailable', controlledMode: 'unavailable', newTurn: 503, newAnswer: 503, rows: '0' },
  )
  assert.equal(replay.body, original.body)
  assert.equal(replayAnswer.body, originalAnswer.body)
  assert.equal(clash.statusCode, 409)
  assert.equal(stranger.statusCode, 503)
  assert.equal(preparations(), 2)
})

async function admissionWaitsFor(operator: pg.Pool, pid: number): Promise<boolean> {
  for (let i = 0; i < 80; i += 1) {
    const { rows } = await operator.query<{ blocked: boolean }>(
      `SELECT EXISTS (SELECT FROM pg_stat_activity
       WHERE query='SELECT sophia.lock_personal_turn_admission($1) AS admission'
         AND $1::integer=ANY(pg_blocking_pids(pid))) AS blocked`,
      [pid],
    )
    if (rows[0]?.blocked) return true
    await pause(15)
  }
  return false
}

it('orders fresh A10 and A53 writes after an already-locking payer hold', async (t) => {
  const { app, owner, payer, operator, preparations } = await mountedCompanion(t)
  const deciding = await operator.connect()
  const pid = (await deciding.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]?.pid
  assert.ok(pid)
  try {
    for (const [url, body] of [
      ['/api/v1/personal/turns', { text: 'Racing ordinary question' }],
      ['/api/v1/personal/answers', message('Racing versioned question')],
    ] as const) {
      await deciding.query('BEGIN')
      await deciding.query('UPDATE sophia.personal_companion_payers SET new_dispatch_held=true WHERE payer=$1', [payer])
      const admission = request(app, url, owner, body)
      const blocked = await admissionWaitsFor(operator, pid)
      await deciding.query('COMMIT')
      const result = await admission
      assert.equal(blocked, true, 'HTTP admission acquired the payer lock in its write transaction')
      assert.equal(result.statusCode, 503, result.body)
      await operator.query('UPDATE sophia.personal_companion_payers SET new_dispatch_held=false WHERE payer=$1', [
        payer,
      ])
    }
  } finally {
    await deciding.query('ROLLBACK')
    deciding.release()
  }
  const created = await operator.query(
    `SELECT (SELECT count(*) FROM sophia.personal_spaces) AS spaces,
        (SELECT count(*) FROM sophia.personal_turns) AS turns,
        (SELECT count(*) FROM sophia.personal_requests) AS requests,
        (SELECT count(*) FROM sophia.personal_companion_usage) AS usage`,
  )
  assert.deepEqual(created.rows, [{ spaces: '0', turns: '0', requests: '0', usage: '0' }])
  assert.equal(preparations(), 0)
})

it('preserves A53 waiting and cancellation when a payer was reassigned, with ordinary Personal closed', async (t) => {
  const { app, owner, payer, operator, preparations } = await mountedCompanion(t)
  const newPayerOwner = randomUUID()
  const answers = '/api/v1/personal/answers'
  await operator.query('UPDATE sophia.personal_companion_payers SET owner_id=$1 WHERE payer=$2', [newPayerOwner, payer])
  assert.equal(parsePersonalSpace((await request(app, '/api/v1/personal', owner)).json()).companion, 'unavailable')
  assert.equal((await request(app, '/api/v1/personal/turns', owner, { text: 'New ordinary question' })).statusCode, 503)
  assert.equal((await request(app, answers, newPayerOwner, message('From a different person'))).statusCode, 503)
  const key = randomUUID()
  const body = message('An explicit waiting question')
  const result = await request(app, answers, owner, body, { key })
  assert.equal(result.statusCode, 202, result.body)
  const waiting = parsePersonalAnswerReceipt(result.json())
  assert.equal(waiting.decision.outcome, 'waiting')
  assert.equal(waiting.decision.reason, 'payer_unavailable')
  await operator.query(
    'UPDATE sophia.personal_companion_payers SET owner_id=$1,new_dispatch_held=true WHERE payer=$2',
    [owner, payer],
  )
  const retryUrl = `${answers}/${waiting.inputId}/retry`
  assert.equal((await request(app, retryUrl, owner, { expectedSeq: 1 })).statusCode, 503)
  assert.equal((await request(app, answers, owner, body, { key })).body, result.body)
  const cancelled = await request(app, `${answers}/${waiting.inputId}/cancel`, owner, { expectedSeq: 1 })
  assert.equal(cancelled.statusCode, 202, cancelled.body)
  assert.equal(parsePersonalAnswerReceipt(cancelled.json()).decision.outcome, 'cancelled')
  assert.equal(preparations(), 0)
})

for (const through of ['0158', '0159']) {
  it(`the ${through} hold-era schema stays unavailable while owner reads and notes work`, async (t) => {
    const { app, owner, preparations } = await mountedCompanion(t, through)
    assert.equal(parsePersonalSpace((await request(app, '/api/v1/personal', owner)).json()).companion, 'unavailable')
    const availability = await request(app, '/api/v1/personal/reply-availability', owner)
    assert.equal(availability.statusCode, 200, availability.body)
    assert.deepEqual(availability.json(), { state: 'unverified' })
    assert.equal(
      (await request(app, '/api/v1/personal/notes', owner, { text: 'A private note without the fence' })).statusCode,
      202,
    )
    assert.equal(
      (await request(app, '/api/v1/personal/turns', owner, { text: 'Must wait for the fence' })).statusCode,
      503,
    )
    assert.equal(
      (await request(app, '/api/v1/personal/answers', owner, message('Wait for the fence too'))).statusCode,
      503,
    )
    assert.equal(preparations(), 0)
  })
}

it('the admission helper is restricted to the API and discloses only the actor’s own payer', async (t) => {
  const { app, owner, payer, operator, pool } = await mountedCompanion(t)
  const { rows } = await operator.query(
    `SELECT has_function_privilege('sophia_api','sophia.lock_personal_turn_admission(text)','EXECUTE') AS api,
      has_function_privilege('sophia_worker','sophia.lock_personal_turn_admission(text)','EXECUTE') AS worker,
      has_function_privilege('sophia_api','sophia.personal_turn_admission_status(text)','EXECUTE') AS read_api,
      has_function_privilege('sophia_worker','sophia.personal_turn_admission_status(text)','EXECUTE') AS read_worker,
      has_table_privilege('sophia_api','sophia.personal_companion_payers','SELECT,UPDATE') AS payer_table,
      has_table_privilege('sophia_api','sophia.personal_companion_usage','SELECT,UPDATE') AS usage_table,
      has_table_privilege('sophia_api','sophia.personal_companion_calls','SELECT,UPDATE') AS calls_table`,
  )
  assert.deepEqual(rows, [
    {
      api: true,
      worker: false,
      read_api: true,
      read_worker: false,
      payer_table: false,
      usage_table: false,
      calls_table: false,
    },
  ])
  const stranger = randomUUID()
  assert.equal((await request(app, '/api/v1/personal/notes', stranger, { text: 'An unrelated note' })).statusCode, 202)
  const result = await withActor(pool, stranger, 'write', (c) =>
    c.query('SELECT sophia.lock_personal_turn_admission($1) AS admission', [payer]),
  )
  assert.deepEqual(result.rows, [{ admission: 'unavailable' }])
  assert.equal((await request(app, '/api/v1/personal/notes', owner, { text: 'An owner note' })).statusCode, 202)
  const authorized = await withActor(pool, owner, 'write', (c) =>
    c.query('SELECT sophia.lock_personal_turn_admission($1) AS admission', [payer]),
  )
  assert.deepEqual(authorized.rows, [{ admission: 'active' }])
  const readStatus = (who: string) =>
    withActor(pool, who, 'read', (c) =>
      c.query('SELECT sophia.personal_turn_admission_status($1) AS admission', [payer]),
    )
  assert.deepEqual((await readStatus(stranger)).rows, [{ admission: 'unavailable' }])
  assert.deepEqual((await readStatus(owner)).rows, [{ admission: 'active' }])
})

const ordinaryTurns = '/api/v1/personal/turns'
const versionedAnswers = '/api/v1/personal/answers'

async function personalReadiness(app: FastifyInstance, owner: string) {
  const ordinary = await request(app, '/api/v1/personal', owner)
  const controlled = await request(app, '/api/v1/personal/answer-controls/space', owner)
  assert.deepEqual([ordinary.statusCode, controlled.statusCode], [200, 200])
  const history = parsePersonalSpace(ordinary.json())
  return {
    readiness: [history.companion, controlled.json<{ companion: string }>().companion],
    answers: history.turns.filter((entry) => entry.author === 'sophia').map((entry) => entry.text),
  }
}

async function recordedPersonalWork(database: pg.Pool, owner: string) {
  const { rows } = await database.query<{
    turns: number
    requests: number
    decisions: number
    launches: number
    usage: number
  }>(
    `SELECT (SELECT count(*)::int FROM sophia.personal_turns WHERE owner_id=$1) AS turns,
      (SELECT count(*)::int FROM sophia.personal_requests WHERE owner_id=$1) AS requests,
      (SELECT count(*)::int FROM sophia.personal_input_decisions WHERE owner_id=$1) AS decisions,
      (SELECT count(*)::int FROM sophia.personal_answer_launches WHERE owner_id=$1) AS launches,
      (SELECT count(*)::int FROM sophia.personal_companion_usage WHERE owner_id=$1) AS usage`,
    [owner],
  )
  assert.ok(rows[0])
  return rows[0]
}

async function answered(database: pg.Pool, turnId: string | null): Promise<void> {
  assert.ok(turnId)
  for (let i = 0; i < 160; i += 1) {
    const { rows } = await database.query<{ reply: string }>('SELECT reply FROM sophia.personal_turns WHERE id=$1', [
      turnId,
    ])
    if (rows[0]?.reply === 'answered') return
    await pause(20)
  }
  assert.fail('the answer was not published')
}

it('keeps a healthy Personal queue, then refuses both new paths after a completed reply of unknown cost', async (t) => {
  const entered = Promise.withResolvers<void>()
  const open = Promise.withResolvers<void>()
  const { app, owner, payer, operator, mount, preparations } = await mountedCompanion(
    t,
    undefined,
    async function* (n) {
      if (n === 1) {
        entered.resolve()
        await open.promise
      }
      yield { type: 'text-delta', index: 0, text: `Private test answer ${n}` }
      if (n !== 3) yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } }
      yield { type: 'finish', reason: { kind: 'stop' } }
    },
  )
  const a53Key = randomUUID()
  const a53Body = message('A versioned input queued behind the first healthy answer')
  let queued
  try {
    assert.equal(
      (await request(app, ordinaryTurns, owner, { text: 'A normally registered first answer' })).statusCode,
      202,
    )
    await Promise.race([entered.promise, pause(3_000).then(() => assert.fail('first call was not registered'))])
    assert.deepEqual(await personalReadiness(app, owner), { readiness: ['live', 'live'], answers: [] })
    queued = await request(app, versionedAnswers, owner, a53Body, { key: a53Key })
    assert.equal(queued.statusCode, 202, queued.body)
    assert.equal(preparations(), 1)
  } finally {
    open.resolve()
  }
  const queuedReceipt = parsePersonalAnswerReceipt(queued.json())
  assert.equal(queuedReceipt.decision.outcome, 'admitted')
  await answered(operator, queuedReceipt.turnId)
  assert.equal(preparations(), 2)

  const a10Key = randomUUID()
  const a10Body = { text: 'A complete answer whose cost is unresolved' }
  const unknown = await request(app, ordinaryTurns, owner, a10Body, { key: a10Key })
  assert.equal(unknown.statusCode, 202, unknown.body)
  const unknownReceipt = parsePersonalReceipt(unknown.json())
  await answered(operator, unknownReceipt.turnId)
  const history = ['Private test answer 1', 'Private test answer 2', 'Private test answer 3']
  assert.deepEqual(await personalReadiness(app, owner), { readiness: ['unavailable', 'unavailable'], answers: history })
  const prior = await recordedPersonalWork(operator, owner)
  assert.equal((await request(app, ordinaryTurns, owner, { text: 'An unadmitted A10' })).statusCode, 503)
  assert.equal((await request(app, versionedAnswers, owner, message('An unadmitted A53'))).statusCode, 503)
  assert.equal((await request(app, `${ordinaryTurns}/${unknownReceipt.turnId}/retry`, owner, {})).statusCode, 503)
  assert.equal(
    (await request(app, `${versionedAnswers}/${queuedReceipt.inputId}/retry`, owner, { expectedSeq: 1 })).statusCode,
    503,
  )
  assert.equal((await request(app, ordinaryTurns, owner, a10Body, { key: a10Key })).body, unknown.body)
  assert.equal((await request(app, versionedAnswers, owner, a53Body, { key: a53Key })).body, queued.body)
  assert.equal((await request(app, ordinaryTurns, owner, { text: 'Changed A10' }, { key: a10Key })).statusCode, 409)
  assert.equal((await request(app, versionedAnswers, owner, message('Changed A53'), { key: a53Key })).statusCode, 409)
  assert.equal((await request(app, ordinaryTurns, owner, a10Body, { key: a10Key, epoch: 1 })).statusCode, 409)
  assert.equal((await request(app, versionedAnswers, owner, a53Body, { key: a53Key, epoch: 1 })).statusCode, 409)

  const stranger = randomUUID()
  assert.deepEqual(await personalReadiness(app, stranger), { readiness: ['unavailable', 'unavailable'], answers: [] })
  assert.equal((await request(app, ordinaryTurns, stranger, a10Body, { key: a10Key })).statusCode, 503)
  assert.equal((await request(app, versionedAnswers, stranger, a53Body, { key: a53Key })).statusCode, 503)
  const alternate = 'test-payer-with-no-outstanding-usage'
  await operator.query(
    'INSERT INTO sophia.personal_companion_payers(payer,owner_id,allowance_micros,new_dispatch_held) VALUES($1,$2,1000,false)',
    [alternate, owner],
  )
  assert.deepEqual(await personalReadiness(mount(owner, alternate), owner), {
    readiness: ['live', 'live'],
    answers: history,
  })
  assert.deepEqual(await recordedPersonalWork(operator, owner), prior)
  await operator.query('UPDATE sophia.personal_companion_payers SET owner_id=$1 WHERE payer=$2', [stranger, payer])
  assert.deepEqual((await personalReadiness(app, owner)).readiness, ['unavailable', 'unavailable'])
  assert.deepEqual(await personalReadiness(mount(stranger, payer), stranger), {
    readiness: ['unavailable', 'unavailable'],
    answers: [],
  })
  const waitingBody = message('A versioned waiting input after payer reassignment')
  const waitingKey = randomUUID()
  const waiting = await request(app, versionedAnswers, owner, waitingBody, { key: waitingKey })
  assert.equal(waiting.statusCode, 202, waiting.body)
  const waitReceipt = parsePersonalAnswerReceipt(waiting.json())
  assert.deepEqual([waitReceipt.decision.outcome, waitReceipt.decision.reason], ['waiting', 'payer_unavailable'])
  const cancel = await request(app, `${versionedAnswers}/${waitReceipt.inputId}/cancel`, owner, { expectedSeq: 1 })
  assert.equal(cancel.statusCode, 202, cancel.body)
  assert.equal(parsePersonalAnswerReceipt(cancel.json()).decision.outcome, 'cancelled')
  assert.equal((await request(app, versionedAnswers, owner, waitingBody, { key: waitingKey })).body, waiting.body)
  assert.equal(preparations(), 3)
  const cost = await operator.query(
    `SELECT state,reason,used_micros,usage FROM sophia.personal_companion_usage
      WHERE payer=$1 AND state='uncertain'`,
    [payer],
  )
  assert.deepEqual(cost.rows, [{ state: 'uncertain', reason: 'usage_unknown', used_micros: null, usage: null }])
})

async function registeredReservation(pool: pg.Pool, owner: string, payer: string): Promise<string> {
  const callId = randomUUID()
  await withActor(pool, owner, 'write', async (c) => {
    await c.query('SELECT sophia.begin_companion_call($1)', [callId])
    const result = await c.query<{ outcome: string }>(
      'SELECT sophia.reserve_personal_companion($1,$2,$3,50) AS outcome',
      [callId, payer, 'private-test-route'],
    )
    assert.equal(result.rows[0]?.outcome, 'reserved')
  })
  return callId
}

const endRegistration = (pool: pg.Pool, owner: string, callId: string) =>
  withActor(pool, owner, 'write', (c) => c.query('SELECT sophia.end_companion_call($1)', [callId]))

const reconcileUsage = (operator: Pick<pg.ClientBase, 'query'>, callId: string) =>
  operator.query('SELECT sophia.reconcile_personal_companion($1,7,$2) AS done', [
    callId,
    '{"inputTokens":10,"outputTokens":5}',
  ])

it('confirms Personal reply readiness only in the signed current owner and epoch, without admitting anything', async (t) => {
  const { app, owner, payer, operator, pool, preparations } = await mountedCompanion(t)
  const path = '/api/v1/personal/reply-availability'
  const otherOwner = randomUUID()
  const check = () => request(app, path, owner)
  const unavailable = { state: 'unavailable', reason: 'companion_unavailable' }

  const signedOut = await app.inject({ method: 'GET', url: path, headers: { 'x-sophia-personal-epoch': '0' } })
  assert.equal(signedOut.statusCode, 401, signedOut.body)
  const other = await request(app, path, otherOwner)
  assert.equal(other.statusCode, 200, other.body)
  assert.deepEqual(other.json(), unavailable)
  const stale = await request(app, path, owner, undefined, { epoch: 1 })
  assert.equal(stale.statusCode, 409, stale.body)
  assert.equal(stale.json<{ code: string }>().code, 'request_erased')

  const uncertain = await registeredReservation(pool, owner, payer)
  await endRegistration(pool, owner, uncertain)
  const before = await recordedPersonalWork(operator, owner)
  const denied = await check()
  assert.equal(denied.statusCode, 200, denied.body)
  assert.equal(denied.headers['cache-control'], 'no-store')
  assert.deepEqual(denied.json(), unavailable)
  assert.deepEqual(await recordedPersonalWork(operator, owner), before)

  assert.deepEqual((await reconcileUsage(operator, uncertain)).rows, [{ done: true }])
  const reopened = await check()
  assert.equal(reopened.statusCode, 200, reopened.body)
  assert.equal(reopened.headers['cache-control'], 'no-store')
  assert.deepEqual(reopened.json(), { state: 'available' })
  assert.deepEqual(await recordedPersonalWork(operator, owner), before)
  assert.deepEqual(await recordedPersonalWork(operator, otherOwner), {
    turns: 0,
    requests: 0,
    decisions: 0,
    launches: 0,
    usage: 0,
  })
  assert.equal(preparations(), 0)
})

it('orders both A10 and A53 admissions after a concurrent accounting hold and reconciliation', async (t) => {
  const { app, owner, payer, operator, pool, preparations } = await mountedCompanion(t)
  const deciding = await operator.connect()
  const pid = (await deciding.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]?.pid
  assert.ok(pid)
  try {
    for (const [url, body] of [
      [ordinaryTurns, { text: 'An ordinary input during accounting' }],
      [versionedAnswers, message('A versioned input during accounting')],
    ] as const) {
      const prepBefore = preparations()
      const callId = await registeredReservation(pool, owner, payer)
      const before = await recordedPersonalWork(operator, owner)
      const key = randomUUID()
      const afterHold = await withActor(pool, owner, 'write', async (c) => {
        const holder = (await c.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]?.pid
        assert.ok(holder)
        assert.deepEqual(
          (await c.query('SELECT sophia.hold_personal_companion($1,$2) AS done', [callId, 'usage_unknown'])).rows,
          [{ done: true }],
        )
        const send = request(app, url, owner, body, { key })
        return { send, blocked: await admissionWaitsFor(operator, holder) }
      })
      const refused = await afterHold.send
      assert.equal(afterHold.blocked, true, 'HTTP admission waited for the held-usage write')
      assert.equal(refused.statusCode, 503, refused.body)
      assert.deepEqual((await personalReadiness(app, owner)).readiness, ['unavailable', 'unavailable'])
      assert.deepEqual(await recordedPersonalWork(operator, owner), before)
      assert.equal(preparations(), prepBefore)
      await endRegistration(pool, owner, callId)

      await deciding.query('BEGIN')
      assert.deepEqual((await reconcileUsage(deciding, callId)).rows, [{ done: true }])
      const send = request(app, url, owner, body, { key })
      const blocked = await admissionWaitsFor(operator, pid)
      await deciding.query('COMMIT')
      const accepted = await send
      assert.equal(blocked, true, 'HTTP admission waited for reconciliation to commit')
      assert.equal(accepted.statusCode, 202, accepted.body)
      const turnId =
        url === ordinaryTurns
          ? parsePersonalReceipt(accepted.json()).turnId
          : parsePersonalAnswerReceipt(accepted.json()).turnId
      await answered(operator, turnId)
      assert.equal(preparations(), prepBefore + 1)
      assert.deepEqual((await personalReadiness(app, owner)).readiness, ['live', 'live'])
    }
  } finally {
    await deciding.query('ROLLBACK')
    deciding.release()
  }
})

it('holds an orphan reservation until reconciliation without making another call', async (t) => {
  const { app, owner, payer, operator, pool, preparations } = await mountedCompanion(t)
  const callId = await registeredReservation(pool, owner, payer)
  assert.deepEqual((await personalReadiness(app, owner)).readiness, ['live', 'live'])
  await endRegistration(pool, owner, callId)
  assert.deepEqual((await personalReadiness(app, owner)).readiness, ['unavailable', 'unavailable'])
  const before = await recordedPersonalWork(operator, owner)
  assert.equal((await request(app, ordinaryTurns, owner, { text: 'Blocked behind orphan cost' })).statusCode, 503)
  assert.equal(
    (await request(app, versionedAnswers, owner, message('Also blocked behind orphan cost'))).statusCode,
    503,
  )
  assert.deepEqual(await recordedPersonalWork(operator, owner), before)
  const deciding = await operator.connect()
  try {
    assert.deepEqual((await reconcileUsage(deciding, callId)).rows, [{ done: true }])
  } finally {
    deciding.release()
  }
  assert.deepEqual((await personalReadiness(app, owner)).readiness, ['live', 'live'])
  assert.equal(preparations(), 0)
})

it('holds cost behind an expired registration for A10 and A53 until existing cleanup and reconciliation', async (t) => {
  const { app, owner, payer, operator, pool, preparations } = await mountedCompanion(t)
  const originals = [
    { url: ordinaryTurns, body: { text: 'An earlier A10 answer' }, key: randomUUID() },
    { url: versionedAnswers, body: message('An earlier A53 answer'), key: randomUUID() },
  ]
  const receipts = []
  for (const { url, body, key } of originals) {
    const reply = await request(app, url, owner, body, { key })
    assert.equal(reply.statusCode, 202, reply.body)
    const turnId =
      url === ordinaryTurns
        ? parsePersonalReceipt(reply.json()).turnId
        : parsePersonalAnswerReceipt(reply.json()).turnId
    await answered(operator, turnId)
    receipts.push(reply.body)
  }

  const callId = await registeredReservation(pool, owner, payer)
  assert.deepEqual((await personalReadiness(app, owner)).readiness, ['live', 'live'])
  const expired = await operator.query(
    `UPDATE sophia.personal_companion_calls SET started_at=clock_timestamp()-interval '121 seconds'
     WHERE owner_id=$1 AND call_id=$2`,
    [owner, callId],
  )
  assert.equal(expired.rowCount, 1)
  const before = await recordedPersonalWork(operator, owner)
  const history = ['Private fixture reply', 'Private fixture reply']
  assert.deepEqual(await personalReadiness(app, owner), { readiness: ['unavailable', 'unavailable'], answers: history })
  const retryKey = randomUUID()
  const retryBody = message('A genuinely new A53 answer after the earlier charge is resolved')
  assert.equal((await request(app, ordinaryTurns, owner, { text: 'Blocked by expired registration' })).statusCode, 503)
  assert.equal((await request(app, versionedAnswers, owner, retryBody, { key: retryKey })).statusCode, 503)
  for (const [index, { url, body, key }] of originals.entries()) {
    const replay = await request(app, url, owner, body, { key })
    assert.equal(replay.statusCode, 202)
    assert.equal(replay.body, receipts[index])
  }
  assert.deepEqual(await recordedPersonalWork(operator, owner), before)
  assert.equal(preparations(), 2)
  const reservation = await operator.query(
    `SELECT u.state,u.used_micros,EXISTS(SELECT FROM sophia.personal_companion_calls c
      WHERE c.call_id=u.call_id AND c.owner_id=u.owner_id) AS registered
      FROM sophia.personal_companion_usage u WHERE u.call_id=$1`,
    [callId],
  )
  assert.deepEqual(reservation.rows, [{ state: 'reserved', used_micros: null, registered: true }])
  const deciding = await operator.connect()
  try {
    assert.deepEqual((await reconcileUsage(deciding, callId)).rows, [{ done: false }])
    const cleanupCall = randomUUID()
    await withActor(pool, owner, 'write', (c) => c.query('SELECT sophia.begin_companion_call($1)', [cleanupCall]))
    await endRegistration(pool, owner, cleanupCall)
    assert.deepEqual((await personalReadiness(app, owner)).readiness, ['unavailable', 'unavailable'])
    assert.deepEqual((await reconcileUsage(deciding, callId)).rows, [{ done: true }])
  } finally {
    deciding.release()
  }
  assert.deepEqual(await personalReadiness(app, owner), { readiness: ['live', 'live'], answers: history })
  assert.equal(preparations(), 2)
  const accepted = await request(app, versionedAnswers, owner, retryBody, { key: retryKey })
  assert.equal(accepted.statusCode, 202, accepted.body)
  await answered(operator, parsePersonalAnswerReceipt(accepted.json()).turnId)
  assert.equal(preparations(), 3)
})

it('samples registration expiry after the payer lock rather than when the HTTP transaction starts', async (t) => {
  const { app, owner, payer, operator, pool, preparations } = await mountedCompanion(t)
  const callId = await registeredReservation(pool, owner, payer)
  assert.deepEqual((await personalReadiness(app, owner)).readiness, ['live', 'live'])
  const deciding = await operator.connect()
  const pid = (await deciding.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]?.pid
  assert.ok(pid)
  try {
    await operator.query(
      `UPDATE sophia.personal_companion_calls SET started_at=clock_timestamp()-interval '116 seconds'
       WHERE owner_id=$1 AND call_id=$2`,
      [owner, callId],
    )
    const recorded = await recordedPersonalWork(operator, owner)
    await deciding.query('BEGIN')
    await deciding.query('SELECT payer FROM sophia.personal_companion_payers WHERE payer=$1 FOR UPDATE', [payer])
    const pending = request(app, versionedAnswers, owner, message('Waits on a recently registered payer'))
    assert.equal(await admissionWaitsFor(operator, pid), true)
    const unexpired = await deciding.query(
      `SELECT started_at+interval '2 minutes'>clock_timestamp() AS still_live
       FROM sophia.personal_companion_calls WHERE owner_id=$1 AND call_id=$2`,
      [owner, callId],
    )
    assert.deepEqual(unexpired.rows, [{ still_live: true }])
    await deciding.query(
      `SELECT pg_sleep(greatest(0,extract(epoch FROM started_at+interval '2 minutes'-clock_timestamp()))+0.02)
       FROM sophia.personal_companion_calls WHERE owner_id=$1 AND call_id=$2`,
      [owner, callId],
    )
    await deciding.query('COMMIT')
    const result = await pending
    assert.equal(result.statusCode, 503, result.body)
    assert.deepEqual(await recordedPersonalWork(operator, owner), recorded)
    assert.deepEqual((await personalReadiness(app, owner)).readiness, ['unavailable', 'unavailable'])
    assert.equal(preparations(), 0)
  } finally {
    await deciding.query('ROLLBACK')
    deciding.release()
  }
})

const recoveryUrl = (turnId: string) => `${ordinaryTurns}/${turnId}/recover-saved-answer`

async function retainedAnswer(pool: pg.Pool, owner: string, payer: string): Promise<string> {
  return withActor(pool, owner, 'write', async (c) => {
    const turn = await sendPersonalTurn(c, randomUUID(), 'A question whose answer was paid for')
    assert.ok(turn.turnId)
    const claim = await claimPersonalReply(c, turn.turnId)
    assert.ok(claim)
    const callId = randomUUID()
    await beginCompanionCall(c, callId)
    assert.equal(
      await reservePersonalAnswer(c, { callId, turnId: turn.turnId, claim }, payer, 'private-test-route', 50),
      'reserved',
    )
    assert.equal(
      await settlePersonalCompanionAnswer(
        c,
        callId,
        { micros: 7, counts: { inputTokens: 10, outputTokens: 5 } },
        { text: 'Exact paid answer retained before publication.', suggestion: null },
      ),
      'kept',
    )
    return turn.turnId
  })
}

async function failedQuestion(pool: pg.Pool, operator: pg.Pool, owner: string): Promise<string> {
  const turn = await withActor(pool, owner, 'write', (c) =>
    sendPersonalTurn(c, randomUUID(), 'An ordinary failed input'),
  )
  assert.ok(turn.turnId)
  await operator.query("UPDATE sophia.personal_turns SET reply='failed' WHERE owner_id=$1 AND id=$2", [
    owner,
    turn.turnId,
  ])
  return turn.turnId
}

it('restores a real retained answer during a hold, with no scheduler wake or duplicate publication', async (t) => {
  const { app, owner, payer, operator, pool, preparations } = await mountedCompanion(t)
  const saved = await retainedAnswer(pool, owner, payer)
  const otherTurn = await failedQuestion(pool, operator, owner)
  await operator.query(
    `UPDATE sophia.personal_turns SET asked_at=clock_timestamp()-interval '3 minutes',
      answering_since=clock_timestamp()-interval '3 minutes' WHERE owner_id=$1 AND id=$2`,
    [owner, saved],
  )
  await operator.query('UPDATE sophia.personal_companion_payers SET new_dispatch_held=true WHERE payer=$1', [payer])
  assert.deepEqual((await personalReadiness(app, owner)).readiness, ['unavailable', 'unavailable'])
  const before = await recordedPersonalWork(operator, owner)
  const noSaved = await request(app, recoveryUrl(otherTurn), owner, {})
  assert.equal(noSaved.statusCode, 422)
  assert.equal(noSaved.json<{ message: string }>().message, 'No saved answer was found for this turn.')
  const stranger = await request(app, recoveryUrl(saved), randomUUID(), {})
  assert.equal(stranger.statusCode, noSaved.statusCode)
  assert.equal(stranger.json<{ message: string }>().message, noSaved.json<{ message: string }>().message)
  assert.deepEqual(await recordedPersonalWork(operator, owner), before)

  const queued = await withActor(pool, owner, 'write', (c) =>
    sendPersonalTurn(c, randomUUID(), 'An unrelated queued input'),
  )
  const withQueued = await recordedPersonalWork(operator, owner)
  const key = randomUUID()
  const restored = await request(app, recoveryUrl(saved), owner, {}, { key })
  assert.equal(restored.statusCode, 202, restored.body)
  assert.equal(parsePersonalReceipt(restored.json()).turnId, saved)
  const again = await request(app, recoveryUrl(saved), owner, {}, { key })
  assert.equal(again.body, restored.body)
  const oldEndpoint = await request(app, `${ordinaryTurns}/${saved}/retry`, owner, {}, { key })
  assert.equal(oldEndpoint.body, restored.body)
  assert.equal((await request(app, recoveryUrl(otherTurn), owner, {}, { key })).statusCode, 409)
  assert.equal((await request(app, recoveryUrl(saved), owner, {}, { key, epoch: 1 })).statusCode, 409)
  assert.equal((await request(app, recoveryUrl(saved), owner, {})).statusCode, 422)
  assert.deepEqual((await personalReadiness(app, owner)).answers, ['Exact paid answer retained before publication.'])
  assert.deepEqual(await recordedPersonalWork(operator, owner), {
    ...withQueued,
    turns: withQueued.turns + 1,
    requests: withQueued.requests + 1,
  })
  const { rows } = await operator.query('SELECT reply FROM sophia.personal_turns WHERE id=$1', [queued.turnId])
  assert.deepEqual(rows, [{ reply: 'pending' }])
  assert.equal(preparations(), 0)
})

it('a saved-answer check held at its epoch fence stays recovery-only after funding reopens', async (t) => {
  const { app, owner, payer, operator, pool, preparations } = await mountedCompanion(t)
  const turnId = await failedQuestion(pool, operator, owner)
  const originalKey = randomUUID()
  // An old accepted retry receipt is recoverable under its same key even after its turn failed again.
  const prior = await withActor(pool, owner, 'write', (c) => retryPersonalTurn(c, originalKey, turnId))
  await operator.query("UPDATE sophia.personal_turns SET reply='failed' WHERE id=$1", [turnId])
  await operator.query('UPDATE sophia.personal_companion_payers SET new_dispatch_held=true WHERE payer=$1', [payer])
  assert.deepEqual((await personalReadiness(app, owner)).readiness, ['unavailable', 'unavailable'])
  const before = await recordedPersonalWork(operator, owner)
  const readBack = await request(app, recoveryUrl(turnId), owner, {}, { key: originalKey })
  assert.equal(readBack.statusCode, 202)
  assert.deepEqual(parsePersonalReceipt(readBack.json()), prior)

  const deciding = await operator.connect()
  const pid = (await deciding.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]?.pid
  assert.ok(pid)
  try {
    await deciding.query('BEGIN')
    await deciding.query('SELECT owner_id FROM sophia.personal_spaces WHERE owner_id=$1 FOR UPDATE', [owner])
    const check = request(app, recoveryUrl(turnId), owner, {})
    let blocked = false
    for (let i = 0; i < 80 && !blocked; i += 1) {
      const locks = await operator.query<{ blocked: boolean }>(
        `SELECT EXISTS (SELECT FROM pg_stat_activity WHERE query='SELECT sophia.personal_fence($1)'
           AND $1::integer=ANY(pg_blocking_pids(pid))) AS blocked`,
        [pid],
      )
      blocked = locks.rows[0]?.blocked === true
      if (!blocked) await pause(15)
    }
    await deciding.query('UPDATE sophia.personal_companion_payers SET new_dispatch_held=false WHERE payer=$1', [payer])
    await deciding.query('COMMIT')
    assert.equal(blocked, true)
    assert.equal((await check).statusCode, 422)
    assert.deepEqual(await recordedPersonalWork(operator, owner), before)
    assert.equal(preparations(), 0)
  } finally {
    await deciding.query('ROLLBACK')
    deciding.release()
  }

  assert.deepEqual((await personalReadiness(app, owner)).readiness, ['live', 'live'])
  const retryKey = randomUUID()
  const fresh = await request(app, `${ordinaryTurns}/${turnId}/retry`, owner, {}, { key: retryKey })
  assert.equal(fresh.statusCode, 202, fresh.body)
  await answered(operator, turnId)
  assert.equal((await request(app, recoveryUrl(turnId), owner, {}, { key: retryKey })).body, fresh.body)
  assert.equal(preparations(), 1)
})
